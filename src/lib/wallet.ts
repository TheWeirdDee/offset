'use client'
import { getWallets } from '@wallet-standard/app'
import type { Wallet, WalletAccount } from '@wallet-standard/base'
import { getBase58Decoder } from '@solana/kit'
import { messageOf, sameMessage } from './same.ts'
import { useEffect, useState } from 'react'

const CONNECT = 'standard:connect'
const SIGN = 'solana:signTransaction'
const usable = (w: Wallet) => CONNECT in w.features && SIGN in w.features && w.chains.includes('solana:mainnet')

/** Any wallet that follows the Wallet Standard: Phantom, Solflare, Backpack and others. */
export function useWallets(): Wallet[] {
  const [list, setList] = useState<Wallet[]>([])
  useEffect(() => {
    const { get, on } = getWallets()
    const update = () => setList(get().filter(usable))
    update()
    const off = [on('register', update), on('unregister', update)]
    return () => off.forEach((f) => f())
  }, [])
  return list
}

export async function connect(w: Wallet): Promise<readonly WalletAccount[]> {
  const f = w.features[CONNECT] as { connect(): Promise<{ accounts: readonly WalletAccount[] }> }
  return (await f.connect()).accounts
}

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
/** Signs only. Offset sends it, so the signature is known before anything reaches the network. */
export async function sign(w: Wallet, account: WalletAccount, txBase64: string): Promise<{ tx: string; signature: string }> {
  const f = w.features[SIGN] as { signTransaction(i: { account: WalletAccount; transaction: Uint8Array; chain: string }): Promise<readonly { signedTransaction: Uint8Array }[]> }
  const out = (await f.signTransaction({ account, transaction: bytes(txBase64), chain: 'solana:mainnet' }))[0]!.signedTransaction
  // What comes back must do what was reviewed. A wallet may only add checks of its own.
  if (!sameMessage(messageOf(bytes(txBase64)), messageOf(out))) throw new Error('CHANGED')
  if (out[0] !== 1) throw new Error('UNEXPECTED')
  let s = ''
  for (const x of out) s += String.fromCharCode(x)
  return { tx: btoa(s), signature: getBase58Decoder().decode(out.slice(1, 65)) }
}
