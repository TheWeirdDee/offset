import { z } from 'zod'
import { Address, handle, query, Signature } from '@/server/route.ts'
import { signatures } from '@/server/rpc.ts'
export const maxDuration = 60
export const GET = (req: Request) => handle(req, () => {
  const q = query(req, z.object({ address: Address, before: Signature.optional() }))
  return signatures(q.address, q.before)
})
