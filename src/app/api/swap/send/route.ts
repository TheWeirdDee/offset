import { z } from 'zod'
import { redeem } from '@/server/receipt.ts'
import { handle } from '@/server/route.ts'
import { rpc } from '@/server/rpc.ts'
import { Upstream } from '@/server/upstream.ts'

/** Sends sales this server prepared and tested, and nothing else, so this is not an open relay. */
export const POST = (req: Request) => handle(req, async () => {
  const { tx, receipt } = z.object({ tx: z.base64().max(6000), receipt: z.string().max(6000) }).parse(await req.json())
  if (!redeem(receipt, tx)) throw new Upstream('REFUSED', 'That isn’t a sale Offset prepared, or it has expired. Nothing was sold.')
  // One try only. After a lost first try, an error on a second could not tell "refused" from "already sold".
  return rpc('sendTransaction', [tx, { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 5 }], 1).catch((e) => {
    if (e instanceof Upstream && e.code === 'BAD' && /simulation failed|blockhash not found/i.test(e.message) && !/already been processed/i.test(e.message)) throw new Upstream('REFUSED', 'Solana turned this sale down before it ran, most likely because the price moved. Nothing was sold and no fee was charged.')
    throw e
  })
}, undefined, 5)
