'use client'
import { useState } from 'react'
import { csv, facts, pdf } from '@/lib/export.ts'
import { plural } from '@/lib/words.ts'
import { Credit } from '@/ui/bits.tsx'
import { useReady } from '@/ui/workspace.tsx'

function save(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export default function Export() {
  const { report, data, address } = useReady()
  const [state, setState] = useState<'' | 'busy' | 'failed'>('')
  const name = `offset-${report.year}-${address.slice(0, 4)}-${address.slice(-4)}`
  const c = report.coverage
  const make = async (kind: 'pdf' | 'csv') => {
    setState('busy')
    try {
      const now = Math.floor(Date.now() / 1000)
      if (kind === 'pdf') save(`${name}.pdf`, (await pdf(report, data, now)) as BlobPart, 'application/pdf')
      else save(`${name}.csv`, csv(report, data, now), 'text/csv;charset=utf-8')
      setState('')
    } catch {
      setState('failed')
    }
  }
  return (
    <>
      <h1>Export for your accountant</h1>
      <p className="help">Every sale, what it cost, the price and exchange rate used, and a link to the transaction. Sales left out are listed too, with the reason.</p>
      <p className="actions">
        <button className="primary" onClick={() => make('pdf')} disabled={state === 'busy'}>Download PDF</button>
        <button onClick={() => make('csv')} disabled={state === 'busy'}>Download spreadsheet (CSV)</button>
      </p>
      {state === 'failed' && <p className="error" role="alert">The file couldn’t be made because its numbers didn’t pass a check. Update the wallet and try again.</p>}
      {c.excluded > 0 && <p className="notice">{plural(c.excluded, 'sale')} {c.excluded === 1 ? 'is' : 'are'} left out of the total{c.awaitingFx > 0 && <>, {c.awaitingFx} of them awaiting exchange-rate review</>}.</p>}
      <section className="box">
        <h2>What’s on the first page</h2>
        <dl className="sources wide">{facts(report, data, data.importedAt).map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={k === 'Wallet' ? 'address-text' : ''}>{v}</dd></div>)}</dl>
      </section>
      <p className="help">It’s an estimate for an accountant to check. Not tax advice, and not a tax return.</p>
      <Credit />
    </>
  )
}
