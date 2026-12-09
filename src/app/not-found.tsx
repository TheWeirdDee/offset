import Link from 'next/link'
export default function NotFound() {
  return (
    <main id="main" className="work">
      <section className="empty">
        <h1>Nothing at this address</h1>
        <p>If you were opening a wallet, check that its address was copied in full.</p>
        <Link className="button primary" href="/">Review a wallet</Link>
      </section>
    </main>
  )
}
