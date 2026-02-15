import type { Metadata } from 'next'
import { RoleBadge, StatusBadge } from '@/components/ui/badge'
import { PageHeader, SectionTitle } from '@/components/ui/surface'
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table'
import { requireWorkspace } from '@/lib/server/session'
import { formatDate, timeAgo } from '@/lib/utils'
import { listInvitations, listMembers, loadLimits } from '@/modules/workspaces'
import { can } from '@/modules/workspaces/rbac'
import { InviteForm, RemoveMember, RoleSelect, WithdrawInvitation } from './forms'

export const metadata: Metadata = { title: 'Members' }

export default async function MembersPage() {
  const { ctx, user } = await requireWorkspace('/app/settings/members')
  const manage = can(ctx, 'members.manage')
  const isOwner = ctx.principal.kind === 'user' && ctx.principal.role === 'owner'
  const [members, invitations] = await Promise.all([listMembers(ctx), manage ? listInvitations(ctx) : Promise.resolve([])])
  const pending = invitations.filter((i) => i.status === 'pending')
  return (
    <>
      <PageHeader title="Members" description={`Owners run billing and can delete the workspace. Admins manage buckets, rules, keys and members. Members upload and share. Viewers only read. Your plan allows ${loadLimits(ctx).members} people, counting pending invitations.`} />
      <Table aria-label="Members">
        <THead><tr><Th>Person</Th><Th>Role</Th><Th>Joined</Th><Th><span className="sr-only">Actions</span></Th></tr></THead>
        <TBody>{members.map((m) => {
          const self = m.userId === user.id
          return (
            <Tr key={m.userId}>
              <Td label="Person"><span className="font-medium text-ink">{m.name}{self && <span className="ml-2 text-[13px] font-normal text-muted">you</span>}</span><span className="block break-all text-[13px] text-muted">{m.email}{!m.verified && ' (not verified)'}</span></Td>
              <Td label="Role">{manage && !self && (isOwner || m.role !== 'owner') ? <RoleSelect userId={m.userId} role={m.role} isOwnerActor={isOwner} /> : <RoleBadge role={m.role} />}</Td>
              <Td label="Joined" className="tnum text-ink-2">{formatDate(m.joinedAt)}</Td>
              <Td className="sm:text-right">{(self || (manage && (isOwner || m.role !== 'owner'))) && <RemoveMember userId={m.userId} name={m.name} self={self} />}</Td>
            </Tr>
          )
        })}</TBody>
      </Table>
      {manage && (
        <>
          <section className="mt-10"><SectionTitle title="Invite someone" description="They get a link that works once for 7 days. They must sign in with the address you enter." /><InviteForm /></section>
          {invitations.length > 0 && (
            <section className="mt-10">
              <SectionTitle title="Invitations" />
              <Table aria-label="Invitations">
                <THead><tr><Th>Email</Th><Th>Role</Th><Th>Status</Th><Th>Sent</Th><Th><span className="sr-only">Actions</span></Th></tr></THead>
                <TBody>{invitations.slice(0, 20).map((i) => (
                  <Tr key={i.id}><Td label="Email" className="break-all">{i.email}</Td><Td label="Role"><RoleBadge role={i.role} /></Td><Td label="Status"><StatusBadge status={i.status} /></Td><Td label="Sent" className="tnum text-ink-2">{timeAgo(i.createdAt)}</Td><Td className="sm:text-right">{i.status === 'pending' && <WithdrawInvitation id={i.id} />}</Td></Tr>
                ))}</TBody>
              </Table>
              {pending.length === 0 && <p className="mt-2 text-sm text-ink-2">No invitation is waiting.</p>}
            </section>
          )}
        </>
      )}
    </>
  )
}
