import { decode, encode } from './json.ts'
import type { Source } from './import.ts'

export class ApiError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}
export async function api<T>(path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: encode(body) })
  } catch {
    throw new ApiError('OFFLINE', 'Could not reach Offset. Check your connection.')
  }
  const text = await res.text()
  let data: any
  try {
    data = decode(text)
  } catch {
    throw new ApiError('DOWN', 'Offset did not answer properly. Try again.')
  }
  if (!res.ok) throw new ApiError(data?.code ?? 'DOWN', data?.message ?? 'Something went wrong.')
  return data
}
const params = (o: Record<string, string | number | undefined>) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])).toString()
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Reading history is safe to repeat, so a busy service gets a few more chances. */
async function patient<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++)
    try {
      return await fn()
    } catch (e) {
      if (i >= 3 || !(e instanceof ApiError) || !['RATE', 'DOWN', 'OFFLINE'].includes(e.code)) throw e
      await pause(3000 * (i + 1))
    }
}
export const source: Source = {
  signatures: (address, before, check) => patient(() => api(`/api/signatures?${params({ address, before, check: check ? 1 : undefined })}`)),
  walletPage: (kind, address, from, to, cursor) => patient(() => api(`/api/coingecko?${params({ kind, address, from, to, cursor })}`)),
  facts: (address, signatures) => patient(() => api('/api/transactions', { address, signatures })),
  prices: (asks) => patient(() => api('/api/prices', asks)),
}
