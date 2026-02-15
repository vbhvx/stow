import type { Metadata } from 'next'
import { DescriptionList, PageHeader, SectionTitle, Surface } from '@/components/ui/surface'
import { requireWorkspace } from '@/lib/server/session'
import { can } from '@/modules/workspaces/rbac'
import { PLANS } from '@/modules/plans'
import { DeleteWorkspace, RenameForm, RotateKey } from './forms'

export const metadata: Metadata = { title: 'Workspace settings' }

export default async function WorkspaceSettingsPage() {
  const { ctx, user } = await requireWorkspace('/app/settings/workspace', 'workspace.manage')
  return (
    <>
      <PageHeader title="Workspace" description="Name, signing key and, for owners, deletion." />
      <div className="grid max-w-2xl gap-10">
        <section><SectionTitle title="Name" /><Surface className="p-5"><RenameForm name={ctx.name} /></Surface></section>
        <section><SectionTitle title="Details" /><Surface className="p-5"><DescriptionList items={[{ label: 'Workspace id', value: <code className="font-mono text-xs">{ctx.workspaceId}</code> }, { label: 'Plan', value: PLANS[ctx.plan].name }, { label: 'Your role', value: <span className="capitalize">{ctx.principal.kind === 'user' ? ctx.principal.role : 'key'}</span> }]} /></Surface></section>
        <section>
          <SectionTitle title="Signed-link signing key" description="Signatures on your links come from a per-workspace key. Rotate it after a suspected leak." />
          <Surface className="p-5"><RotateKey /></Surface>
        </section>
        {can(ctx, 'workspace.delete') && (
          <section><SectionTitle title="Delete workspace" description="Owners only. Permanent." /><Surface className="p-5"><DeleteWorkspace name={ctx.name} hasPassword={user.hasPassword} /></Surface></section>
        )}
      </div>
    </>
  )
}
