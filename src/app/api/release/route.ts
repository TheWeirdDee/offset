export const dynamic = 'force-static'
export function GET() {
  return Response.json({ commit: process.env.OFFSET_RELEASE_COMMIT || 'unknown', dirty: process.env.OFFSET_RELEASE_DIRTY !== 'false' })
}
