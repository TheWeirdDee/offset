'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'

/** Marks the page as scrolled for the navbar, and fades in blocks as they arrive. */
export function Motion() {
  const path = usePathname()
  useEffect(() => {
    const mark = () => document.documentElement.toggleAttribute('data-scrolled', scrollY > 24)
    mark()
    addEventListener('scroll', mark, { passive: true })
    return () => removeEventListener('scroll', mark)
  }, [])
  useEffect(() => {
    // Only hides what is below the fold, so nothing depends on this script to be readable.
    const below = [...document.querySelectorAll('[data-reveal]')].filter((e) => e.getBoundingClientRect().top > innerHeight)
    below.forEach((e) => e.classList.add('pre'))
    const seen = new IntersectionObserver((all) => all.forEach((x) => {
      if (!x.isIntersecting) return
      x.target.classList.remove('pre')
      seen.unobserve(x.target)
    }), { rootMargin: '0px 0px -8% 0px' })
    below.forEach((e) => seen.observe(e))
    return () => seen.disconnect()
  }, [path])
  return null
}

export function Nav() {
  const path = usePathname()
  const links: [string, string][] = [['/w/example', 'Example'], ['/method', 'How it works'], ['/#faq', 'Questions']]
  return (
    <nav aria-label="Main">
      {links.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>{label}</Link>)}
      <Link className="button edge" href="/#address">Review my trades</Link>
    </nav>
  )
}

/** Two ink dots, printed slightly off. */
export const Mark = () => (
  <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" style={{ isolation: 'isolate' }}>
    <circle cx="10.5" cy="11" r="8.5" fill="#8ab23f" />
    <circle cx="17.5" cy="17" r="8.5" fill="#1d5a34" style={{ mixBlendMode: 'multiply' }} />
  </svg>
)
export const Tick = () => <span className="tick"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.5 5 9l4.5-5.5" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg></span>
