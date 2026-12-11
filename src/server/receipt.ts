import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { messageOf, sameMessage } from '../lib/same.ts'

const Body = z.object({ message: z.string(), wallet: z.string(), mint: z.string(), raw: z.string(), minOut: z.string(), expires: z.number() })
export type Receipt = z.infer<typeof Body>
const LASTS = 150 // seconds: a transaction's own blockhash runs out sooner

// Every server instance must agree on the key, so it comes from a secret they share. Without one it only lasts as long as this instance.
let spare: Buffer | undefined
const key = () => {
  const shared = process.env.OFFSET_SECRET?.trim() || process.env.COINGECKO_API_KEY?.trim() || process.env.JUPITER_API_KEY?.trim()
  return shared ? createHash('sha256').update(`offset sale receipt:${shared}`).digest() : (spare ??= randomBytes(32))
}
const mac = (body: string) => createHmac('sha256', key()).update(body).digest()

/** Handed out with a prepared sale, and needed to send it. */
export function issue(tx: string, sale: { wallet: string; mint: string; raw: string; minOut: string }, now = Date.now() / 1000): string {
  const message = Buffer.from(messageOf(Buffer.from(tx, 'base64'))).toString('base64')
  const body = Buffer.from(JSON.stringify({ message, wallet: sale.wallet, mint: sale.mint, raw: sale.raw, minOut: sale.minOut, expires: Math.floor(now) + LASTS } satisfies Receipt)).toString('base64url')
  return `${body}.${mac(body).toString('base64url')}`
}

/** True only for the exact sale this server prepared, tested and has not let expire. */
export function redeem(receipt: string, tx: string, now = Date.now() / 1000): boolean {
  try {
    const [body, tag] = receipt.split('.')
    if (!body || !tag) return false
    const given = Buffer.from(tag, 'base64url'), right = mac(body)
    if (given.length !== right.length || !timingSafeEqual(given, right)) return false
    const r = Body.parse(JSON.parse(Buffer.from(body, 'base64url').toString()))
    return r.expires >= now && sameMessage(Buffer.from(r.message, 'base64'), messageOf(Buffer.from(tx, 'base64')))
  } catch {
    return false
  }
}
