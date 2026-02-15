import type { Metadata } from 'next'
import { LinkButton } from '@/components/ui/button'
import { AuthHeading } from '@/app/_components/auth-heading'
import { ResetForm } from './reset-form'

export const metadata: Metadata = { title: 'Choose a new password' }

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { token } = await searchParams
  if (!token) return (
    <>
      <AuthHeading title="This link is not valid" description="Open the link from the reset email, or ask for a new one." />
      <LinkButton href="/forgot-password">Request a reset link</LinkButton>
    </>
  )
  return (
    <>
      <AuthHeading title="Choose a new password" description="Saving it signs you out on every device." />
      <ResetForm token={token} />
    </>
  )
}
