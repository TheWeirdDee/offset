'use client'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Shown, Showcase } from '@/lib/showcase.ts'
import { Tick } from './motion.tsx'

gsap.registerPlugin(ScrollTrigger)
const ROOMY = '(min-width: 900px) and (min-height: 520px) and (prefers-reduced-motion: no-preference)'

/**
 * Holds a section still for a short stretch of scrolling and steps through it. The holding itself is
 * CSS (position: sticky), so keyboard, links and the back button work as on any page. On phones, short
 * windows and with reduced motion nothing is held.
 */
function useScene(steps: number, rest: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState(rest)
  const [live, setLive] = useState(false)
  useEffect(() => {
    const mm = gsap.matchMedia()
    mm.add(ROOMY, () => {
      setLive(true)
      let at = 0
      // Held just under the menu, or higher up when the window is too short to show it all.
      const top = () => {
        const n = Math.min(104, innerHeight - ref.current!.querySelector<HTMLElement>('.hold')!.offsetHeight - 24)
        ref.current!.style.setProperty('--top', `${n}px`)
        return n
      }
      setStep(0)
      const st = ScrollTrigger.create({
        trigger: ref.current, start: () => `top ${top()}px`, end: () => `+=${ref.current!.querySelector<HTMLElement>('.run')!.offsetHeight}`, invalidateOnRefresh: true,
        onUpdate: (self) => {
          const now = Math.min(steps - 1, Math.floor(self.progress * steps))
          if (now !== at) setStep((at = now))
        },
      })
      return () => {
        st.kill()
        setLive(false)
        setStep(rest)
      }
    })
    return () => mm.revert()
  }, [steps, rest])
  return { ref, step, setStep, live }
}

/** The sign and the card drift apart a little as the hero leaves. */
export function Drift({ children, by, className }: { children: ReactNode; by: number; className: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const mm = gsap.matchMedia()
    mm.add('(prefers-reduced-motion: no-preference) and (min-width: 900px)', () => {
      gsap.to(ref.current, { y: by, ease: 'none', scrollTrigger: { trigger: ref.current!.closest('section'), start: 'top top', end: 'bottom top', scrub: 0.8 } })
    })
    return () => mm.revert()
  }, [by])
  return <div ref={ref} className={className}>{children}</div>
}

const money = (r: Shown) => (r.ngn ? <b className={`num ${r.loss ? 'loss' : 'gain'}`}>{r.ngn}</b> : <span className="chip wait">{r.why}</span>)

function Address() {
  return (
    <>
      <div className="fake-input"><span>7pQv…Example…m4Ka</span><Tick /></div>
      <p className="help">A Solana wallet. Nothing to connect or sign.</p>
      <ul className="ticks">{['Transactions found on Solana', 'Trades priced by CoinGecko', 'Balances checked for anything missing'].map((x) => <li key={x}><Tick />{x}</li>)}</ul>
    </>
  )
}
function Checked({ show }: { show: Showcase }) {
  const out = show.rows.find((r) => !r.ngn)!
  return (
    <>
      <div className="headline"><span>Supported net result</span><b className={`num ${show.netLoss ? 'loss' : 'gain'}`}>{show.net}</b></div>
      <Segments n={show.counted} of={show.total} />
      <p><b>{show.counted} of {show.total} sales counted</b></p>
      <div className="flag"><div><b>{out.token} for {out.got}</b><small>{out.date}</small></div><span className="chip wait">{out.why}</span></div>
      <p className="help">Offset says what it left out, and why.</p>
    </>
  )
}
function Sheet({ show }: { show: Showcase }) {
  return (
    <div className="paper sheet">
      <table>
        <caption>Realised results, 2026<small>Illustrative example</small></caption>
        <thead><tr><th>Sold</th><th>Dollars</th><th>Rate</th><th>Naira</th></tr></thead>
        <tbody>
          {show.rows.slice(0, 3).map((r) => (
            <tr key={r.href}><th scope="row">{r.token}<small>{r.date.replace(' 2026', '')}</small></th><td className="num">{r.usd ?? '–'}</td><td className="num">{r.rate ?? '–'}</td><td className="num">{r.ngn ?? <span className="quiet">Left out</span>}</td></tr>
          ))}
        </tbody>
        <tfoot><tr><th scope="row" colSpan={2}>Net, {show.counted} of {show.total} sales</th><td /><td className="num">{show.net}</td></tr></tfoot>
      </table>
    </div>
  )
}
export const Segments = ({ n, of }: { n: number; of: number }) => (
  <div className="segments" role="img" aria-label={`${n} of ${of} sales counted`}>{Array.from({ length: of }, (_, i) => <i key={i} className={i < n ? 'on' : ''} style={{ '--i': i } as CSSProperties} />)}</div>
)

