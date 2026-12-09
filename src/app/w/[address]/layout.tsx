import { isAddress } from '@solana/kit'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { Shell } from '@/ui/shell.tsx'
import { Workspace } from '@/ui/workspace.tsx'

export const metadata: Metadata = { title: 'Wallet review', robots: { index: false, follow: false } }

export default async function Layout({ params, children }: { params: Promise<{ address: string }>; children: ReactNode }) {
  const { address } = await params
  if (!isAddress(address)) notFound()
  return (
    <Workspace key={address} address={address}>
      <Shell>{children}</Shell>
    </Workspace>
  )
}
