export const dynamic = 'force-static'
export function GET() {
  return Response.json({ commit: process.env.OFFSET_RELEASE_COMMIT || 'unknown', dirty: process.env.OFFSET_RELEASE_DIRTY === 'unknown' ? null : process.env.OFFSET_RELEASE_DIRTY !== 'false', source: process.env.OFFSET_RELEASE_SOURCE || 'unknown', interface: 'dark-review-v2', inputs: JSON.parse(process.env.OFFSET_RELEASE_INPUTS || '[]'), hosting: process.env.OFFSET_RELEASE_HOSTING || 'unknown' })
}
