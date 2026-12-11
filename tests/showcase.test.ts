import { expect, it } from 'vitest'
import { parseCbn } from '../src/engine/fx.ts'
import { showcase } from '../src/lib/showcase.ts'

const NOW = Date.UTC(2026, 11, 10) / 1000
const weekdays = Array.from({ length: 340 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i))).filter((d) => d.getUTCDay() % 6).map((d) => ({ ratedate: `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getUTCMonth()]}-${String(d.getUTCDate()).padStart(2, '0')}-2026`, weightedAvgRate: '1,400' }))

it('the landing page shows a counted sale, a left out one, and what filling a gap does', () => {
  const s = showcase(parseCbn(weekdays), NOW)!
  expect(s.rows.filter((r) => r.ngn)).toHaveLength(s.counted)
  expect(s.rows.some((r) => r.usd && !r.ngn && r.why)).toBe(true)
  expect(s.gap.before.usd).toBeNull()
  expect(s.gap.after.ngn).not.toBeNull()
  expect(s.gap.counted).toBe(s.counted + 1)
})
it('prints no figures at all without exchange rates', () => expect(showcase(new Map(), NOW)).toBeNull())
