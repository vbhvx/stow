export interface HelpArticle { slug: string; title: string; body: string[]; keywords: string; docs?: string }

export const HELP: HelpArticle[] = [
  { slug: 'upload-stuck', title: 'An upload is stuck on "verifying"', keywords: 'upload verifying pending stuck waiting available',
    body: ['After the bytes arrive, Stow checks the size, the SHA-256 and the first bytes of the file against the content type you declared. That takes a moment, and the object becomes readable only when it passes.', 'If it stays on verifying for more than a minute, make sure the worker is running (npm run worker) or wait for the next scheduled run. A rejected upload says why: checksum mismatch, type mismatch or size mismatch.'], docs: '/docs/uploads' },
  { slug: 'link-expired', title: 'A signed link says it has expired or was revoked', keywords: 'link expired revoked 410 signed url download limit',
    body: ['A link works until its time runs out, its download limit is reached, someone revokes it, or the object it points at is deleted or expires. A link never outlives its object.', 'Make a new link from the object, Links tab. The old address cannot be revived.'], docs: '/docs/signed-urls' },
  { slug: 'who-can-read', title: 'Who can read an object?', keywords: 'policy access permission role private public read owner',
    body: ['Objects are private by default. Roles decide first: viewers read, members read, write and share, admins manage. Then explicit rules apply: a deny always wins, and anything not allowed is denied.', 'An object set to "only its owner and admins" hides it from other members, even though their role could read the bucket.'], docs: '/docs/access-policies' },
  { slug: 'lifecycle-dry-run', title: 'Test a lifecycle rule before it deletes anything', keywords: 'lifecycle rule dry run expire delete prefix tag age',
    body: ['New rules are saved turned off. Press Dry run to see how many objects and bytes the rule matches right now. Nothing changes until you turn the rule on.', 'Objects a rule expires move to the deleted state for 7 days, so you can restore them before they are removed for good.'], docs: '/docs/lifecycle-rules' },
  { slug: 'restore-deleted', title: 'Restore a deleted object', keywords: 'restore recover undelete soft delete 7 days',
    body: ['Deleted objects stay recoverable for 7 days. Open the bucket, find the object with the state filter set to deleted, and press Restore. After 7 days the bytes are removed and cannot be recovered.'] },
  { slug: 'api-key', title: 'Create an API key', keywords: 'api key bearer token verify email scope bucket',
    body: ['Keys are created under Settings, API keys, and need a verified email. Pick read, write or admin, and optionally limit the key to some buckets. The key is shown once, so copy it then.', 'Send it as Authorization: Bearer stw_live_… on every request. Revoke a key and it stops at once.'], docs: '/docs/api' },
  { slug: 'quota', title: 'What happens when I reach a quota?', keywords: 'quota limit storage egress api calls plan upgrade 402',
    body: ['At 80% and 100% you get a notification and, if you subscribed, a quota.threshold webhook. At 100% of storage or objects new uploads are refused; at 100% of egress downloads are refused until next month; at 100% of API calls keys are refused until next month.', 'Upgrade under Settings, Subscription. Billing is simulated: no money moves.'] },
  { slug: 'verify-email', title: 'I did not get the verification email', keywords: 'verify email resend link inbox dev',
    body: ['Use Resend in the banner at the top of the console. In this build mail is not sent over the internet: messages appear in the development inbox at /dev/mail.'] },
  { slug: 'two-factor', title: 'Turn on two-step sign-in', keywords: '2fa two factor totp authenticator recovery codes otp',
    body: ['Settings, Security. Add an authenticator app, or have a 6-digit code emailed to you at each sign-in. You get 10 recovery codes with the app; keep them somewhere safe.'] },
  { slug: 'delete-account', title: 'Deactivate or delete my account', keywords: 'deactivate delete account remove password reactivate',
    body: ['Deactivating signs you out everywhere and pauses your workspaces: API keys and signed links stop, data is kept, and logging in offers to reactivate. Deleting is permanent and removes workspaces where you are the only member.', 'Both ask for your password. Find them under Settings, Account.'] },
]

export function searchHelp(q: string): HelpArticle[] {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return HELP
  return HELP.filter((a) => terms.every((t) => `${a.title} ${a.keywords} ${a.body.join(' ')}`.toLowerCase().includes(t)))
}
