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

export function Nav({ example }: { example: boolean }) {
  const path = usePathname()
  const links: [string, string][] = [...(example ? [['/example', 'Example'] as [string, string]] : []), ['/method', 'How it works'], ['/#faq', 'Questions']]
  return (
    <nav aria-label="Main">
      {links.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>{label}</Link>)}
      <Link className="button edge" href="/#address">Review my trades</Link>
    </nav>
  )
}

export const Mark = () => (
  <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
    <defs><linearGradient id="mark" x1="0" y1="1" x2="1" y2="0"><stop stopColor="#0257ff" /><stop offset=".45" stopColor="#60f2ff" /><stop offset=".75" stopColor="#f27bd8" /><stop offset="1" stopColor="#ffa768" /></linearGradient></defs>
    <path fill="url(#mark)" d="M1 4h18v7H1zM7 15h18v7H7z" />
  </svg>
)
export const Tick = () => <span className="tick"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.5 5 9l4.5-5.5" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg></span>
