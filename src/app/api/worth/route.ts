import { z } from 'zod'
import { worth } from '@/server/coingecko.ts'
import { Address, handle } from '@/server/route.ts'
/** Live prices for the example, which has no wallet to ask CoinGecko about. */
export const POST = (req: Request) => handle(req, async () => worth(z.array(Address).min(1).max(30).parse(await req.json())))
