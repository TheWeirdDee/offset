import type { NextConfig } from 'next'
import { execFileSync } from 'node:child_process'
const git = (...args: string[]) => { try { return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return '' } }
const releaseCommit = process.env.VERCEL_GIT_COMMIT_SHA || git('rev-parse', 'HEAD') || 'unknown'
const releaseDirty = process.env.VERCEL_GIT_COMMIT_SHA ? 'false' : String(Boolean(git('status', '--porcelain')))

// Next's own inline scripts need 'unsafe-inline'. Everything else is this site only: no outside script, frame, form or request.
const csp = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:", "font-src 'self'", "media-src 'self'", `connect-src 'self'${process.env.NODE_ENV === 'development' ? ' ws:' : ''}`, "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ')

const config: NextConfig = {
  poweredByHeader: false,
  env: { OFFSET_RELEASE_COMMIT: releaseCommit, OFFSET_RELEASE_DIRTY: releaseDirty },
  turbopack: { root: import.meta.dirname },
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' }, // wallet addresses are in the path
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Content-Security-Policy', value: csp },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ] }]
  },
}
export default config
