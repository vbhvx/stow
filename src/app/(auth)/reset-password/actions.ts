'use server'
import { redirect } from 'next/navigation'
import { getRequestMeta } from '@/lib/server/session'
import { DomainError } from '@/lib/errors'
import { resetPassword } from '@/modules/identity'
import type { ActionState } from '@/lib/server/actions'
import { act, field } from '@/app/_lib/act'

export async function resetPasswordAction(token: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const password = field(fd, 'password')
    if (password !== field(fd, 'confirm')) throw new DomainError('VALIDATION', 'The two passwords do not match.', { field: 'confirm' })
    await resetPassword(token, password, await getRequestMeta())
    redirect('/login?notice=password-reset')
  })
}
