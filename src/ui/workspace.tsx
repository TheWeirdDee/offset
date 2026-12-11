'use client'
import { del, get, set } from 'idb-keyval'
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { parseCbn, type FxTable } from '@/engine/fx.ts'
import { toEvents } from '@/engine/history.ts'
import { buildLedger, type Ledger } from '@/engine/ledger.ts'
import { assertReport, buildReport, type Report } from '@/engine/report.ts'
import { api, ApiError, source } from '@/lib/api.ts'
import { validateBackup, type Backup } from '@/lib/backup.ts'
import { fxResponse } from '@/lib/fx-response.ts'
import { SAVED_AT, savedRates } from '@/lib/saved.ts'
import { toLots, type Entry } from '@/lib/entered.ts'
import { combine, revive, runImport, type Imported, type Progress } from '@/lib/import.ts'
import { STABLECOINS, type Tokens } from '@/lib/tokens.ts'
import { EXAMPLE, REPORT_YEAR } from '@/lib/words.ts'
import type { Answer } from '@/engine/types.ts'
import type { WireValuation } from '@/server/prices.ts'

type Ready = { state: 'ready'; data: Imported; fx: FxTable; fxOk: boolean; report: Report; ledger: Ledger; refreshing: Progress | null; refreshError: string | null }
type Status = { state: 'checking' } | { state: 'importing'; progress: Progress } | { state: 'error'; message: string } | Ready
type Value = Status & {
  address: string
  entries: Entry[]
  saveEntries: (e: Entry[]) => void
  /** what the user said about tokens that left, by transaction */
  answers: Record<string, Answer>
  saveAnswers: (a: Record<string, Answer>) => void
  example: boolean
  /** the user's other wallets, read into the same result */
  linked: string[]
  failed: string[]
  link: (a: string) => void
  unlink: (a: string) => void
  refresh: () => Promise<void>
  forget: () => Promise<void>
  /** this browser wouldn't keep something, so it goes when the page does */
  unsaved: boolean
  /** set when the Central Bank couldn't be reached: the day its rates were saved */
  retryFx: () => Promise<void>
  fxRetrievedAt: number | null
  fxSaved: number | null
  restore: (b: Backup) => Promise<void>
  decimals: (mint: string) => number
}
const Ctx = createContext<Value | null>(null)
export const useWorkspace = () => use(Ctx)!
export const useReady = () => use(Ctx) as Value & Ready

const now = () => Math.floor(Date.now() / 1000)
const say = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Try again.')

