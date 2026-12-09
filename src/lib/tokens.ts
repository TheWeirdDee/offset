import { SOL } from '../engine/types.ts'
export const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'
const PYUSD = '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo'
export const STABLECOINS: ReadonlySet<string> = new Set([USDC, USDT, PYUSD])
export type Token = { symbol: string; name: string; decimals: number; image?: string }
export type Tokens = Record<string, Token>
export const KNOWN: Tokens = {
  [SOL]: { symbol: 'SOL', name: 'Solana', decimals: 9 },
  [USDC]: { symbol: 'USDC', name: 'USD Coin', decimals: 6 },
  [USDT]: { symbol: 'USDT', name: 'Tether', decimals: 6 },
  [PYUSD]: { symbol: 'PYUSD', name: 'PayPal USD', decimals: 6 },
}
