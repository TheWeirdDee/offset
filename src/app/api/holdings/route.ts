import { z } from 'zod'
import { balances } from '@/server/coingecko.ts'
import { Address, handle, query } from '@/server/route.ts'
export const GET = (req: Request) => handle(req, () => balances(query(req, z.object({ address: Address })).address))
