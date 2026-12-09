export type Candidate = { mint: string; loss: number; impact: number }
/**
 * Whole holdings only. Reaches the target with the fewest sales, then the least overshoot, then the
 * lowest price impact. Every combination is tried, so "fewest" is exact, for up to 12 holdings.
 * When the target is out of reach, returns everything.
 */
export function plan(target: number, all: Candidate[]): { picks: Candidate[]; total: number; reached: boolean } {
  const c = [...all].sort((a, b) => b.loss - a.loss).slice(0, 12)
  let best: { picks: Candidate[]; total: number; impact: number } | null = null
  for (let bits = 1; bits < 1 << c.length; bits++) {
    const picks = c.filter((_, i) => bits & (1 << i))
    if (best && picks.length > best.picks.length) continue
    const total = picks.reduce((s, x) => s + x.loss, 0)
    if (total < target) continue
    const impact = Math.max(...picks.map((x) => x.impact))
    if (!best || picks.length < best.picks.length || total < best.total || (total === best.total && impact < best.impact)) best = { picks, total, impact }
  }
  if (target <= 0) return { picks: [], total: 0, reached: true }
  return best ? { ...best, reached: true } : { picks: c, total: c.reduce((s, x) => s + x.loss, 0), reached: false }
}
