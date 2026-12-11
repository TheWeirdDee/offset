import { z } from 'zod'
import { parseCbn } from '../engine/fx.ts'
const Response = z.object({ rates: z.unknown(), savedAt: z.number().finite().positive(), stale: z.boolean() })
export function fxResponse(value: unknown) {
  if (Array.isArray(value)) return { table: parseCbn(value), savedAt: Math.floor(Date.now() / 1000), stale: false }
  const parsed = Response.parse(value)
  return { table: parseCbn(parsed.rates), savedAt: parsed.savedAt, stale: parsed.stale }
}
