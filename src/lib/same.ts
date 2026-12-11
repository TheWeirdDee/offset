import { getCompiledTransactionMessageDecoder, getTransactionDecoder } from '@solana/kit'

/** Some wallets, Phantom among them, add checks from this program that make a transaction fail if something unexpected happens. */
const LIGHTHOUSE = 'L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95'

const read = (message: Uint8Array) => {
  const m = getCompiledTransactionMessageDecoder().decode(message) as unknown as {
    version: unknown; header: { numSignerAccounts: number; numReadonlySignerAccounts: number; numReadonlyNonSignerAccounts: number }; staticAccounts: string[]; lifetimeToken: string
    instructions: { programAddressIndex: number; accountIndices?: number[]; data?: Uint8Array }[]
    addressTableLookups?: { lookupTableAddress: string; writableIndexes: readonly number[]; readonlyIndexes: readonly number[] }[]
  }
  const { numSignerAccounts: s, numReadonlySignerAccounts: rs, numReadonlyNonSignerAccounts: rn } = m.header
  const n = m.staticAccounts.length
  const all = m.staticAccounts.map((a, i) => `${a}:${i < s ? 's' : ''}${i < s ? (i < s - rs ? 'w' : '') : i < n - rn ? 'w' : ''}`)
  const tables = m.addressTableLookups ?? []
  for (const t of tables) for (const i of t.writableIndexes) all.push(`${t.lookupTableAddress}#${i}:w`)
  for (const t of tables) for (const i of t.readonlyIndexes) all.push(`${t.lookupTableAddress}#${i}:`)
  return {
    head: JSON.stringify([m.version, s, m.staticAccounts[0], m.lifetimeToken]),
    list: m.instructions.map((x) => ({ program: m.staticAccounts[x.programAddressIndex] ?? '', data: [...(x.data ?? [])], text: JSON.stringify([all[x.programAddressIndex]?.split(':')[0], (x.accountIndices ?? []).map((i) => all[i]), [...(x.data ?? [])]]) })),
  }
}

/** Whether `signed` does exactly what `reviewed` does. Only a wallet's own assertions may be added: they can stop a sale, never change one. */
export function sameMessage(reviewed: Uint8Array, signed: Uint8Array): boolean {
  try {
    const a = read(reviewed), b = read(signed)
    // 0 and 1 are Lighthouse's only instructions that write or close anything.
    const kept = b.list.filter((x) => !(x.program === LIGHTHOUSE && (x.data[0] ?? 0) > 1))
    return a.head === b.head && a.list.length === kept.length && a.list.every((x, i) => x.text === kept[i]!.text)
  } catch {
    return false
  }
}
export const messageOf = (tx: Uint8Array) => new Uint8Array(getTransactionDecoder().decode(tx).messageBytes)
