'use client'
export default function Oops({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="main" className="work">
      <section className="empty" role="alert">
        <h1>Something went wrong</h1>
        <p>Nothing you typed in was lost. If you had just approved a sale, check your wallet’s activity before selling again.</p>
        <button className="primary" onClick={reset}>Try again</button>
      </section>
    </main>
  )
}
