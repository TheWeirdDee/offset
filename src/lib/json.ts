/** JSON that keeps bigint exact. */
export const encode = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? { $n: x.toString() } : x))
export const decode = <T>(s: string): T =>
  JSON.parse(s, (_, x) => (x && typeof x === 'object' && typeof x.$n === 'string' && Object.keys(x).length === 1 ? BigInt(x.$n) : x))
