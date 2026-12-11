import raw from './example.json'
import { decode } from './json.ts'
import type { Imported } from './import.ts'
import { EXAMPLE } from './words.ts'

/** Made-up trades at real prices, labelled as an example on every screen and in both files. Rebuilt by scripts/make-example.ts. */
export function sample(now: number): Imported {
  const data = decode<Pick<Imported, 'facts' | 'valuations' | 'tokens'>>(JSON.stringify(raw))
  return { version: 2, address: EXAMPLE, importedAt: now, limits: [], ...data, earliest: data.facts[0]!.time, truncated: false, unread: 0, fromCoinGecko: 0, drops: 0, coingecko: 'ok' }
}
