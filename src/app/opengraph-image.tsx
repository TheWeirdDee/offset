import { ImageResponse } from 'next/og'

export const alt = 'Offset. See what you gained or lost on Solana, in naira.'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#0b4f37', color: '#fff', padding: 80 }}>
        <div style={{ fontSize: 48 }}>Offset</div>
        <div style={{ fontSize: 84, lineHeight: 1.1, letterSpacing: -2, maxWidth: 980 }}>See what you gained or lost on Solana, in naira.</div>
        <div style={{ fontSize: 30, color: '#cfe3d6' }}>Data by Coingecko API. Not tax advice.</div>
      </div>
    ),
    size,
  )
}
