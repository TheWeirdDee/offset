import 'server-only'
import { isAddress } from '@solana/kit'
import { z } from 'zod'
import { encode } from '../lib/json.ts'
import { Upstream } from './upstream.ts'

export const Address = z.string().refine((s) => isAddress(s), 'That is not a Solana address')
export const Signature = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{80,90}$/)
export const Raw = z.string().regex(/^[1-9]\d{0,24}$/)

const STATUS = { NO_KEY: 503, PLAN: 503, RATE: 429, DOWN: 503, BAD: 502, NOT_WALLET: 400, REFUSED: 400 } as const
const hits = new Map<string, { n: number; until: number }>()
const LIMIT = 400 // per minute, per address, per server instance

function allowed(req: Request): boolean {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0] ?? 'local'
  const now = Date.now()
  if (hits.size > 5000) hits.clear()
  const h = hits.get(ip)
  if (!h || h.until < now) hits.set(ip, { n: 1, until: now + 60_000 })
  else if (++h.n > LIMIT) return false
  return true
}

const send = (status: number, body: unknown, cache = 'no-store') => new Response(encode(body), { status, headers: { 'content-type': 'application/json', 'cache-control': cache } })

/** Errors carry a short code and a plain sentence. Upstream bodies and keys never reach the browser. */
export async function handle(req: Request, fn: () => Promise<unknown>, cache?: string): Promise<Response> {
  if (!allowed(req)) return send(429, { code: 'RATE', message: 'Too many requests. Wait a minute and try again.' })
  try {
    return send(200, await fn(), cache)
  } catch (e) {
    if (e instanceof Upstream) return send(STATUS[e.code], { code: e.code, message: e.message })
    if (e instanceof z.ZodError || e instanceof SyntaxError) return send(400, { code: 'INPUT', message: 'That request was not valid.' })
    console.error('route failed', e instanceof Error ? e.name : 'unknown')
    return send(500, { code: 'DOWN', message: 'Something went wrong on our side.' })
  }
}
export const query = <T>(req: Request, schema: z.ZodType<T>): T => schema.parse(Object.fromEntries(new URL(req.url).searchParams))
