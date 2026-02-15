/** Plain-words labels for audit actions. Anything unlisted falls back to a spaced-out version of the key. */
const LABELS: Record<string, string> = {
  'workspace.created': 'Workspace created', 'workspace.renamed': 'Workspace renamed', 'workspace.signing_key_rotated': 'Signing key rotated',
  'bucket.created': 'Bucket created', 'bucket.updated': 'Bucket settings changed', 'bucket.deleted': 'Bucket deleted',
  'object.created': 'Object uploaded', 'object.rejected': 'Upload rejected', 'object.updated': 'Object metadata changed', 'object.deleted': 'Object deleted', 'object.restored': 'Object restored',
  'object.expired': 'Object expired', 'object.purged': 'Object permanently removed', 'object.missing': 'Object missing from storage', 'object.policy_changed': 'Object policy changed',
  'policy.created': 'Access rule added', 'policy.deleted': 'Access rule removed', 'upload.aborted': 'Upload canceled',
  'link.created': 'Signed link created', 'link.revoked': 'Signed link revoked', 'link.accessed': 'Signed link opened',
  'lifecycle.rule_created': 'Lifecycle rule created', 'lifecycle.rule_updated': 'Lifecycle rule edited', 'lifecycle.rule_deleted': 'Lifecycle rule deleted',
  'lifecycle.rule_enabled': 'Lifecycle rule turned on', 'lifecycle.rule_disabled': 'Lifecycle rule turned off', 'lifecycle.run': 'Lifecycle rule ran',
  'apikey.created': 'API key created', 'apikey.revoked': 'API key revoked', 'webhook.created': 'Webhook added', 'webhook.updated': 'Webhook changed', 'webhook.deleted': 'Webhook removed',
  'member.invited': 'Member invited', 'member.joined': 'Member joined', 'member.role_changed': 'Role changed', 'member.removed': 'Member removed', 'member.left': 'Member left', 'member.invitation_revoked': 'Invitation withdrawn',
  'billing.card_added': 'Card added (simulated)', 'billing.card_removed': 'Card removed', 'billing.plan_upgraded': 'Plan upgraded (simulated)', 'billing.downgrade_scheduled': 'Downgrade scheduled',
  'billing.downgrade_cancelled': 'Downgrade canceled', 'billing.canceled': 'Plan cancels at period end', 'billing.resumed': 'Plan resumed', 'billing.plan_changed_at_period_end': 'Plan changed at period end',
  'support.thread_created': 'Support conversation opened', 'support.thread_closed': 'Support conversation closed', 'support.thread_reopened': 'Support conversation reopened',
  'account.created': 'Account created', 'account.email_verified': 'Email address confirmed', 'account.deactivated': 'Account deactivated', 'account.reactivated': 'Account reactivated',
  'auth.login': 'Signed in', 'auth.logout': 'Signed out', 'auth.login_failed': 'Failed sign-in attempt', 'auth.password_ok_mfa_pending': 'Password accepted, waiting for a code',
  'auth.password_changed': 'Password changed', 'auth.password_reset': 'Password reset', 'auth.password_reset_requested': 'Password reset requested',
  'mfa.totp_enabled': 'Authenticator app turned on', 'mfa.totp_disabled': 'Authenticator app turned off', 'mfa.recovery_codes_regenerated': 'Recovery codes replaced',
  'mfa.recovery_code_used': 'Recovery code used', 'mfa.email_otp_enabled': 'Email codes turned on', 'mfa.email_otp_disabled': 'Email codes turned off',
  'session.revoked': 'Device signed out', 'session.revoked_all_others': 'Other devices signed out', 'profile.updated': 'Profile updated', 'oauth.linked': 'Provider connected', 'oauth.unlinked': 'Provider disconnected',
}

export const auditLabel = (a: string) => LABELS[a] ?? a.replace(/[._]/g, ' ').replace(/^./, (c) => c.toUpperCase())

/** Option list for the audit filter. */
export const AUDIT_FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'Everything' }, { value: 'object.*', label: 'Objects' }, { value: 'link.*', label: 'Signed links' }, { value: 'bucket.*', label: 'Buckets' },
  { value: 'policy.*', label: 'Access rules' }, { value: 'lifecycle.*', label: 'Lifecycle' }, { value: 'apikey.*', label: 'API keys' }, { value: 'member.*', label: 'Members' }, { value: 'billing.*', label: 'Billing' },
]
