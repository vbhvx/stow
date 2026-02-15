'use server'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { clearSessionCookie, getAuth, THEME_COOKIE } from '@/lib/server/session'
import { updatePreferences } from '@/modules/identity'

export async function logoutAction() {
  await clearSessionCookie()
  redirect('/login?notice=signed-out')
}

export async function setThemeAction(theme: 'system' | 'light' | 'dark') {
  if (!['system', 'light', 'dark'].includes(theme)) return
  const jar = await cookies()
  if (theme === 'system') jar.delete(THEME_COOKIE)
  else jar.set(THEME_COOKIE, theme, { path: '/', maxAge: 365 * 86_400, sameSite: 'lax' })
  const auth = await getAuth()
  if (auth) await updatePreferences(auth.user.id, { theme })
}
