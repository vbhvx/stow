import { cookies } from 'next/headers'
import type { ReactNode } from 'react'
import type { User } from '@/modules/identity'
import type { Ctx } from '@/modules/workspaces/rbac'
import { can } from '@/modules/workspaces/rbac'
import type { WorkspaceRow } from '@/modules/workspaces'
import { unreadCount } from '@/modules/notifications'
import { loadLimits } from '@/modules/workspaces'
import { Wordmark } from '@/components/brand'
import { Notice } from '@/components/ui/surface'
import { THEME_COOKIE } from '@/lib/server/session'
import { NAV } from './nav'
import { SidebarNav, type NavGroupView } from './sidebar-nav'
import { WorkspaceSwitcher } from './workspace-switcher'
import { CommandPalette, type PaletteItem } from './command-palette'
import { NotificationBell } from './notification-bell'
import { UserMenu } from './user-menu'
import { MobileNav } from './mobile-nav'
import { SearchButton } from './search-button'
import { VerifyBanner } from './verify-banner'
import { Breadcrumbs } from './breadcrumbs'
import { UploadProvider } from './upload-tray'

/** Left rail scoped to the active workspace, with the switcher on top; the top bar carries search, notifications and the user menu. */
export async function AppShell({ ctx, user, workspaces, children }: { ctx: Ctx; user: User; workspaces: WorkspaceRow[]; children: ReactNode }) {
  const [unread, themeCookie] = await Promise.all([unreadCount(user.id, ctx.workspaceId), cookies().then((c) => c.get(THEME_COOKIE)?.value)])
  const theme = themeCookie === 'light' || themeCookie === 'dark' ? themeCookie : 'system'

  const groups: NavGroupView[] = NAV
    .map((g) => ({ label: g.label, items: g.items.filter((i) => !i.permission || can(ctx, i.permission)).map((i) => ({ key: i.key, label: i.label, href: i.href })) }))
    .filter((g) => g.items.length)

  const palette: PaletteItem[] = [
    ...groups.flatMap((g) => g.items.map((i) => ({ id: `nav-${i.key}`, label: i.label, href: i.href, group: g.label, hint: 'Go to' }))),
    ...workspaces.filter((w) => w.id !== ctx.workspaceId).map((w) => ({ id: `ws-${w.id}`, label: `Switch to ${w.name}`, href: '/app', group: 'Workspaces', hint: w.role })),
    { id: 'upload', label: 'Upload files', href: '/app/uploads', group: 'Actions' },
    { id: 'newlink', label: 'Create a signed link', href: '/app/links', group: 'Actions' },
    { id: 'keys', label: 'Create an API key', href: '/app/settings/api-keys', group: 'Actions' },
    { id: 'docs', label: 'Documentation', href: '/docs', group: 'Help' },
  ]

  const sidebar = (
    <div className="flex h-full flex-col gap-5">
      <WorkspaceSwitcher current={{ id: ctx.workspaceId, name: ctx.name }} workspaces={workspaces.map((w) => ({ id: w.id, name: w.name, plan: w.plan, role: w.role, status: w.status }))} />
      <SidebarNav groups={groups} />
    </div>
  )

  return (
    <UploadProvider maxBytes={loadLimits(ctx).maxObjectBytes}>
      <div className="min-h-dvh md:grid md:grid-cols-[17rem_1fr]">
        <aside className="sticky top-0 hidden h-dvh overflow-y-auto border-r border-line bg-bg p-4 md:block">
          <div className="mb-5 px-1"><Wordmark href="/app" /></div>
          {sidebar}
        </aside>
        <div className="min-w-0">
          {!user.emailVerified && <VerifyBanner email={user.email} showDevInbox={process.env.NODE_ENV !== 'production' && !process.env.RESEND_API_KEY} />}
          <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-line bg-[color-mix(in_srgb,var(--bg)_90%,transparent)] px-3 backdrop-blur sm:px-6">
            <MobileNav>
              <div className="mb-5 px-1"><Wordmark href="/app" /></div>
              {sidebar}
            </MobileNav>
            <Breadcrumbs workspaceName={ctx.name} />
            <SearchButton />
            <NotificationBell initial={unread} />
            <UserMenu name={user.displayName} email={user.email} theme={theme} />
          </header>
          <main id="main" className="mx-auto w-full max-w-6xl px-4 py-8 pb-24 sm:px-6">
            {ctx.status === 'suspended' && (
              <div className="mb-6"><Notice tone="warn" title="This workspace is suspended">Its owner deactivated their account, so API keys and signed links are paused. Data is kept.</Notice></div>
            )}
            {children}
          </main>
        </div>
        <CommandPalette items={palette} />
      </div>
    </UploadProvider>
  )
}

