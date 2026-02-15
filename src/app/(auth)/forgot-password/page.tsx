import type { Metadata } from 'next'
import Link from 'next/link'
import { isProd } from '@/lib/env'
import { emailProviderConfigured } from '@/lib/integrations/email'
import { AuthHeading } from '@/app/_components/auth-heading'
import { ForgotForm } from './forgot-form'

export const metadata: Metadata = { title: 'Reset your password' }

export default function ForgotPasswordPage() {
  return (
    <>
      <AuthHeading title="Reset your password" description="Enter the address you signed up with and we will email you a link to choose a new password." />
      <ForgotForm devInbox={!isProd() && !emailProviderConfigured()} />
      <p className="mt-6 text-sm text-ink-2">Remembered it? <Link className="font-medium text-accent underline underline-offset-2" href="/login">Log in</Link></p>
    </>
  )
}
