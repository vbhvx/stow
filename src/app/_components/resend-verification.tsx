'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ActionForm, FormMessage, SubmitButton } from '@/components/ui/form'
import { recheckVerificationAction, resendVerificationEmailAction } from './checklist-actions'

/** "Resend verification email", with a link to the dev inbox when mail is not really sent. */
export function ResendVerification({ devMail, size = 'sm' }: { devMail?: boolean; size?: 'sm' | 'md' }) {
  return (
    <ActionForm action={resendVerificationEmailAction} className="grid gap-2" resetOnSuccess={false}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <SubmitButton variant="secondary" size={size} pendingLabel="Sending">Resend verification email</SubmitButton>
        {devMail && <Link href="/dev/mail" className="text-sm text-ink underline underline-offset-2">Open the dev inbox</Link>}
      </div>
      <FormMessage />
    </ActionForm>
  )
}

/** Checks the account again and reloads the page when the email is now verified. */
export function RecheckVerification({ path, label = 'I verified, continue' }: { path: string; label?: string }) {
  const router = useRouter()
  return (
    <ActionForm action={recheckVerificationAction.bind(null, path)} className="grid gap-2" onSuccess={() => router.refresh()} resetOnSuccess={false}>
      <div><SubmitButton size="sm" pendingLabel="Checking">{label}</SubmitButton></div>
      <FormMessage />
    </ActionForm>
  )
}
