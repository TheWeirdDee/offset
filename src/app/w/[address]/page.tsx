'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { lagosDate } from '@/engine/fx.ts'
import { daysLeft, day, moment, plural, REPORT_YEAR } from '@/lib/words.ts'
import { Credit, Empty, Naira } from '@/ui/bits.tsx'
import { useReady } from '@/ui/workspace.tsx'

export default function Result() {
  const w = useReady()
  const router = useRouter()
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => setLeft(daysLeft(Date.now() / 1000)), [])
  const { report, data, address } = w
  const c = report.coverage
  const needCost = report.rows.filter((r) => !r.stablecoin && r.lots.some((l) => l.issue === 'UNKNOWN_BASIS_INBOUND' || l.issue === 'MISSING_OPENING_LOTS')).length
  const odd = w.ledger.reviews.filter((r) => (r.reason === 'TRANSFER_OUT' || r.reason === 'UNSUPPORTED_ACTIVITY') && lagosDate(r.time).startsWith(`${REPORT_YEAR}-`)).length
  const empty = data.facts.length === 0
  return (
    <>
      <h1>Your {REPORT_YEAR} on Solana</h1>
      {!w.fxOk && <p className="notice" role="alert">The Central Bank’s rates aren’t available right now, so naira results can’t be worked out. Dollar results are still right.</p>}
      {data.coingecko !== 'ok' && <p className="notice" role="alert">{data.coingecko}. Some trades couldn’t be priced, so they’re left out below.</p>}
      {data.unread > 0 && (
        <div className="notice" role="alert">
          <p><b>{plural(data.unread, 'transaction')} couldn’t be read.</b> Sales could be missing here, so don’t rely on this yet.</p>
          <p className="actions"><button onClick={w.refresh} disabled={!!w.refreshing}>{w.refreshing ? 'Trying…' : 'Try those again'}</button></p>
        </div>
      )}
      <div className="two">
      <div className="stack">
      {empty ? (
        <Empty title="Nothing here yet">
          <p>Offset found no transactions on this wallet. Check that you pasted the right address.</p>
          <Link className="button" href="/">Try another address</Link>
        </Empty>
      ) : c.disposals === 0 ? (
        <Empty title={data.unread > 0 ? `No ${REPORT_YEAR} sales found so far` : `No sales in ${REPORT_YEAR}`}>
          <p>You only have a result once you sell or swap something. Holding doesn’t count.</p>
          {odd > 0 && <p><Link href={`/w/${address}/trades`}>See what wasn’t treated as a sale</Link></p>}
        </Empty>
      ) : (
        <>
          <section className="sumbox" aria-label="Result in naira">
            {c.counted > 0 ? (
              <dl className="sum">
                <div><dt>Gains</dt><dd><Naira value={report.ngn.gains} dp={0} /></dd></div>
                <div><dt>Losses</dt><dd><Naira value={report.ngn.losses} dp={0} /></dd></div>
                <div className="total"><dt>Net result</dt><dd><Naira value={report.ngn.net} dp={0} /></dd></div>
              </dl>
            ) : (
              <p className="lead">None of your sales can be worked out in naira yet.</p>
            )}
            <div className="cover">
              <div className="bar" role="img" aria-label={`${c.counted} of ${c.disposals} sales counted`}><i style={{ width: `${(c.counted / c.disposals) * 100}%` }} /></div>
              <p><b>{c.counted} of {plural(c.disposals, 'sale')} counted.</b> {c.excluded > 0 && <Link href={`/w/${address}/trades?show=out`}>See the {c.excluded} left out</Link>}</p>
              {c.awaitingFx > 0 && <p className="wait">{plural(c.awaitingFx, 'sale')} awaiting exchange-rate review.</p>}
              {c.orderUncertain > 0 && <p className="help">{plural(c.orderUncertain, 'counted sale')} could change once missing costs are filled in.</p>}
              {c.entered > 0 && <p className="help">{plural(c.entered, 'counted sale')} {c.entered === 1 ? 'uses' : 'use'} a cost entered by you.</p>}
            </div>
          </section>
          <p className="help">Estimate for one Solana wallet. These are realised results: what you gained or lost on things you actually sold, not your tax bill.</p>
        </>
      )}
      </div>
      {!empty && (
        <section className="next">
          <h2>What you can do</h2>
          <ul>
            {needCost > 0 && <li><Link href={`/w/${address}/costs`}><b>Add what you paid</b><span>{plural(needCost, 'sale')} can’t be counted until you do.</span></Link></li>}
            <li><Link href={`/w/${address}/sell`}><b>See what a sale could change</b><span>{left ? `${plural(left, 'day')} left in ${REPORT_YEAR}. ` : ''}Preview selling something you hold.</span></Link></li>
            <li><Link href={`/w/${address}/export`}><b>Export for your accountant</b><span>A PDF and a spreadsheet, with every source.</span></Link></li>
          </ul>
        </section>
      )}
      </div>
      <section className="scope">
        <p>
          Read {moment(data.importedAt)}: {plural(data.facts.length, 'transaction')}{data.earliest ? ` going back to ${day(data.earliest)}` : ''}.
          {data.fromCoinGecko > 0 && ` ${plural(data.fromCoinGecko, 'deposit')} would have been missed without CoinGecko.`}
          {data.truncated && ' This wallet is very active, so older transactions were not read.'}
          {data.drops > 0 && ` ${plural(data.drops, 'deposit')} of tokens you never sold ${data.drops === 1 ? 'was' : 'were'} skipped.`}
        </p>
        <p className="actions">
          <button onClick={w.refresh} disabled={!!w.refreshing}>{w.refreshing ? 'Updating…' : 'Update'}</button>
          <button onClick={async () => { await w.forget(); router.push('/') }}>Remove from this device</button>
        </p>
        {w.refreshError && <p className="error" role="alert">{w.refreshError}</p>}
      </section>
      <Credit />
    </>
  )
}
