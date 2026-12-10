'use client'
import { del, get, set } from 'idb-keyval'
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { parseCbn, type FxTable } from '@/engine/fx.ts'
import { toEvents } from '@/engine/history.ts'
import { buildLedger, type Ledger } from '@/engine/ledger.ts'
import { assertReport, buildReport, type Report } from '@/engine/report.ts'
import { api, ApiError, source } from '@/lib/api.ts'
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
  const linkKey = `offset:linked:${address}`
  const entryKey = `offset:costs:${address}`
  const answerKey = `offset:answers:${address}`

  /** Reads wallets one after another. A wallet already read is only brought up to date. */
  const load = useCallback(
    async (wallets: string[], prior: Record<string, Imported> = {}) => {
      if (running.current) return
      running.current = true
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
          await set(`offset:import:${wallet}`, got).catch(() => {}) // private windows can't store it, and don't need to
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
    },
    [address],
  )

  useEffect(() => {
    let live = true
    // No rates is survivable: dollar results still show, and naira says it is waiting.
    api<unknown>('/api/fx').then((r) => live && setFx(parseCbn(r))).catch(() => live && setFx(new Map()))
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
      const need = [address, ...others].filter((a) => !have.some((x) => x.address === a))
      if (need.length) load(need)
    })()
    return () => {
      live = false
    }
  }, [address, linkKey, entryKey, answerKey, example, load])

  const saveEntries = useCallback(
    (e: Entry[]) => {
      setEntries(e)
      if (!example) set(entryKey, e).catch(() => {})
    },
    [entryKey, example],
  )
  const saveAnswers = useCallback(
    (a: Record<string, Answer>) => {
      setAnswers(a)
      if (!example) set(answerKey, a).catch(() => {})
    },
    [answerKey, example],
  )
  const forget = useCallback(async () => {
    const imports = [address, ...linked].flatMap((a) => [`offset:import:${a}`, `offset:part2:${a}`])
    await Promise.all([...imports, linkKey, entryKey, answerKey, `offset:pending:${address}`].map((k) => del(k))).catch(() => {})
  }, [address, linked, linkKey, entryKey, answerKey])
  const relink = (list: string[]) => {
    setLinked(list)
    set(linkKey, list).catch(() => {})
  }
  const link = (a: string) => {
    relink([...linked, a])
    get<Imported>(`offset:import:${a}`).catch(() => undefined).then((had) => (had?.version === 2 ? setParts((all) => ({ ...all, [a]: had })) : load([a])))
  }
  const unlink = (a: string) => {
    relink(linked.filter((x) => x !== a))
    setFailed((all) => all.filter((x) => x !== a))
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
        set(`offset:import:${address}`, next).catch(() => {})
      })
    return () => {
      live = false
    }
  }, [data, answers, example, parts, address])

  const status: Status =
    data && fx && computed
      ? { state: 'ready', data, fx, fxOk: fx.size > 0, ...computed, refreshing: progress, refreshError: error }
      : error
        ? { state: 'error', message: error }
        : progress
          ? { state: 'importing', progress }
          : { state: 'checking' }

  return <Ctx value={{ ...status, address, example, entries, saveEntries, answers, saveAnswers, decimals, forget, linked, failed, link, unlink, refresh: () => (example ? Promise.resolve() : load([address, ...linked], parts)) }}>{children}</Ctx>
}
