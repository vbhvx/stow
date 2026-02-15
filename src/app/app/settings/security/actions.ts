'use server'
import { revalidatePath } from 'next/cache'
import { DomainError } from '@/lib/errors'
import { changePassword, requireRecentAuth } from '@/modules/identity'
import { beginTotpSetup, confirmTotpSetup, disableTotp, mfaStatus, regenerateRecoveryCodes, setEmailOtpEnabled } from '@/modules/identity/mfa'
import type { ActionState } from '@/lib/server/actions'
import { act, field } from '@/app/_lib/act'
import { authForAction } from '@/app/_lib/auth'

export async function changePasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { user, session } = await authForAction()
    const next = field(fd, 'next')
    if (next !== field(fd, 'confirm')) throw new DomainError('VALIDATION', 'The two new passwords do not match.', { field: 'confirm' })
    await changePassword(user.id, field(fd, 'current'), next, session.id)
    revalidatePath('/app/settings/security')
    return { ok: true, message: 'Password changed. Your other devices were signed out.' }
  })
}

export async function beginTotpSetupAction(): Promise<ActionState> {
  return act(async () => {
    const { user } = await authForAction()
    const s = await beginTotpSetup(user.id)
    return { ok: true, data: { secret: s.secret, qr: s.qrDataUrl } }
  })
}

export async function confirmTotpSetupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { user } = await authForAction()
    // No revalidation here: the page must keep showing the recovery codes until the person says they saved them.
    const codes = await confirmTotpSetup(user.id, field(fd, 'code'))
    return { ok: true, message: 'Authenticator app is on.', data: { codes } }
  })
}

export async function regenerateCodesAction(_: ActionState, __: FormData): Promise<ActionState> {
  return act(async () => {
    const { user, session } = await authForAction()
    requireRecentAuth(session)
    if (!(await mfaStatus(user.id)).totp) throw new DomainError('CONFLICT', 'Turn on the authenticator app first. Recovery codes belong to it.')
    const codes = await regenerateRecoveryCodes(user.id)
    revalidatePath('/app/settings/security')
    return { ok: true, message: 'New recovery codes created. The old ones no longer work.', data: { codes } }
  })
}

export async function disableTotpAction(_: ActionState, __: FormData): Promise<ActionState> {
  return act(async () => {
    const { user, session } = await authForAction()
    requireRecentAuth(session)
    await disableTotp(user.id)
    revalidatePath('/app/settings/security')
    return { ok: true, message: 'Authenticator app turned off.' }
  })
}

export async function setEmailOtpAction(enable: boolean, _: ActionState, __: FormData): Promise<ActionState> {
  return act(async () => {
    const { user, session } = await authForAction()
    if (!enable) requireRecentAuth(session)
    await setEmailOtpEnabled(user.id, enable)
    revalidatePath('/app/settings/security')
    return { ok: true, message: enable ? 'Email codes are on. You will be asked for one when you log in.' : 'Email codes are off.' }
  })
}
