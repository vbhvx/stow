import { env } from '../env'
import { withGlobalTx } from '../db'
import { newId } from '../ids'

export interface OutgoingMail {
  to: string
  subject: string
  text: string
  /** Primary action link, surfaced in the dev inbox so flows are testable without a provider. */
  link?: string
}

export interface EmailSender {
  send(mail: OutgoingMail): Promise<void>
}

class ResendSender implements EmailSender {
  constructor(private apiKey: string, private from: string) {}
  async send(mail: OutgoingMail) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: this.from, to: [mail.to], subject: mail.subject, text: mail.text }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) throw new Error(`resend ${res.status}`)
  }
}

/** Development fallback: mail lands in the dev_mail table and is readable at /dev/mail. */
class DevMailSender implements EmailSender {
  async send(mail: OutgoingMail) {
    await withGlobalTx((tx) =>
      tx.query('INSERT INTO dev_mail (id, to_email, subject, body_text, link) VALUES ($1,$2,$3,$4,$5)', [
        newId('mail'), mail.to, mail.subject, mail.text, mail.link ?? null,
      ]),
    )
  }
}

export function emailSender(): EmailSender {
  const e = env()
  return e.RESEND_API_KEY ? new ResendSender(e.RESEND_API_KEY, e.EMAIL_FROM) : new DevMailSender()
}

export const emailProviderConfigured = () => Boolean(env().RESEND_API_KEY)

export interface DevMailRow { id: string; to: string; subject: string; body: string; link: string | null; createdAt: Date }

/** Latest captured messages for the development inbox at /dev/mail. Empty when a real provider is configured. */
export async function listDevMail(limit = 50): Promise<DevMailRow[]> {
  const rows = await withGlobalTx((tx) =>
    tx.rows('SELECT id, to_email, subject, body_text, link, created_at FROM dev_mail ORDER BY created_at DESC LIMIT $1', [Math.min(Math.max(limit, 1), 100)]), { readOnly: true })
  return rows.map((r) => ({ id: r.id, to: r.to_email, subject: r.subject, body: r.body_text, link: r.link, createdAt: r.created_at }))
}
