import { notFound, redirect } from 'next/navigation'
import { homeFor, optionalAuth } from '@/lib/server/session'

export const dynamic = 'force-dynamic'

/**
 * Unknown addresses: signed-in people go to their dashboard, everyone else to the login page.
 * Only reached when no real route matched. An organization URL you do not belong to is a real route and
 * still answers 404, so whether an organization exists is never revealed.
 */
export default async function UnknownAddress({ params }: { params: Promise<{ rest: string[] }> }) {
  const { rest } = await params
  if (rest[0] === 'api' || rest[0] === '_next') notFound() // machines get a status code, not a redirect
  const auth = await optionalAuth()
  redirect(auth ? await homeFor(auth.user) : '/login')
}
