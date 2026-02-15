import { requireWorkspace } from '@/lib/server/session'
import { can } from '@/modules/workspaces/rbac'
import { SettingsTabs } from './settings-tabs'

/** All settings in one place: personal pages first, then the workspace's, role-gated. */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const { ctx } = await requireWorkspace('/app/settings/profile')
  const tabs = [
    { key: 'profile', label: 'Profile', href: '/app/settings/profile', show: true },
    { key: 'security', label: 'Security', href: '/app/settings/security', show: true },
    { key: 'workspace', label: 'Workspace', href: '/app/settings/workspace', show: can(ctx, 'workspace.manage') },
    { key: 'members', label: 'Members', href: '/app/settings/members', show: true },
    { key: 'api-keys', label: 'API keys', href: '/app/settings/api-keys', show: can(ctx, 'apikey.manage') },
    { key: 'webhooks', label: 'Webhooks', href: '/app/settings/webhooks', show: can(ctx, 'webhook.manage') },
    { key: 'billing', label: 'Billing', href: '/app/settings/billing', show: can(ctx, 'billing.manage') },
    { key: 'subscription', label: 'Subscription', href: '/app/settings/subscription', show: can(ctx, 'billing.manage') },
    { key: 'connected', label: 'Connected accounts', href: '/app/settings/connected', show: true },
    { key: 'account', label: 'Account', href: '/app/settings/account', show: true },
  ].filter((t) => t.show)
  return <SettingsTabs tabs={tabs}>{children}</SettingsTabs>
}
