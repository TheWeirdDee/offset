export type Candidate = { mint: string; loss: number; impact: number }
export type Plan = { picks: Candidate[]; total: number; reached: boolean; /** every combination of that many sales was compared */ exact: boolean }

const STEPS = 200_000

/**
 * Whole holdings only. Reaches the target with the fewest sales, then the least overshoot, then the
 * lowest price impact. However many holdings there are, "fewest" is always exact: if the largest few
 * can't reach the target, no other few can. The least overshoot among them is searched for, and
 * `exact` is false in the rare case where that search was cut short.
 * When the target is out of reach, returns everything.
 */
export function plan(target: number, all: Candidate[]): Plan {
  if (target <= 0) return { picks: [], total: 0, reached: true, exact: true }
  const c = [...all].sort((a, b) => b.loss - a.loss)
  const n = c.length
  const upTo = [0] // upTo[i]: the sum of the first i
  for (const x of c) upTo.push(upTo.at(-1)! + x.loss)
  const enough = target - target * 1e-9 // adding up in a different order must not miss by a rounding error
  const k = upTo.findIndex((s) => s >= enough)
  if (k < 0) return { picks: c, total: upTo[n]!, reached: false, exact: true }

  let best = { picks: c.slice(0, k), total: upTo[k]!, impact: Math.max(...c.slice(0, k).map((x) => x.impact)) }
  let steps = 0
  const chosen: Candidate[] = []
  const look = (from: number, sum: number, impact: number) => {
    if (++steps > STEPS) return
    const need = k - chosen.length
    if (need === 0) {
      if (sum >= enough && (sum < best.total || (sum === best.total && impact < best.impact))) best = { picks: [...chosen], total: sum, impact }
      return
    }
    if (sum + (upTo[n]! - upTo[n - need]!) > best.total) return // even the smallest left would overshoot by more
    for (let i = from; i <= n - need; i++) {
      if (sum + (upTo[i + need]! - upTo[i]!) < enough) return // sorted, so nothing further on reaches it either
      chosen.push(c[i]!)
      look(i + 1, sum + c[i]!.loss, Math.max(impact, c[i]!.impact))
      chosen.pop()
    }
  }
  look(0, 0, 0)
  return { picks: best.picks, total: best.total, reached: true, exact: steps <= STEPS }
}
