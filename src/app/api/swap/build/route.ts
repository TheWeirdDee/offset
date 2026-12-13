import { z } from 'zod'
import { buildSwap } from '@/server/jupiter.ts'
import { Address, handle, Raw } from '@/server/route.ts'

export const maxDuration = 60
const B = z.object({ wallet: Address, mint: Address, raw: Raw, minOut: Raw })
export const POST = (req: Request) => handle(req, async () => buildSwap(B.parse(await req.json())), undefined, 10)
