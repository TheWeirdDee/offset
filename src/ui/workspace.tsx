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
import { REPORT_YEAR } from '@/lib/words.ts'

type Ready = { state: 'ready'; data: Imported; fx: FxTable; fxOk: boolean; report: Report; ledger: Ledger; refreshing: Progress | null; refreshError: string | null }
type Status = { state: 'checking' } | { state: 'importing'; progress: Progress } | { state: 'error'; message: string } | Ready
type Value = Status & {
  address: string
  entries: Entry[]
  saveEntries: (e: Entry[]) => void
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
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const running = useRef(false)
  const key = `offset:import:${address}`
  const partKey = `offset:part2:${address}`
  const entryKey = `offset:costs:${address}`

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
      const [saved, costs] = await Promise.all([get<Imported>(key).catch(() => undefined), get<Entry[]>(entryKey).catch(() => undefined)])
      if (!live) return
      if (costs) setEntries(costs)
      if (saved?.version === 2) setData(saved)
      else load()
    })()
    return () => {
      live = false
    }
  }, [key, entryKey, load])

  const saveEntries = useCallback(
    (e: Entry[]) => {
      setEntries(e)
      set(entryKey, e).catch(() => {})
    },
    [entryKey],
  )
  const forget = useCallback(async () => {
    await Promise.all([del(key), del(partKey), del(entryKey)]).catch(() => {})
  }, [key, partKey, entryKey])
  const decimals = useCallback((mint: string) => data?.tokens[mint]?.decimals ?? 0, [data])

  const computed = useMemo(() => {
    if (!data || !fx) return null
    const ledger = buildLedger(toEvents(data.facts, (s) => revive(data.valuations[s.signature]), toLots(entries, fx, decimals, now())), STABLECOINS)
    return { ledger, report: assertReport(buildReport(ledger, fx, REPORT_YEAR, now())) }
  }, [data, fx, entries, decimals])

  const status: Status =
    data && fx && computed
      ? { state: 'ready', data, fx, fxOk: fx.size > 0, ...computed, refreshing: progress, refreshError: error }
      : error
        ? { state: 'error', message: error }
        : progress
          ? { state: 'importing', progress }
          : { state: 'checking' }

  return <Ctx value={{ ...status, address, entries, saveEntries, decimals, forget, refresh: () => load(data ?? undefined) }}>{children}</Ctx>
}
