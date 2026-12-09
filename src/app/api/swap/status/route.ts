import { z } from 'zod'
import { handle, query, Signature } from '@/server/route.ts'
import { rpc } from '@/server/rpc.ts'
/** "expired" needs proof: the chain has moved past the last block that could include it, and it isn't there. */
export const GET = (req: Request) => handle(req, async () => {
  const q = query(req, z.object({ signature: Signature, lastBlock: z.coerce.number().int() }))
  const height = await rpc('getBlockHeight', [{ commitment: 'confirmed' }])
  const s = (await rpc('getSignatureStatuses', [[q.signature], { searchTransactionHistory: true }])).value[0]
  if (s?.err) return 'failed'
  if (s && s.confirmationStatus !== 'processed') return 'confirmed'
  return !s && height > q.lastBlock + 20 ? 'expired' : 'pending'
})