const STEPS: [string, string][] = [
  ['Paste a wallet address', 'Offset reads its trades from Solana and prices them with CoinGecko. It only looks.'],
  ['Check your result', 'See what counted and what didn’t. Fill any gaps, or preview what selling something would change.'],
  ['Download your worksheet', 'A PDF and a spreadsheet your accountant can check line by line.'],
]
export function Walkthrough({ show }: { show: Showcase }) {
  const { ref, step, setStep, live } = useScene(3, 1)
  return (
    <div ref={ref} className="scene">
      <div className="hold">
        <div className="in">
          <h2>From a wallet address to a worksheet</h2>
          <ol className="walk">
            {STEPS.map(([title, text], i) => (
              <li key={title} className={i === step ? 'now' : ''}>
                <h3><button type="button" aria-pressed={i === step} onClick={() => setStep(i)}><span className="n">{i + 1}</span>{title}</button></h3>
                <p>{text}</p>
                <div className="view" aria-hidden={live && i !== step ? true : undefined}>
                  <span className="tag">Illustrative example</span>
                  {i === 0 ? <Address /> : i === 1 ? <Checked show={show} /> : <Sheet show={show} />}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className="run" aria-hidden="true" />
    </div>
  )
}

/** Beside the questions: one sale going from left out to counted. */
export function Questions({ show, children }: { show: Showcase | null; children: ReactNode }) {
  const { ref, step, live } = useScene(3, 2)
  const g = show?.gap
  const at = live ? step : 2
  return (
    <div ref={ref} className="scene">
      <div className="hold">
        <div className="in asked">
          <div className="aside">
            <h2>Questions</h2>
            {g && (
              <div className={`story at${at}`}>
                <div className="story-top"><b>How a sale gets counted</b><span className="tag">Illustrative example</span></div>
                <div className="flag"><div><b>{g.before.quantity} {g.before.token} sold</b><small>{g.before.date}, for {g.before.proceeds}</small></div><span className={`chip ${at < 2 ? 'wait' : 'good'}`}>{at < 2 ? 'Left out' : 'Counted'}</span></div>
                <ol className="track">
                  <li className="on"><b>Purchase cost missing</b><span>It arrived from an exchange, so the wallet doesn’t know.</span></li>
                  <li className={at > 0 ? 'on' : ''}><b>Cost entered</b><span>You add the {g.paid} you paid. It’s marked as yours.</span></li>
                  <li className={at > 1 ? 'on' : ''}><b>Included in the review</b><span className={`num ${g.after.loss ? 'loss' : 'gain'}`}>{g.after.usd}{g.after.ngn && `, or ${g.after.ngn}`}</span></li>
                </ol>
                <div className="story-end"><Segments n={at < 2 ? show.counted : g.counted} of={show.total} /><span>{at < 2 ? show.counted : g.counted} of {show.total} sales counted</span></div>
              </div>
            )}
          </div>
          <div className="qs">{children}</div>
        </div>
      </div>
      <div className="run" aria-hidden="true" />
    </div>
  )
}

/** The first screen's preview of a finished review. */
export function Review({ show }: { show: Showcase }) {
  const inn = show.rows.find((r) => r.ngn)!, out = show.rows.find((r) => r.usd && !r.ngn) ?? show.rows.find((r) => !r.ngn)!
  return (
    <div className="review">
      <div className="review-top"><b>2026 review</b><span className="tag">Illustrative example</span></div>
      <div className="headline"><span>Supported net result</span><b className={`num ${show.netLoss ? 'loss' : 'gain'}`}>{show.net}</b></div>
      <dl className="pair"><div><dt>Gains</dt><dd className="num gain">{show.gains}</dd></div><div><dt>Losses</dt><dd className="num loss">{show.losses}</dd></div></dl>
      <div className="cov"><Segments n={show.counted} of={show.total} /><span>{show.counted} of {show.total} sales counted</span></div>
      {[inn, out].map((r) => (
        <a key={r.href} className="flag" href={r.href}><div><b>{r.token} for {r.got}</b><small>{r.date}</small></div>{money(r)}</a>
      ))}
      <a className="more" href="/w/example/export">See the worksheet</a>
    </div>
  )
}
