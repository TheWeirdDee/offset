'use client'
import { useMemo, useState } from 'react'
import { match, readTrades, TEMPLATE, type Gap, type Read, type Match } from '@/lib/exchange.ts'
import { checkEntry } from '@/lib/entered.ts'
import { download } from '@/lib/backup.ts'
import { useReady } from './workspace.tsx'

/** Local-only file review. Nothing is applied until the user reviews the matched purchases. */
export function ExchangeImport({ gaps }: { gaps: Gap[] }) {
  const { entries, saveEntries } = useReady()
  const [text, setText] = useState('')
  const [zone, setZone] = useState(0)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const preview = useMemo<{ read: Read; matched: Match; error: '' } | { error: string } | null>(() => {
    if (!text) return null
    try {
      const read: Read = readTrades(text, zone)
      return { read, matched: match(read.trades, gaps, entries), error: '' }
    } catch (e) { return { error: e instanceof Error ? e.message : 'Could not read this file.' } }
  }, [text, zone, gaps, entries])
  const result = preview && 'matched' in preview ? preview : null
  const apply = () => {
    if (!result || !confirmed) return
    try {
      const remaining = new Map(gaps.map(g => [g.key, g.left]))
      for (const entry of result.matched.entries) {
        const gap = gaps.find(g => g.key === entry.key)!
        const left = remaining.get(entry.key)!
        const checked = checkEntry(entry, { time: gap.time, left, decimals: gap.decimals, symbol: gap.symbol })
        if (!checked.ok) throw new Error(checked.message)
        remaining.set(entry.key, left.sub(entry.amount))
      }
      saveEntries([...entries, ...result.matched.entries])
      setMessage(`${result.matched.entries.length} purchase records added. Your worksheet has been recalculated.`)
      setText(''); setConfirmed(false); setError('')
    } catch (e) { setError(e instanceof Error ? e.message : 'Nothing was added.') }
  }
  return <section className="box exchange-import">
    <h2>Bring your exchange purchases</h2>
    <p>Upload a CSV or TSV order history to match purchases to missing wallet deposits. Review the token, date, quantity and cost before adding them. The file stays in your browser.</p>
    <p className="help">This fills acquisition costs only. Exchange sales are used to reduce available purchases; they are not added to your Solana disposal report. Symbol matching cannot prove a token’s identity.</p>
    <div className="actions"><button onClick={() => download('offset-purchases-template.csv', TEMPLATE, 'text/csv')}>Download CSV template</button></div>
    <label htmlFor="exchange-zone">Timezone used in the file</label>
    <select id="exchange-zone" value={zone} onChange={e => { setZone(Number(e.target.value)); setConfirmed(false) }}><option value={0}>UTC (most exchange exports)</option><option value={1}>Lagos (UTC+1)</option></select>
    <label htmlFor="exchange-file">Exchange purchase history</label>
    <input id="exchange-file" type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" disabled={busy} onChange={async e => {
      const file = e.target.files?.[0]; e.target.value = ''
      if (!file) return
      setError(''); setMessage(''); setText(''); setConfirmed(false); setBusy(true)
      try { if (file.size > 2_000_000) throw new Error('Choose a file smaller than 2 MB.'); setText(await file.text()) }
      catch (e) { setError(e instanceof Error ? e.message : 'Could not open this file.') }
      finally { setBusy(false) }
    }} />
    {(error || preview?.error) && <p role="alert" className="error">{error || preview?.error} Nothing was added.</p>}
    {message && <p role="status" className="gain">{message}</p>}
    {result && <div className="stack">
      <p><b>{result.matched.entries.length} purchase records matched</b> from {result.read.trades.length} readable trades. {result.read.skipped.length} rows skipped.</p>
      <p className="help">Numeric dates are read {result.read.dayFirst ? 'day/month/year' : 'month/day/year'}. Use YYYY-MM-DD in the template to avoid ambiguity. Dollar stablecoins are treated at their peg. Include the complete exchange history to account for earlier sales.</p>
      {result.read.skipped.length > 0 && <details><summary>Review skipped rows</summary><ul>{result.read.skipped.slice(0, 100).map(s => <li key={s.line}>Row {s.line}: {s.why}</li>)}</ul></details>}
      {result.matched.unclear.length > 0 && <p className="wait">Ambiguous token symbols were not matched: {result.matched.unclear.join(', ')}.</p>}
      {result.matched.unused.length > 0 && <p className="help">No new match for: {result.matched.unused.join(', ')}.</p>}
      <ul className="lots">{result.matched.entries.map(e => <li key={e.id}><span><b>{e.amount} {gaps.find(g => g.key === e.key)?.symbol}</b><small>Bought {e.date}{e.time ? ` at ${e.time} Lagos` : ' (time unknown)'} · {e.paid} {e.currency}</small><small>Deposit {e.key.split(':')[0]?.slice(0, 12)}… · Entered by you, from exchange file</small></span></li>)}</ul>
      {result.matched.entries.length > 0 && <><label className="confirm-copy"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> I checked that these purchases belong to these token deposits and are not already included in my other records.</label><p className="actions"><button className="primary" disabled={!confirmed} onClick={apply}>Add reviewed purchases</button><button onClick={() => { setText(''); setConfirmed(false) }}>Cancel import</button></p></>}
    </div>}
  </section>
}