export function Workspace({ address, children }: { address: string; children: ReactNode }) {
  const [parts, setParts] = useState<Record<string, Imported>>({})
  const [linked, setLinked] = useState<string[]>([])
  const [failed, setFailed] = useState<string[]>([])
  const data = useMemo(() => {
    const own = parts[address]
    return own ? combine([own, ...linked.flatMap((a) => parts[a] ?? [])]) : null
  }, [parts, linked, address])
  const [fx, setFx] = useState<FxTable | null>(null)
  const [entries, setEntries] = useState<Entry[]>([])
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const example = address === EXAMPLE
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const running = useRef(false)
  const [unsaved, setUnsaved] = useState(false)
  const [fxRetrievedAt, setFxRetrievedAt] = useState<number | null>(null)
  const [fxSaved, setFxSaved] = useState<number | null>(null)
  const keep = useCallback((key: string, value: unknown) => set(key, value).catch(() => setUnsaved(true)), [])
  const linkKey = `offset:linked:${address}`
  const entryKey = `offset:costs:${address}`
  const answerKey = `offset:answers:${address}`

  /** Reads wallets one after another. A wallet already read is only brought up to date. */
  const load = useCallback(
    async (wallets: string[], prior: Record<string, Imported> = {}) => {
      if (running.current) return
      running.current = true
      const loaded = { ...prior }
      setError(null)
      for (const wallet of wallets) {
        const partKey = `offset:part2:${wallet}`
        setProgress({ step: 'find', done: 0, total: 0 })
        try {
          // Reading can take minutes, so a closed tab picks up where it stopped.
          const kept = prior[wallet] ?? (await get<Pick<Imported, 'facts' | 'valuations'>>(partKey).catch(() => undefined))
          let saved = 0
          const got = await runImport(wallet, source, now(), setProgress, kept, (facts) => {
            if (facts.length < saved + 100) return
            saved = facts.length
            set(partKey, { facts, valuations: {} }).catch(() => {})
          })
          const names = Object.entries(got.tokens).filter(([, t]) => !t.symbol).map(([m]) => m).slice(0, 270)
          for (let i = 0; i < names.length; i += 90) Object.assign(got.tokens, await api<Tokens>('/api/tokens', names.slice(i, i + 90)).catch(() => ({})))
          loaded[wallet] = got
          await keep(`offset:import:${wallet}`, got)
          del(partKey).catch(() => {})
          setParts((all) => ({ ...all, [wallet]: got }))
          setFailed((all) => all.filter((a) => a !== wallet))
        } catch (e) {
          if (wallet === address) {
            setError(say(e))
            break
          }
          setFailed((all) => [...all.filter((a) => a !== wallet), wallet])
        }
      }
      running.current = false
      setProgress(null)
      return loaded
    },
    [address, keep],
  )

  const retryFx = useCallback(async () => {
    try {
      const rates = fxResponse(await api<unknown>('/api/fx'))
      setFx(rates.table)
      setFxRetrievedAt(rates.savedAt)
      setFxSaved(rates.stale ? rates.savedAt : null)
    } catch { setFxSaved(value => value ?? SAVED_AT) }
  }, [])

  useEffect(() => {
    let live = true
    // Rates for past days don't change, so a saved copy of them is right too. Later days say they're waiting.
    api<unknown>('/api/fx').then((r) => {
      if (!live) return
      const rates = fxResponse(r)
      setFx(rates.table); setFxRetrievedAt(rates.savedAt); setFxSaved(rates.stale ? rates.savedAt : null)
    }).catch(() => {
      if (!live) return
      setFx(savedRates())
      setFxSaved(SAVED_AT)
      setFxRetrievedAt(SAVED_AT)
    })
    ;(async () => {
      if (example) {
        // Nothing about the example is kept: every visit starts the same.
        const { sample } = await import('@/lib/sample.ts')
        if (live) setParts({ [address]: sample(now()) })
        return
      }
      const others = (await get<string[]>(linkKey).catch(() => undefined)) ?? []
      const [saved, costs, said] = await Promise.all([Promise.all([address, ...others].map((a) => get<Imported>(`offset:import:${a}`).catch(() => undefined))), get<Entry[]>(entryKey).catch(() => undefined), get<Record<string, Answer>>(answerKey).catch(() => undefined)])
      if (!live) return
      if (costs) setEntries(costs)
      if (said) setAnswers(said)
      const have = saved.filter((x) => x?.version === 2) as Imported[]
      setLinked(others)
      setParts(Object.fromEntries(have.map((x) => [x.address, x])))
      // Readings made before limits were recorded can't say what they missed, so they're brought up to date.
      const need = [address, ...others].filter((a) => !have.some((x) => x.address === a && x.limits))
      if (need.length) load(need, Object.fromEntries(have.map((x) => [x.address, x])))
    })()
    return () => {
      live = false
    }
  }, [address, linkKey, entryKey, answerKey, example, load])

  const saveEntries = useCallback(
    (e: Entry[]) => {
      setEntries(e)
      if (!example) keep(entryKey, e)
    },
    [entryKey, example, keep],
  )
  const saveAnswers = useCallback(
    (a: Record<string, Answer>) => {
      setAnswers(a)
      if (!example) keep(answerKey, a)
    },
    [answerKey, example, keep],
  )
  const forget = useCallback(async () => {
    const imports = [address, ...linked].flatMap((a) => [`offset:import:${a}`, `offset:part2:${a}`])
    await Promise.all([...imports, linkKey, entryKey, answerKey, `offset:pending:${address}`].map((k) => del(k))).catch(() => {})
  }, [address, linked, linkKey, entryKey, answerKey])
  const relink = (list: string[]) => {
    setLinked(list)
    keep(linkKey, list)
  }
  const link = (a: string) => {
    relink([...linked, a])
    get<Imported>(`offset:import:${a}`).catch(() => undefined).then((had) => { if (had?.version === 2) setParts((all) => ({ ...all, [a]: had })); else void load([a]) })
  }
  const unlink = (a: string) => {
    relink(linked.filter((x) => x !== a))
    setFailed((all) => all.filter((x) => x !== a))
  }
  const restore = async (b: Backup) => {
    if (running.current) throw new Error('Wait for the wallet reading to finish, then restore again.')
    const need = example ? [] : b.linked.filter(a => !parts[a])
    const known = need.length ? await load(need, parts) : parts
    const wallets = example ? [address] : [address, ...b.linked]
    if (!known || wallets.some(a => !known[a])) throw new Error('One of the saved wallets could not be read. Existing answers were kept. Try again.')
    const imported = combine(wallets.map(a => known[a]!))
    validateBackup(b, imported)
    saveEntries(b.entries)
    saveAnswers(b.answers)
    if (!example) relink(b.linked)
  }
  const decimals = useCallback((mint: string) => data?.tokens[mint]?.decimals ?? 0, [data])

  const computed = useMemo(() => {
    if (!data || !fx) return null
    const ledger = buildLedger(toEvents(data.facts, (s) => revive(data.valuations[s.signature]), toLots(entries, fx, decimals, now()), answers), STABLECOINS)
    return { ledger, report: assertReport(buildReport(ledger, fx, REPORT_YEAR, now())) }
  }, [data, fx, entries, answers, decimals])

  // A payment is a sale, so it needs a price like any other. Asked for once the user says it was one.
  useEffect(() => {
    if (!data) return
    const asks = data.facts.flatMap((f) => {
      if (answers[f.signature] !== 'payment' || f.what.kind !== 'transfer_out' || f.signature in data.valuations) return []
      const { mint, raw } = f.what.asset
      return [{ signature: f.signature, time: f.time, legs: [{ mint, raw: raw.toString(), decimals: f.decimals[mint] ?? 0 }] }]
    }).slice(0, 25)
    if (!asks.length || example) return
    let live = true
    api<WireValuation[]>('/api/prices', asks)
      .catch(() => asks.map((): WireValuation => ({ ok: false, reason: 'NO_PRICE', detail: 'CoinGecko was busy. Update this wallet to try again.' })))
      .then((got) => {
        if (!live) return
        const own = parts[address]
        if (!own) return
        const next = { ...own, valuations: { ...own.valuations, ...Object.fromEntries(asks.map((a, i) => [a.signature, got[i]!])) } }
        setParts((all) => ({ ...all, [address]: next }))
        keep(`offset:import:${address}`, next)
      })
    return () => {
      live = false
    }
  }, [data, answers, example, parts, address, keep])

  const status: Status =
    data && fx && computed
      ? { state: 'ready', data, fx, fxOk: fx.size > 0, ...computed, refreshing: progress, refreshError: error }
      : error
        ? { state: 'error', message: error }
        : progress
          ? { state: 'importing', progress }
          : { state: 'checking' }

  return <Ctx value={{ ...status, address, example, entries, saveEntries, answers, saveAnswers, decimals, forget, unsaved, fxSaved, fxRetrievedAt, retryFx, restore, linked, failed, link, unlink, refresh: () => (example ? Promise.resolve() : load([address, ...linked], parts).then(() => {})) }}>{children}</Ctx>
}
