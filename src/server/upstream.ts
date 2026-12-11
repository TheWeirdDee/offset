import { AsyncLocalStorage } from 'node:async_hooks'

const budgets = new AsyncLocalStorage<number>()
export const withinBudget = <T>(fn: () => Promise<T>, ms = 48_000): Promise<T> => budgets.run(Date.now() + ms, fn)
const remaining = () => (budgets.getStore() ?? Infinity) - Date.now()

export class Upstream extends Error {
  code: 'NO_KEY' | 'PLAN' | 'RATE' | 'DOWN' | 'BAD' | 'NOT_WALLET' | 'REFUSED'
  constructor(code: Upstream['code'], message: string) {
    super(message)
    this.code = code
  }
}
export const wait = (ms: number) => {
  if (ms + 250 >= remaining()) throw new Upstream('DOWN', 'The data request took too long. Try a smaller batch or try again.')
  return new Promise<void>((r) => setTimeout(r, ms))
}

export async function pool<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      if (remaining() < 250) throw new Upstream('DOWN', 'The data request took too long. Try again.')
      out[i] = await fn(items[i]!)
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker))
  return out
}

export async function getJson(url: string, init: RequestInit, name: string, tries = 4): Promise<{ status: number; body: any }> {
  const deadline = Math.min(Date.now() + 45_000, Date.now() + remaining())
  for (let i = 0; ; i++) {
    if (deadline - Date.now() < 250) throw new Upstream('DOWN', `${name} took too long. Try again.`)
    const last = i === tries - 1
    let res: Response
    try {
      res = await fetch(url, { ...init, signal: AbortSignal.timeout(Math.max(1, Math.min(12_000, deadline - Date.now()))) })
    } catch {
      if (last || deadline - Date.now() < 1000) throw new Upstream('DOWN', `${name} did not answer`)
      await wait(600 * (i + 1))
      continue
    }
    if ((res.status === 429 || res.status >= 500) && !last) {
      await wait(Math.min(Number(res.headers.get('retry-after')) * 1000 || 900 * 2 ** i, 11_000))
      continue
    }
    const body = await res.json().catch(() => null)
    if (res.status === 429) throw new Upstream('RATE', `${name} is busy`)
    if (res.status >= 500 || res.status === 403) throw new Upstream('DOWN', `${name} is not available`)
    return { status: res.status, body }
  }
}
