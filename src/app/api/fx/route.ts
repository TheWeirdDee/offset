import { CBN_API, parseCbn } from '@/engine/fx.ts'
import { handle } from '@/server/route.ts'
import { getJson, Upstream } from '@/server/upstream.ts'

let cached: { at: number; rows: unknown[] } | null = null
export const GET = (req: Request) =>
  handle(req, async () => {
    let stale = false
    if (!cached || Date.now() - cached.at > 3600_000) {
      const { status, body } = await getJson(CBN_API, {}, 'The Central Bank').catch((e) => {
        if (cached) return { status: 0, body: null } // yesterday's published rates beat none
        throw e
      })
      if (status !== 200 && cached) { stale = true; return { rates: cached.rows, savedAt: Math.floor(cached.at / 1000), stale } }
      if (status !== 200) throw new Upstream('DOWN', 'The Central Bank did not answer')
      parseCbn(body) // rejects a changed format before anyone sees a number from it
      cached = { at: Date.now(), rows: body.map((r: any) => ({ ratedate: r.ratedate, weightedAvgRate: r.weightedAvgRate })) }
    }
    return { rates: cached.rows, savedAt: Math.floor(cached.at / 1000), stale }
  }, 'public, max-age=600')
