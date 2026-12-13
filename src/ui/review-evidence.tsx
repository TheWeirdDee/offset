import Link from 'next/link'
import type { Report } from '@/engine/report.ts'
import type { Imported } from '@/lib/import.ts'
import { breakdown, CAUSE, coingeckoUse, limits } from '@/lib/coverage.ts'
import { usd } from '@/lib/words.ts'

export function ReviewEvidence({ data, report }: { data: Imported; report: Report }) {
  const coverage = breakdown(report), cg = coingeckoUse(data), stopped = limits(data)
  return <section className="review-evidence stack" aria-label="Coverage and data evidence">
    {stopped.length > 0 && <div className="notice"><h2>This reading is incomplete</h2><ul>{stopped.map(s => <li key={s}>{s}</li>)}</ul><p>More sales or older purchases may be missing. Exported totals carry these same limits.</p></div>}
    <div className="evidence-grid">
      <section className="box stack">
        <h2>What is covered?</h2>
        <p><b>{usd(coverage.inTotal)} of {usd(coverage.known)}</b> in known sale proceeds is represented in the supported total.</p>
        <p className="help">{coverage.unpriced} sales have unknown proceeds and are outside that value comparison. Coverage is not a confidence score.</p>
        {coverage.causes.length > 0 && <><h3>Why sales are left out</h3><ul className="coverage-causes">{coverage.causes.map(({ cause, n }) => <li key={cause}><b>{n} · {CAUSE[cause].name}</b><span>{CAUSE[cause].what} <Link href={`/w/${data.address}/${CAUSE[cause].act ?? 'trades?show=out'}`}>{CAUSE[cause].act ? 'Review missing records' : 'See affected sales'}</Link></span></li>)}</ul></>}
      </section>
      <details className="box evidence-source">
        <summary>What CoinGecko contributed</summary>
        <dl className="sum">
          <div><dt>Swaps valued from trade records</dt><dd>{cg.records}</dd></div>
          <div><dt>Swaps valued from historical prices</dt><dd>{cg.prices}</dd></div>
          <div><dt>Swaps valued from stablecoin amounts</dt><dd>{cg.dollars}</dd></div>
          <div><dt>Swaps still missing a price</dt><dd>{cg.none}</dd></div>
          <div><dt>Relevant deposits discovered</dt><dd>{cg.deposits}</dd></div>
          <div><dt>Valuations cross-checked</dt><dd>{cg.checked}</dd></div>
        </dl>
        {cg.typical !== null && <p className="help">Historical observations: typical distance {cg.typical} minutes; furthest {cg.furthest} minutes. Each sale names its source and observation time.</p>}
        {cg.kinds.length > 0 && <ul>{cg.kinds.map(([kind, n]) => <li key={kind}>{n} · {kind}</li>)}</ul>}
        <p className="help">Trades against dollar stablecoins use their onchain amounts at the peg. Other supported valuations depend on CoinGecko; the example uses saved provider observations.</p>
      </details>
    </div>
  </section>
}
