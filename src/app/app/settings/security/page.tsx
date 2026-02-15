import type { Metadata } from 'next'
import Link from 'next/link'
import { ReauthPrompt } from '@/components/app/reauth-prompt'
import { Badge } from '@/components/ui/badge'
import { Notice, PageHeader, SectionTitle, Surface } from '@/components/ui/surface'
import { requireAuth } from '@/lib/server/session'
import { hasRecentAuth } from '@/modules/identity'
import { mfaStatus } from '@/modules/identity/mfa'
import { SessionsSection } from './sessions-section'
import { ChangePasswordForm, DisableTotp, EmailCodeToggle, RegenerateCodes, TotpSetup } from './security-forms'

export const metadata: Metadata = { title: 'Security' }
export const dynamic = 'force-dynamic'

export default async function SecurityPage() {
  const { user, session } = await requireAuth({ next: '/app/settings/security' })
  const mfa = await mfaStatus(user.id)
  const recent = hasRecentAuth(session)
  const reauth = (reason: string) => <ReauthPrompt hasPassword={user.hasPassword} reason={reason} />
  return (
    <>
      <PageHeader title="Security" description="How you sign in and how we know it is you." />
      <div className="grid gap-10">
        <section>
          <SectionTitle title="Password" />
          <Surface className="p-5">
            {user.hasPassword ? <ChangePasswordForm /> : (
              <p className="text-sm text-ink-2">This account signs in with a provider and has no password. To add one, <Link className="font-medium text-accent underline underline-offset-2" href="/forgot-password">ask for a reset link</Link> to {user.email}.</p>
            )}
          </Surface>
        </section>

        <section>
          <SectionTitle title="Two-step sign-in" description="After your password, we ask for a second proof. Turn on one or both." />
          <div className="grid gap-4">
            <Surface className="grid gap-4 p-5">
              <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold text-ink">Authenticator app</h3><Badge tone={mfa.totp ? 'accent' : 'neutral'}>{mfa.totp ? 'On' : 'Off'}</Badge></div>
              {!mfa.totp ? (
                <>
                  <p className="text-sm text-ink-2">Use an app such as 1Password, Authy or Google Authenticator to make a 6-digit code every 30 seconds. You also get 10 recovery codes.</p>
                  <TotpSetup />
                </>
              ) : recent ? (
                <div className="grid gap-5">
                  <RegenerateCodes remaining={mfa.recoveryRemaining} />
                  <div><DisableTotp /></div>
                </div>
              ) : reauth('Turning off the authenticator app or making new recovery codes needs a recent confirmation.')}
            </Surface>

            <Surface className="grid gap-3 p-5">
              <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold text-ink">Email code</h3><Badge tone={mfa.emailOtp ? 'accent' : 'neutral'}>{mfa.emailOtp ? 'On' : 'Off'}</Badge></div>
              <p className="text-sm text-ink-2">When you log in we email a 6-digit code to {user.email}. It works once for 10 minutes. Without an authenticator app, this is your second step.</p>
              {mfa.emailOtp && !recent ? reauth('Turning off email codes needs a recent confirmation.') : <EmailCodeToggle enabled={mfa.emailOtp} />}
            </Surface>
          </div>
        </section>

        <section><SessionsSection /></section>

        <Notice title="API keys">API keys belong to a workspace and are scoped to buckets and a permission. Create and revoke them under <Link className="font-medium text-accent underline underline-offset-2" href="/app/settings/api-keys">Settings, API keys</Link>.</Notice>
      </div>
    </>
  )
}
