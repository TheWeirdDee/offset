'use client'
import { del, get, set } from 'idb-keyval'
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { parseCbn, type FxTable } from '@/engine/fx.ts'
import { toEvents } from '@/engine/history.ts'
import { buildLedger, type Ledger } from '@/engine/ledger.ts'
import { assertReport, buildReport, type Report } from '@/engine/report.ts'
import { api, ApiError, source } from '@/lib/api.ts'
import { toLots, type Entry } from '@/lib/entered.ts'
import { revive, runImport, type Imported, type Progress } from '@/lib/import.ts'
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
  const [data, setData] = useState<Imported | null>(null)
  const [fx, setFx] = useState<FxTable | null>(null)
  const [entries, setEntries] = useState<Entry[]>([])
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const example = address === EXAMPLE
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const running = useRef(false)
  const key = `offset:import:${address}`
  const partKey = `offset:part2:${address}`
  const entryKey = `offset:costs:${address}`
  const answerKey = `offset:answers:${address}`

  const load = useCallback(
    async (prior?: Imported) => {
      if (running.current) return
      running.current = true
      setError(null)
      setProgress({ step: 'find', done: 0, total: 0 })
      try {
        // Reading can take minutes, so a closed tab picks up where it stopped.
        const kept = prior ?? (await get<Pick<Imported, 'facts' | 'valuations'>>(partKey).catch(() => undefined))
        let saved = 0
        const got = await runImport(address, source, now(), setProgress, kept, (facts) => {
          if (facts.length < saved + 100) return
          saved = facts.length
          set(partKey, { facts, valuations: {} }).catch(() => {})
        })
        const names = Object.entries(got.tokens).filter(([, t]) => !t.symbol).map(([m]) => m).slice(0, 270)
        for (let i = 0; i < names.length; i += 90) Object.assign(got.tokens, await api<Tokens>('/api/tokens', names.slice(i, i + 90)).catch(() => ({})))
        await set(key, got).catch(() => {}) // private windows can't store it, and don't need to
        del(partKey).catch(() => {})
        setData(got)
      } catch (e) {
        setError(say(e))
      } finally {
        running.current = false
        setProgress(null)
      }
    },
    [address, key, partKey],
  )

  useEffect(() => {
    let live = true
    // No rates is survivable: dollar results still show, and naira says it is waiting.
    api<unknown>('/api/fx').then((r) => live && setFx(parseCbn(r))).catch(() => live && setFx(new Map()))
    ;(async () => {
      if (example) {
        // Nothing about the example is kept: every visit starts the same.
        const { sample } = await import('@/lib/sample.ts')
        if (live) setData(sample(now()))
        return
      }
      const [saved, costs, said] = await Promise.all([get<Imported>(key).catch(() => undefined), get<Entry[]>(entryKey).catch(() => undefined), get<Record<string, Answer>>(answerKey).catch(() => undefined)])
      if (!live) return
      if (costs) setEntries(costs)
      if (said) setAnswers(said)
      if (saved?.version === 2) setData(saved)
      else load()
    })()
    return () => {
      live = false
    }
  }, [key, entryKey, answerKey, example, load])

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
    await Promise.all([del(key), del(partKey), del(entryKey), del(answerKey), del(`offset:pending:${address}`)]).catch(() => {})
  }, [key, partKey, entryKey, answerKey, address])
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
        const next = { ...data, valuations: { ...data.valuations, ...Object.fromEntries(asks.map((a, i) => [a.signature, got[i]!])) } }
        setData(next)
        set(key, next).catch(() => {})
      })
    return () => {
      live = false
    }
  }, [data, answers, example, key])

  const status: Status =
    data && fx && computed
      ? { state: 'ready', data, fx, fxOk: fx.size > 0, ...computed, refreshing: progress, refreshError: error }
      : error
        ? { state: 'error', message: error }
        : progress
          ? { state: 'importing', progress }
          : { state: 'checking' }

  return <Ctx value={{ ...status, address, example, entries, saveEntries, answers, saveAnswers, decimals, forget, refresh: () => (example ? Promise.resolve() : load(data ?? undefined)) }}>{children}</Ctx>
}
