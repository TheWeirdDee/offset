import { z } from 'zod'
import { price } from '@/server/prices.ts'
import { Address, handle, Raw, Signature } from '@/server/route.ts'
export const maxDuration = 60
const B = z.array(z.object({ signature: Signature, time: z.number().int().positive(), legs: z.array(z.object({ mint: Address, raw: Raw, decimals: z.number().int().min(0).max(18) })).min(1).max(2) })).min(1).max(25)
export const POST = (req: Request) => handle(req, async () => price(B.parse(await req.json())))
