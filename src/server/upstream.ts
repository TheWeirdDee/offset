export class Upstream extends Error {
  code: 'NO_KEY' | 'PLAN' | 'RATE' | 'DOWN' | 'BAD' | 'NOT_WALLET' | 'REFUSED'
  constructor(code: Upstream['code'], message: string) {
    super(message)
    this.code = code
  }
}
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function pool<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i]!)
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker))
  return out
}

export async function getJson(url: string, init: RequestInit, name: string, tries = 4): Promise<{ status: number; body: any }> {
  for (let i = 0; ; i++) {
    const last = i === tries - 1
    let res: Response
    try {
      res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) })
    } catch {
      if (last) throw new Upstream('DOWN', `${name} did not answer`)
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
