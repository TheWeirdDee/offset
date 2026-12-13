// Compare deployed application inputs against this checkout, not a Git SHA alone.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
const files = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]).sort()
const inputs = [...files('src'), 'package.json', 'package-lock.json', 'next.config.ts'].map(file => ({ path: file.replaceAll('\\', '/'), sha256: createHash('sha256').update(readFileSync(file)).digest('hex') }))
const hash = createHash('sha256')
for (const input of inputs) hash.update(input.path).update('\0').update(input.sha256)
const expected = hash.digest('hex')
const res = await fetch((process.env.SITE || 'https://offset-cyan.vercel.app') + '/api/release', { signal: AbortSignal.timeout(30_000) })
assert(res.ok, `Release endpoint answered ${res.status}`)
const remote = await res.json()
assert.equal(remote.source, expected, 'Deployed application differs from this checkout')
assert.deepEqual(remote.inputs, inputs, 'Deployed file manifest differs')
console.log('PASS deployed application parity', { source: expected, files: inputs.length, commit: remote.commit })
