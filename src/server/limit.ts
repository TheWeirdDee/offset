/**
 * Request limits. With a shared store (any Redis that speaks Upstash's REST interface) they hold across every
 * server instance. Without one, each instance keeps its own count.
 */
const LIMIT = 400 // points a minute for one visitor
const DAILY = Number(process.env.DAILY_POINTS) || 400_000 // points a day for everybody
const local = new Map<string, { n: number; until: number }>()

function here(key: string, points: number, seconds: number): number {
  const now = Date.now()
  if (local.size > 5000) for (const [k, v] of local) if (v.until < now) local.delete(k)
  if (local.size > 5000) local.clear()
  const h = local.get(key)
  if (!h || h.until < now) {
    local.set(key, { n: points, until: now + seconds * 1000 })
    return points
  }
  return (h.n += points)
}

async function count(keys: [key: string, seconds: number][], points: number): Promise<number[]> {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL)?.trim(), token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN)?.trim()
  const mine = keys.map(([k, s]) => here(k, points, s))
  if (!url || !token) return mine
  try {
    const res = await fetch(`${url}/pipeline`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(keys.flatMap(([k, s]) => [['INCRBY', `offset:${k}`, points], ['EXPIRE', `offset:${k}`, s * 2]])), signal: AbortSignal.timeout(1200) })
    const got = (await res.json()) as { result?: number }[]
    return keys.map((_, i) => got[i * 2]?.result ?? mine[i]!)
  } catch {
    return mine // a store that's down shouldn't take the app with it
  }
}

/** Costlier requests take more points. */
export async function allowed(req: Request, points = 1): Promise<boolean> {
  const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'
  const now = Date.now()
  const [visitor, everybody] = await count([[`v:${ip}:${Math.floor(now / 60_000)}`, 60], [`d:${Math.floor(now / 86_400_000)}`, 86_400]], points)
  return visitor! <= LIMIT && everybody! <= DAILY
}
