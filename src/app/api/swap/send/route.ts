import { z } from 'zod'
import { handle } from '@/server/route.ts'
import { rpc } from '@/server/rpc.ts'
export const POST = (req: Request) => handle(req, async () => {
  const { tx } = z.object({ tx: z.base64().max(6000) }).parse(await req.json())
  return rpc('sendTransaction', [tx, { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 5 }])
})
