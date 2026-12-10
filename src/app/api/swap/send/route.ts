import { getCompiledTransactionMessageDecoder, getTransactionDecoder } from '@solana/kit'
import { z } from 'zod'
import { JUPITER } from '@/server/guard.ts'
import { handle } from '@/server/route.ts'
import { rpc } from '@/server/rpc.ts'
import { Upstream } from '@/server/upstream.ts'

/** Sends Jupiter swaps and nothing else, so this is not an open relay. */
function isSale(tx: string): boolean {
  try {
    const { messageBytes } = getTransactionDecoder().decode(Uint8Array.from(Buffer.from(tx, 'base64')))
    return (getCompiledTransactionMessageDecoder().decode(messageBytes).staticAccounts as readonly string[]).includes(JUPITER)
  } catch {
    return false
  }
}
export const POST = (req: Request) => handle(req, async () => {
  const { tx } = z.object({ tx: z.base64().max(6000) }).parse(await req.json())
  if (!isSale(tx)) throw new Upstream('REFUSED', 'That is not a sale Offset prepared.')
  // One try only. After a lost first try, an error on a second could not tell "refused" from "already sold".
  return rpc('sendTransaction', [tx, { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 5 }], 1).catch((e) => {
    if (e instanceof Upstream && e.code === 'BAD' && /simulation failed|blockhash not found/i.test(e.message) && !/already been processed/i.test(e.message)) throw new Upstream('REFUSED', 'Solana turned this sale down before it ran, most likely because the price moved. Nothing was sold and no fee was charged.')
    throw e
  })
})
