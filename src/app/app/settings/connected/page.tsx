import type { Metadata } from 'next'
import { buttonClass } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Notice, PageHeader, Surface } from '@/components/ui/surface'
import { requireAuth } from '@/lib/server/session'
import { formatDate } from '@/lib/utils'
import { enabledProviders, listConnectedAccounts, type OAuthProvider } from '@/modules/identity/oauth'
import { DisconnectButton } from './disconnect'

export const metadata: Metadata = { title: 'Connected accounts' }
export const dynamic = 'force-dynamic'

const NAMES: Record<OAuthProvider, string> = { google: 'Google', github: 'GitHub' }

export default async function ConnectedPage() {
  const { user } = await requireAuth({ next: '/app/settings/connected' })
  const linked = await listConnectedAccounts(user.id)
  const enabled = enabledProviders()
  const providers = (['google', 'github'] as const).filter((p) => enabled.includes(p) || linked.some((l) => l.provider === p))
  return (
    <>
      <PageHeader title="Connected accounts" description="Sign-in providers linked to your Stow account." />
      {enabled.length === 0 && (
        <div className="mb-6"><Notice title="OAuth is not configured in this environment">Google and GitHub sign-in need a client ID and secret in the server settings. Until then, only email and password work.</Notice></div>
      )}
      {providers.length === 0 ? null : (
        <ul className="grid gap-3">
          {providers.map((p) => {
            const l = linked.find((x) => x.provider === p)
            return (
              <li key={p}>
                <Surface className="flex flex-wrap items-center justify-between gap-4 p-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-semibold text-ink">{NAMES[p]}</h2><Badge tone={l ? 'accent' : 'neutral'}>{l ? 'Connected' : 'Not connected'}</Badge></div>
                    <p className="mt-1 break-all text-sm text-ink-2">
                      {l ? <>{l.email ?? 'No email on file'}, connected {formatDate(l.linkedAt)}.</> : <>The {NAMES[p]} address must be {user.email} and verified by {NAMES[p]}. Otherwise {NAMES[p]} creates a separate account.</>}
                    </p>
                  </div>
                  {l
                    ? <DisconnectButton provider={p} label={NAMES[p]} onlyMethod={!user.hasPassword && linked.length <= 1} />
                    : <a href={`/api/auth/oauth/${p}/start?next=${encodeURIComponent('/app/settings/connected')}`} className={buttonClass('secondary', 'sm')} aria-label={`Connect ${NAMES[p]}`}>Connect</a>}
                </Surface>
              </li>
            )
          })}
        </ul>
      )}
      {!user.hasPassword && linked.length > 0 && <p className="mt-6 text-sm text-ink-2">You have no password, so you cannot remove your last connected account. Use the reset link on the login page to set one first.</p>}
    </>
  )
}
