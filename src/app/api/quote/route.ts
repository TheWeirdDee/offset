import { z } from 'zod'
import { quote } from '@/server/jupiter.ts'
import { Address, handle, query, Raw } from '@/server/route.ts'
export const GET = (req: Request) => handle(req, async () => {
  const q = query(req, z.object({ wallet: Address, mint: Address, raw: Raw }))
  return (await quote(q.wallet, q.mint, q.raw)).quote
})
