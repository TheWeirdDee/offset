import { z } from 'zod'
import { walletPage } from '@/server/coingecko.ts'
import { Address, handle, query } from '@/server/route.ts'
export const maxDuration = 60
const Q = z.object({ kind: z.enum(['transfers', 'trades']), address: Address, from: z.coerce.number().int(), to: z.coerce.number().int(), cursor: z.string().max(600).optional() })
  .refine((q) => q.to > q.from && q.to - q.from <= 30 * 86400)
export const GET = (req: Request) => handle(req, () => {
  const q = query(req, Q)
  return walletPage(q.kind, q.address, q.from, q.to, q.cursor)
})
