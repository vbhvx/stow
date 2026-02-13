import { env } from '@/lib/env'
import type { OutgoingMail } from '@/lib/integrations/email'

const url = (path: string) => `${env().APP_URL}${path}`

export const verifyEmailMail = (to: string, name: string, token: string): OutgoingMail => {
  const link = url(`/verify-email?token=${encodeURIComponent(token)}`)
  return { to, subject: 'Confirm your email for Stow', link, text: `Hi ${name},\n\nConfirm your email address to start using Stow:\n${link}\n\nThe link works once and expires in 24 hours. If you did not sign up, you can ignore this message.` }
}
export const resetPasswordMail = (to: string, token: string): OutgoingMail => {
  const link = url(`/reset-password?token=${encodeURIComponent(token)}`)
  return { to, subject: 'Reset your Stow password', link, text: `Someone asked to reset the password for this address.\n\nChoose a new password:\n${link}\n\nThe link works once and expires in 30 minutes. If this was not you, ignore this message; your password has not changed.` }
}
export const otpMail = (to: string, code: string): OutgoingMail => ({
  to, subject: `Your Stow code: ${code}`, text: `Your one-time code is ${code}.\n\nIt expires in 10 minutes and works once. If you did not try to sign in, change your password.`,
})
export const inviteMail = (to: string, orgName: string, inviter: string, role: string, token: string, expires: Date): OutgoingMail => {
  const link = url(`/invite/${encodeURIComponent(token)}`)
  return { to, subject: `${inviter} invited you to ${orgName} on Stow`, link, text: `${inviter} invited you to join ${orgName} as ${role}.\n\nAccept the invitation:\n${link}\n\nSign in or create an account with ${to} to accept. The link works once and expires on ${expires.toUTCString()}.` }
}
export const accountDeletionMail = (to: string): OutgoingMail => ({
  to, subject: 'Your Stow account was deleted', text: `Your Stow account, and any organization you were the only member of, has been permanently deleted. This cannot be undone.\n\nIf you did not do this, contact us right away.`,
})
