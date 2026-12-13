import { expect, it } from 'vitest'
import { Decimal } from 'decimal.js'
import type { Report, Row } from '../src/engine/report.ts'
import type { Reason } from '../src/engine/types.ts'
import { breakdown, causeOf } from '../src/lib/coverage.ts'

// Synthetic issue combinations matching the observed wallet regression.
const row = (excludedFor: Reason[], counted = false) => ({ excludedFor, counted, stablecoin: false, proceedsUsd: new Decimal(1) }) as Row
it('groups two unknown costs separately from an earlier unresolved movement', () => {
  const rows = [row(['UNKNOWN_BASIS_INBOUND']), row(['UNKNOWN_BASIS_INBOUND']), row(['EARLIER_UNRESOLVED', 'UNKNOWN_BASIS_INBOUND'])]
  const report = { rows: [...rows, row([], true)] } as Report
  expect(breakdown(report).causes).toEqual([{ cause: 'cost', n: 2 }, { cause: 'moved', n: 1 }])
  expect(breakdown(report).causes.reduce((sum, item) => sum + item.n, 0)).toBe(3)
})
it('keeps the earlier activity blocker primary regardless of reason order', () => {
  expect(causeOf(row(['UNKNOWN_BASIS_INBOUND', 'EARLIER_UNRESOLVED']))).toBe('moved')
  expect(causeOf(row(['EARLIER_UNRESOLVED']))).toBe('moved')
  expect(causeOf(row(['NO_PRICE']))).toBe('price')
})
