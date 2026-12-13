import { Decimal } from 'decimal.js'
import { buildLedger } from '../engine/ledger.ts'
import { toEvents } from '../engine/history.ts'
import type { Imported } from './import.ts'
import { STABLECOINS } from './tokens.ts'
import type { Answer } from '../engine/types.ts'
import { checkEntry, validDate, validTime, type Entry } from './entered.ts'
import { isAddress } from '@solana/kit'

export type Backup = { entries: Entry[]; answers: Record<string, Answer>; linked: string[] }
const isText = (x: unknown): x is string => typeof x === 'string' && x.length < 200
const DECIMAL = /^\d{1,30}(\.\d{1,30})?$/

export const backup = (address: string, b: Backup, now: number) => JSON.stringify({ offset: 1, address, made: new Date(now * 1000).toISOString(), ...b }, null, 1)

/** Reads a saved copy. Throws a sentence the user can act on. Anything malformed is refused whole. */
export function restore(text: string, address: string): Backup {
  if (text.length > 2_000_000) throw new Error('That copy is too large. Nothing was changed.')
  let v: any
  try {
    v = JSON.parse(text)
  } catch {
    throw new Error('That isn’t a copy saved by Offset.')
  }
  if (v?.offset !== 1 || !Array.isArray(v.entries) || !Array.isArray(v.linked) || typeof v.answers !== 'object' || !v.answers) throw new Error('That isn’t a copy saved by Offset.')
  if (v.address !== address) throw new Error('That copy belongs to a different wallet.')
  if (v.entries.length > 10000 || Object.keys(v.answers).length > 10000) throw new Error('That copy is too large. Nothing was changed.')
  const entries: Entry[] = v.entries.map((e: any): Entry => {
    const ok = typeof e?.id === 'string' && e.id.length > 0 && e.id.length < 1000 && isText(e.key) && e.key.includes(':') && validDate(e.date) && DECIMAL.test(e.amount) && DECIMAL.test(e.paid) && ['USD', 'NGN'].includes(e.currency) && [undefined, 'market', 'reward'].includes(e.basis) && (e.time === undefined || validTime(e.time)) && (e.source === undefined || (typeof e.source === 'string' && e.source.length < 1000))
    if (!ok || Number(e.amount) <= 0 || Number(e.paid) <= 0) throw new Error('That copy is damaged, so nothing was changed.')
    return { id: e.id, key: e.key, date: e.date, amount: e.amount, paid: e.paid, currency: e.currency, time: e.time, basis: e.basis, source: e.source }
  })
  if (new Set(entries.map(e => e.id)).size !== entries.length) throw new Error('That copy contains duplicate purchases. Nothing was changed.')
  const answers = Object.entries(v.answers)
  if (!answers.every(([k, a]) => isText(k) && ['own', 'gift', 'payment'].includes(a as string)) || !v.linked.every((a: unknown) => isText(a) && isAddress(a)) || v.linked.length > 4) throw new Error('That copy is damaged, so nothing was changed.')
  return { entries, answers: Object.fromEntries(answers) as Backup['answers'], linked: [...new Set<string>(v.linked)].filter((a) => a !== address) }
}

export function download(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Domain validation uses the imported deposits, before any existing answers are replaced. */
export function validateBackup(b: Backup, data: Imported): void {
  const ledger = buildLedger(toEvents(data.facts, () => ({ ok: false, reason: 'NO_PRICE', detail: 'Backup validation' })), STABLECOINS)
  const deposits = new Map(ledger.reviews.filter(r => r.inbound).map(r => [`${r.signature}:${r.mints[0]}`, r]))
  const used = new Map<string, Decimal>()
  for (const entry of b.entries) {
    const found = deposits.get(entry.key)
    if (!found || found.raw === undefined) throw new Error('A saved purchase does not match a deposit in these wallets. Nothing was changed.')
    const mint = found.mints[0]!, decimals = data.tokens[mint]?.decimals ?? 0
    const total = new Decimal(found.raw.toString()).div(new Decimal(10).pow(decimals))
    const left = total.sub(used.get(entry.key) ?? 0)
    const checked = checkEntry(entry, { time: found.time, left, decimals, symbol: data.tokens[mint]?.symbol || 'tokens' })
    if (!checked.ok) throw new Error(`Saved purchase: ${checked.message} Nothing was changed.`)
    used.set(entry.key, (used.get(entry.key) ?? new Decimal(0)).add(entry.amount))
  }
  for (const signature of Object.keys(b.answers)) {
    const fact = data.facts.find(f => f.signature === signature)
    if (!fact || !['transfer_out', 'review'].includes(fact.what.kind)) throw new Error('A saved answer does not match a movement in these wallets. Nothing was changed.')
  }
}
