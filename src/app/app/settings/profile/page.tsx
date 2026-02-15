import type { Metadata } from 'next'
import Link from 'next/link'
import { Badge, RoleBadge, StatusBadge } from '@/components/ui/badge'
import { DescriptionList, EmptyState, PageHeader, SectionTitle, Surface } from '@/components/ui/surface'
import { requireAuth } from '@/lib/server/session'
import { formatDateTime } from '@/lib/utils'
import { listUserActivity } from '@/modules/audit'
import { listWorkspaces } from '@/modules/workspaces'
import { auditLabel as label } from '@/app/_lib/labels'
import { listConnectedAccounts } from '@/modules/identity/oauth'
import { ResendVerification } from '@/app/_components/resend-verification'
import { devMailAvailable } from '@/app/_lib/checklist'
import { PreferencesForm, ProfileForm } from './forms'

export const metadata: Metadata = { title: 'Profile' }

const PROVIDER_NAMES = { google: 'Google', github: 'GitHub' } as const

export default async function ProfilePage() {
  const { user } = await requireAuth({ next: '/app/settings/profile' })
  const [activity, workspaces, linked] = await Promise.all([listUserActivity(user.id, 30), listWorkspaces(user.id), listConnectedAccounts(user.id)])
  const n = user.preferences.notifications
  const p = user.preferences.profile
  return (
    <>
      <PageHeader title="Profile" description="Your personal information, preferences, workspaces and account activity." />
      <div className="grid gap-10">
        <section>
          <SectionTitle title="Personal information" description="Your name, work details, language and time zone." />
          <Surface className="grid gap-6 p-5">
            <DescriptionList items={[
              { label: 'Email address', value: <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="break-all">{user.email}</span>{user.emailVerified ? <Badge tone="accent">Verified</Badge> : <Badge tone="warn">Not verified</Badge>}</span> },
              { label: 'Member since', value: formatDateTime(user.createdAt) },
            ]} />
            {!user.emailVerified && (
              <div className="grid gap-2">
                <p className="text-sm text-ink-2">Verify your email to create API keys and signed links. The link is in the email we sent you.</p>
                <ResendVerification devMail={devMailAvailable()} />
              </div>
            )}
            <ProfileForm displayName={user.displayName} timezone={user.timezone} locale={user.locale} company={p?.company} jobRole={p?.jobRole} />
          </Surface>
        </section>
        <section>
          <SectionTitle title="Preferences" description="Theme, what you store, and which emails you get." />
          <Surface className="p-5"><PreferencesForm theme={user.preferences.theme ?? 'system'} useCase={user.preferences.useCase} notifications={{ product: n?.product ?? false, usageAlerts: n?.usageAlerts ?? true }} /></Surface>
        </section>
        <section>
          <SectionTitle title="Your workspaces" description="Switch from the menu at the top of the left rail." />
          {workspaces.length === 0 ? <EmptyState title="No workspaces yet" description="Create one from the workspace menu, or accept an invitation." /> : (
            <Surface>
              <ul className="divide-y divide-line">
                {workspaces.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 text-sm">
                    <div className="min-w-0">
                      <span className="font-medium text-ink">{o.name}</span>
                      <p className="text-[13px] text-muted">{o.plan} plan</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2"><RoleBadge role={o.role} />{o.status !== 'active' && <StatusBadge status={o.status} />}</div>
                  </li>
                ))}
              </ul>
            </Surface>
          )}
        </section>
        <section>
          <SectionTitle title="Connected accounts" actions={<Link href="/app/settings/connected" className="text-sm font-medium text-ink underline underline-offset-2">Manage connected accounts</Link>} />
          <p className="text-sm text-ink-2">{linked.length === 0 ? 'No sign-in providers are connected. You sign in with your email and password.' : `Connected: ${linked.map((l) => PROVIDER_NAMES[l.provider as keyof typeof PROVIDER_NAMES] ?? l.provider).join(', ')}.`}</p>
        </section>
        <section>
          <SectionTitle title="Activity history" description="Sign-ins and changes to your account, newest first." />
          {activity.length === 0 ? <EmptyState title="Nothing yet" description="Sign-ins and security changes will be listed here." /> : (
            <Surface>
              <ul className="divide-y divide-line">
                {activity.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-3 text-sm">
                    <span className="text-ink">{label(a.action)}</span>
                    <span className="tnum text-[13px] text-muted"><time dateTime={new Date(a.createdAt).toISOString()}>{formatDateTime(a.createdAt)}</time>{a.ip ? `, from ${a.ip}` : ''}</span>
                  </li>
                ))}
              </ul>
            </Surface>
          )}
        </section>
      </div>
    </>
  )
}
