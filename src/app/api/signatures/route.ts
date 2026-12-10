import { z } from 'zod'
import { Address, handle, query, Signature } from '@/server/route.ts'
import { isWallet, signatures } from '@/server/rpc.ts'
import { Upstream } from '@/server/upstream.ts'
export const maxDuration = 60
export const GET = (req: Request) => handle(req, async () => {
  const q = query(req, z.object({ address: Address, before: Signature.optional(), check: z.literal('1').optional() }))
  if (q.check && !(await isWallet(q.address))) throw new Upstream('NOT_WALLET', 'That address is a program or a token, not a wallet. Copy your own address from your wallet app.')
  return signatures(q.address, q.before)
})
