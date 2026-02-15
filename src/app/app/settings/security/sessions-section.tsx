import { Badge } from '@/components/ui/badge'
import { EmptyState, SectionTitle } from '@/components/ui/surface'
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table'
import { requireAuth } from '@/lib/server/session'
import { formatDateTime, timeAgo } from '@/lib/utils'
import { listSessions } from '@/modules/identity'
import { describeDevice } from '@/app/_lib/ua'
import { RevokeButton, RevokeOthersButton } from './sessions-controls'

export async function SessionsSection() {
  const { user, session } = await requireAuth({ next: '/app/settings/security' })
  const sessions = await listSessions(user.id, session.id)
  const others = sessions.filter((s) => !s.current).length
  return (
    <>
      <SectionTitle title="Active sessions" description="Every browser or device currently signed in to your account. Revoke any you do not recognise." actions={others > 0 ? <RevokeOthersButton /> : undefined} />
      {sessions.length === 0 ? <EmptyState title="No active sessions" description="Log in again to see this device here." /> : (
        <Table>
          <THead><tr><Th>Device</Th><Th>IP address</Th><Th>Last seen</Th><Th><span className="sr-only">Actions</span></Th></tr></THead>
          <TBody>
            {sessions.map((s) => {
              const d = describeDevice(s.userAgent)
              const name = `${d.browser} on ${d.os}`
              return (
                <Tr key={s.id}>
                  <Td label="Device"><span className="font-medium text-ink">{name}</span>{s.current && <Badge tone="accent" className="ml-2">This device</Badge>}<span className="block text-[13px] text-muted">Signed in {formatDateTime(s.createdAt)}</span></Td>
                  <Td label="IP address" className="tnum">{s.ip ?? 'Unknown'}</Td>
                  <Td label="Last seen" className="tnum">{timeAgo(s.lastSeenAt)}</Td>
                  <Td className="sm:text-right">{s.current ? null : <RevokeButton id={s.id} device={name} />}</Td>
                </Tr>
              )
            })}
          </TBody>
        </Table>
      )}
    </>
  )
}
