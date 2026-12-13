'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { lagosDate } from '@/engine/fx.ts'
import { day, moment, plural, REPORT_YEAR } from '@/lib/words.ts'
import { Credit, Dollars, Empty, Naira } from '@/ui/bits.tsx'
import { Wallets } from '@/ui/wallets.tsx'
import { useReady } from '@/ui/workspace.tsx'
import { ReviewEvidence } from '@/ui/review-evidence.tsx'

export default function Result() {
  const w = useReady()
  const router = useRouter()
  const { report, data, address } = w
  const c = report.coverage
  const gaps = report.rows.filter((r) => !r.stablecoin && r.issues.some((x) => x === 'UNKNOWN_BASIS_INBOUND' || x === 'EARLIER_UNRESOLVED' || x === 'ENTERED_FX') || (!r.stablecoin && !r.counted && r.lots.some((l) => l.issue === 'MISSING_OPENING_LOTS'))).length
  const odd = w.ledger.reviews.filter((r) => (r.reason === 'TRANSFER_OUT' || r.reason === 'UNSUPPORTED_ACTIVITY') && lagosDate(r.time).startsWith(`${REPORT_YEAR}-`)).length
  const empty = data.facts.length === 0
  return (
    <>
      <h1>Your {REPORT_YEAR} on Solana</h1>
      {!w.fxOk && <p className="notice" role="alert">The Central Bank’s rates aren’t available right now, so naira results can’t be worked out. Dollar results are still right.</p>}
      {data.coingecko !== 'ok' && <p className="notice" role="alert">{data.coingecko.replace(/\.$/, '')}. Some trades couldn’t be priced, so they’re left out below.</p>}
      {data.truncated && <p className="notice" role="alert"><b>This result is partial.</b> This wallet has more transactions than Offset reads, so older ones are missing. Sales that depend on them are left out.</p>}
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
            ) : report.dollars.sales > 0 ? (
              <>
                <p>In dollars so far, waiting for an official naira rate:</p>
                <dl className="sum">
                  <div><dt>Gains</dt><dd><Dollars value={report.dollars.gains} /></dd></div>
                  <div><dt>Losses</dt><dd><Dollars value={report.dollars.losses} /></dd></div>
                  <div className="total"><dt>Net in dollars</dt><dd><Dollars value={report.dollars.net} /></dd></div>
                </dl>
              </>
            ) : (
              <>
                <p className="lead">{c.disposals === 1 ? 'Your sale needs' : `Your ${c.disposals} sales need`} a little more information.</p>
                {gaps > 0 && <p className="actions"><Link className="button primary" href={`/w/${address}/costs`}>Answer a few questions</Link></p>}
              </>
            )}
            <div className="cover">
              <div className="bar" role="img" aria-label={`${c.counted} of ${c.disposals} sales counted`}><i style={{ width: `${(c.counted / c.disposals) * 100}%` }} /></div>
              <p><b>{c.counted} of {plural(c.disposals, 'sale')} counted.</b> {c.excluded > 0 && <Link href={`/w/${address}/trades?show=out`}>See the {c.excluded} left out</Link>}</p>
              {c.disputed > 0 && <p className="notice"><b>{plural(c.disputed, 'counted sale')} has conflicting prices.</b> CoinGecko observations differ by more than 25%. Review those sales before relying on this total. <Link href={`/w/${address}/trades?show=disputed`}>Review prices</Link></p>}
              {c.awaitingFx > 0 && <p className="wait">{plural(c.awaitingFx, 'sale')} awaiting exchange-rate review.</p>}
              {c.orderUncertain > 0 && <p className="notice"><b>Provisional: purchase order may change.</b> {plural(c.orderUncertain, 'counted sale')} could change once missing purchase dates and costs are established. <Link href={`/w/${address}/costs`}>Review missing records</Link></p>}
              {c.entered > 0 && <p className="help">{plural(c.entered, 'counted sale')} {c.entered === 1 ? 'uses' : 'use'} a cost entered by you.</p>}
              {c.estimated > 0 && <p className="wait">{plural(c.estimated, 'counted sale')} {c.estimated === 1 ? 'uses' : 'use'} an estimated arrival value, not what was paid. Without {c.estimated === 1 ? 'it' : 'them'}, your net result is <Naira value={report.ngn.net.sub(report.estimated.net)} dp={0} />.</p>}
            </div>
          </section>
          <p className="help">{w.linked.length ? `Estimate for the ${w.linked.length + 1} wallets in this review.` : `Estimate for the wallet in this review.`} These are realised results: what you gained or lost on things you actually sold, not your tax bill.</p>
        </>
      )}
      </div>
      {!empty && (
        <section className="next">
          <h2>What you can do</h2>
          <ul>
            {(gaps > 0 || c.orderUncertain > 0) && <li><Link href={`/w/${address}/costs`}><b>Fill the gaps</b><span>{gaps > 0 ? `${plural(gaps, 'sale')} ${gaps === 1 ? 'needs' : 'need'} something only you know.` : `${plural(c.orderUncertain, 'sale')} could still change.`}</span></Link></li>}
            <li><Link href={`/w/${address}/sell`}><b>See what a sale could change</b><span>A sale confirmed in {REPORT_YEAR} counts in this result. Unused losses carry forward.</span></Link></li>
            <li><Link href={`/w/${address}/export`}><b>Export for your accountant</b><span>A PDF and a spreadsheet, with every source.</span></Link></li>
          </ul>
        </section>
      )}
      </div>
      {!empty && <ReviewEvidence data={data} report={report} />}
      {!w.example && <Wallets />}
      <section className="scope">
        <p>
          {w.example ? `${plural(data.facts.length, 'illustrative transaction')}, dated ${day(data.earliest!)} to ${day(data.facts.at(-1)!.time)}. Each uses CoinGecko’s price for its own date.` : `Read ${moment(data.importedAt)}: ${plural(data.facts.length, 'transaction')}${data.earliest ? ` going back to ${day(data.earliest)}` : ''}.`}
          {data.fromCoinGecko > 0 && ` ${plural(data.fromCoinGecko, 'deposit')} would have been missed without CoinGecko.`}
          {data.drops > 0 && ` ${plural(data.drops, 'deposit')} of tokens you never sold ${data.drops === 1 ? 'was' : 'were'} skipped.`}
        </p>
        <p className="actions">
          {!w.example && <button onClick={w.refresh} disabled={!!w.refreshing}>{w.refreshing ? 'Updating…' : 'Update'}</button>}
          {!w.example && <button onClick={async () => { await w.forget(); router.push('/') }}>Remove from this device</button>}
        </p>
        {w.refreshError && <p className="error" role="alert">{w.refreshError}</p>}
      </section>
      <Credit />
    </>
  )
}
