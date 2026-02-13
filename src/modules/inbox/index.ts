import { newId } from '@/lib/ids'
import { tx as withDb } from '@/lib/db'
import { DomainError } from '@/lib/errors'
import { append } from '../audit'
import { need } from '../workspaces/guard'
import type { Ctx } from '../workspaces/rbac'

export interface ThreadRow { id: string; subject: string; status: 'open' | 'closed'; createdAt: Date; updatedAt: Date; messageCount: number; lastBody: string | null }
export interface MessageRow { id: string; authorType: 'user' | 'support'; authorName: string; body: string; createdAt: Date }

const userId = (ctx: Ctx) => (ctx.principal.kind === 'user' ? ctx.principal.userId : null)

export async function listThreads(ctx: Ctx): Promise<ThreadRow[]> {
  need(ctx, 'support.use')
  const rows = await withDb((tx) => tx.rows<any>(
    `SELECT t.*, (SELECT count(*)::int FROM messages m WHERE m.thread_id = t.id) AS n, (SELECT body FROM messages m WHERE m.thread_id = t.id ORDER BY created_at DESC LIMIT 1) AS last_body
       FROM threads t WHERE t.workspace_id = $1 ORDER BY t.status, t.updated_at DESC`, [ctx.workspaceId]), { readOnly: true })
  return rows.map((r) => ({ id: r.id, subject: r.subject, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at, messageCount: r.n, lastBody: r.last_body }))
}

export async function getThread(ctx: Ctx, id: string) {
  need(ctx, 'support.use')
  return withDb(async (tx) => {
    const t = await tx.one<any>(`SELECT * FROM threads WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId])
    if (!t) throw new DomainError('NOT_FOUND', 'Conversation not found.')
    const msgs = await tx.rows<any>(`SELECT m.*, u.display_name FROM messages m LEFT JOIN users u ON u.id = m.author_id AND m.author_type = 'user' WHERE m.thread_id = $1 ORDER BY m.created_at, m.id`, [id])
    return {
      thread: { id: t.id, subject: t.subject, status: t.status as 'open' | 'closed', createdAt: t.created_at },
      messages: msgs.map((m): MessageRow => ({ id: m.id, authorType: m.author_type, authorName: m.author_type === 'support' ? 'Stow support' : m.display_name ?? 'Someone', body: m.body, createdAt: m.created_at })),
    }
  }, { readOnly: true })
}

const checkBody = (b: string, field = 'body') => {
  const body = b.trim()
  if (!body || body.length > 4000) throw new DomainError('VALIDATION', 'Write a message of up to 4000 characters.', { field })
  return body
}

/** Opens a conversation. A canned, clearly labelled acknowledgement is added: there is no live support desk behind this build. */
export async function createThread(ctx: Ctx, input: { subject: string; body: string }) {
  need(ctx, 'support.use')
  const subject = input.subject.trim()
  if (!subject || subject.length > 140) throw new DomainError('VALIDATION', 'Add a subject of up to 140 characters.', { field: 'subject' })
  const body = checkBody(input.body)
  const id = newId('thr')
  await withDb(async (tx) => {
    await tx.query(`INSERT INTO threads (id, workspace_id, created_by, subject) VALUES ($1,$2,$3,$4)`, [id, ctx.workspaceId, userId(ctx), subject])
    await tx.query(`INSERT INTO messages (id, thread_id, author_type, author_id, body) VALUES ($1,$2,'user',$3,$4)`, [newId('msg'), id, userId(ctx), body])
    await tx.query(`INSERT INTO messages (id, thread_id, author_type, body, created_at) VALUES ($1,$2,'support',$3, now() + interval '1 millisecond')`,
      [newId('msg'), id, 'Thanks for writing in. This is an automatic reply: Stow support is simulated in this build, so no person will answer. Your message is saved here.'])
    await append(tx, { workspaceId: ctx.workspaceId, actorUserId: userId(ctx), action: 'support.thread_created', targetType: 'thread', targetId: id })
  })
  return id
}

export async function reply(ctx: Ctx, threadId: string, bodyRaw: string) {
  need(ctx, 'support.use')
  const body = checkBody(bodyRaw)
  await withDb(async (tx) => {
    const t = await tx.one<{ status: string }>(`SELECT status FROM threads WHERE id = $1 AND workspace_id = $2 FOR UPDATE`, [threadId, ctx.workspaceId])
    if (!t) throw new DomainError('NOT_FOUND', 'Conversation not found.')
    if (t.status === 'closed') throw new DomainError('INVALID_TRANSITION', 'This conversation is closed. Reopen it to reply.')
    await tx.query(`INSERT INTO messages (id, thread_id, author_type, author_id, body) VALUES ($1,$2,'user',$3,$4)`, [newId('msg'), threadId, userId(ctx), body])
    await tx.query(`UPDATE threads SET updated_at = now() WHERE id = $1`, [threadId])
  })
}

export async function setThreadStatus(ctx: Ctx, threadId: string, status: 'open' | 'closed') {
  need(ctx, 'support.use')
  await withDb(async (tx) => {
    const r = await tx.query(`UPDATE threads SET status = $3, updated_at = now() WHERE id = $1 AND workspace_id = $2 AND status <> $3`, [threadId, ctx.workspaceId, status])
    if (!r.rowCount) {
      const t = await tx.one(`SELECT 1 FROM threads WHERE id = $1 AND workspace_id = $2`, [threadId, ctx.workspaceId])
      if (!t) throw new DomainError('NOT_FOUND', 'Conversation not found.')
    }
    await append(tx, { workspaceId: ctx.workspaceId, actorUserId: userId(ctx), action: status === 'closed' ? 'support.thread_closed' : 'support.thread_reopened', targetType: 'thread', targetId: threadId })
  })
}
