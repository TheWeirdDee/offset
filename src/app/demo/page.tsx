import Link from 'next/link'
export const metadata = { title: 'Watch the Offset walkthrough' }
export default function Demo() {
  return <main id="main" className="work demo-page">
    <p className="who">A worksheet, from missing cost to export</p>
    <h1>See Offset in under three minutes</h1>
    <p>This captioned walkthrough uses fictional example trades and saved historical provider rates. It shows the working app, purchase-record correction and PDF download. No real wallet is signed and no funds move.</p>
    <video controls playsInline preload="metadata" poster="/demo-poster.png" style={{ width: '100%', borderRadius: 24, border: '1px solid var(--line)' }}>
      <source src="/offset-demo.webm" type="video/webm" />
      <track kind="captions" src="/demo-captions.vtt" srcLang="en" label="English" default />
      Your browser cannot play this video. <a href="/offset-demo.webm">Download the walkthrough</a>.
    </video>
    <p className="actions"><Link className="button primary" href="/w/example">Try the same example</Link><Link className="button" href="/">Review your own wallet</Link><a href="/offset-demo.webm" download>Download video</a></p>
    <details><summary>Walkthrough transcript</summary><ol>
      <li>Start with a public Solana address. Reading does not require a wallet signature.</li>
      <li>Review supported gains and losses alongside the excluded sales and reasons.</li>
      <li>Upload exchange history locally. Review the matched illustrative WIF purchase before applying it.</li>
      <li>See the updated result and inspect the purchase lots, dollar valuation and historical exchange rate.</li>
      <li>Download the PDF or CSV, then keep a restorable answers copy.</li>
      <li>This is a partial-scope gain/loss worksheet for an accountant to review, not a tax bill or proof of a real mainnet sale.</li>
    </ol></details>
  </main>
}
