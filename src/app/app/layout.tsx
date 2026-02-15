import { AppShell } from '@/components/app/shell'
import { requireWorkspace } from '@/lib/server/session'

export const dynamic = 'force-dynamic'

/** One shell for the whole console: the upload tray lives here, so navigating never cancels a transfer. */
export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const { user, ctx, workspaces } = await requireWorkspace()
  return <AppShell ctx={ctx} user={user} workspaces={workspaces}>{children}</AppShell>
}
