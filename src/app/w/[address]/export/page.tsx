'use client'
import { useState } from 'react'
import { csv, facts, pdf, income } from '@/lib/export.ts'
import { backup, restore as readBackup, download } from '@/lib/backup.ts'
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
  const { report, data, address, entries, answers, linked, restore: applyBackup, fx, fxSaved, fxRetrievedAt } = useReady()
  const output = { ...data, fxSavedAt: fxSaved ?? undefined, fxRetrievedAt: fxRetrievedAt ?? undefined }
  const [message, setMessage] = useState('')
  const [state, setState] = useState<'' | 'busy' | 'failed'>('')
  const name = `offset-${report.year}-${address.slice(0, 4)}-${address.slice(-4)}`
  const c = report.coverage
  const make = async (kind: 'pdf' | 'csv') => {
    setState('busy')
    try {
      const now = Math.floor(Date.now() / 1000)
      const rewards = income(entries, output, fx, report.year, now)
      if (kind === 'pdf') save(`${name}.pdf`, (await pdf(report, output, now, rewards)) as BlobPart, 'application/pdf')
      else save(`${name}.csv`, csv(report, output, now, rewards), 'text/csv;charset=utf-8')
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
        <dl className="sources wide">{facts(report, output, Math.floor(Date.now() / 1000)).map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={k === 'Wallet' ? 'address-text' : ''}>{v}</dd></div>)}</dl>
      </section>
      <p className="help">It’s an estimate for an accountant to check. Not tax advice, and not a tax return.</p>
      <section id="copy" className="box">
        <h2>Keep a copy of your answers</h2>
        <p className="help">This JSON file saves entered costs, movement answers and your linked-wallet list. It contains private financial details; store it somewhere you trust. It does not contain wallet keys. PDF and CSV worksheets cannot be restored as answers.</p>
        <p className="actions"><button onClick={() => {
          try { download(`${name}-answers.json`, backup(address, { entries, answers, linked }, Date.now() / 1000), 'application/json'); setMessage('Answers copy downloaded.'); }
          catch { setMessage('The answers copy could not be downloaded. Try again.'); }
        }}>Download answers copy</button></p>
        <label htmlFor="restore-answers">Restore an answers copy</label>
        <input id="restore-answers" type="file" accept=".json,application/json" disabled={state === 'busy'} onChange={async event => {
          const input = event.currentTarget, file = input.files?.[0]
          if (!file) return
          setState('busy'); setMessage('Checking the copy and any linked wallets...')
          try {
            if (file.size > 2_000_000) throw new Error('That copy is too large. Nothing was changed.')
            const restored = readBackup(await file.text(), address)
            await applyBackup(restored)
            setMessage('Answers restored. Your worksheet has been recalculated.')
          } catch (error) { setMessage(error instanceof Error ? error.message : 'That copy could not be restored. Existing answers were kept.') }
          finally { setState(''); input.value = '' }
        }} />
        <p className="help">A valid copy replaces the current answers after every purchase is checked against your deposits. Missing linked wallets are read first. Invalid copies leave existing answers in place.</p>
        {message && <p role="status">{message}</p>}
      </section>
      <p className="help">Marked rewards with a known arrival value are included in a separate income appendix. They are not included in the disposal net result.</p>
      <Credit />
    </>
  )
}
