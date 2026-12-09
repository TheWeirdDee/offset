import { z } from 'zod'
import { Address, handle, Signature } from '@/server/route.ts'
import { facts } from '@/server/rpc.ts'
export const maxDuration = 120
const B = z.object({ address: Address, signatures: z.array(Signature).min(1).max(20) })
export const POST = (req: Request) => handle(req, async () => {
  const b = B.parse(await req.json())
  return facts(b.address, b.signatures)
})
