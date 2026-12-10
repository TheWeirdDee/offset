import { redirect } from 'next/navigation'
import { EXAMPLE } from '@/lib/words.ts'

export default function Example() {
  redirect(`/w/${EXAMPLE}`)
}
