// Live check of the CBN official rate series.
import { CBN_API, fxFor, parseCbn } from '../src/engine/fx.ts'
const res = await fetch(CBN_API, { signal: AbortSignal.timeout(60_000) })
if (!res.ok) throw new Error(`CBN answered ${res.status}`)
const table = parseCbn(await res.json())
const dates = [...table.keys()].sort()
const now = Date.now() / 1000
const tally: Record<string, number> = {}
const weekdaysMissing: string[] = []
for (let t = Date.UTC(2026, 0, 1, 12) / 1000; t <= now; t += 86400) {
  const fx = fxFor(table, t, now)
  const k = fx.ok ? 'usable' : fx.reason
  tally[k] = (tally[k] ?? 0) + 1
  if (!fx.ok && fx.reason === 'FX_NOT_PUBLISHED' && ![0, 6].includes(new Date(t * 1000).getUTCDay())) weekdaysMissing.push(fx.date)
}
console.log({ from: dates[0], to: dates.at(-1), days2026: tally, weekdaysMissing })
