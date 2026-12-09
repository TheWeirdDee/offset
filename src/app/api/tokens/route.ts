import { z } from 'zod'
import { tokenInfo } from '@/server/coingecko.ts'
import { Address, handle } from '@/server/route.ts'
export const POST = (req: Request) => handle(req, async () => tokenInfo(z.array(Address).min(1).max(90).parse(await req.json())))
