-- 0001_schema: Stow metadata store. Bytes never live in Postgres; they live behind the storage-provider interface.
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ---------------------------------------------------------------- identity
CREATE TABLE users (
  id                    text PRIMARY KEY,
  email                 citext NOT NULL UNIQUE,
  email_verified_at     timestamptz,
  password_hash         text,
  display_name          text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 80),
  status                text NOT NULL DEFAULT 'active' CHECK (status IN ('active','deactivated','pending_delete','deleted')),
  totp_secret_enc       text,
  totp_enabled_at       timestamptz,
  email_otp_enabled     boolean NOT NULL DEFAULT false,
  locale                text NOT NULL DEFAULT 'en',
  timezone              text NOT NULL DEFAULT 'UTC',
  preferences           jsonb NOT NULL DEFAULT '{}'::jsonb,
  onboarding_step       text NOT NULL DEFAULT 'profile',
  onboarding_done_at    timestamptz,
  last_org_id           text,
  failed_login_count    int NOT NULL DEFAULT 0,
  locked_until          timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  deactivated_at        timestamptz,
  delete_after          timestamptz,
  deleted_at            timestamptz
);

CREATE TABLE oauth_accounts (
  id                    text PRIMARY KEY,
  user_id               text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider              text NOT NULL CHECK (provider IN ('google','github')),
  provider_account_id   text NOT NULL,
  email                 citext,
  created_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_account_id)
);
CREATE INDEX oauth_accounts_user_idx ON oauth_accounts(user_id);

CREATE TABLE sessions (
  id                    text PRIMARY KEY,
  user_id               text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash            text NOT NULL UNIQUE,
  mfa_pending           boolean NOT NULL DEFAULT false,
  ip                    text,
  user_agent            text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  last_seen_at          timestamptz NOT NULL DEFAULT now(),
  expires_at            timestamptz NOT NULL,
  reauth_at             timestamptz,
  revoked_at            timestamptz
);
CREATE INDEX sessions_user_active_idx ON sessions(user_id) WHERE revoked_at IS NULL;

CREATE TABLE email_tokens (
  id                    text PRIMARY KEY,
  user_id               text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose               text NOT NULL CHECK (purpose IN ('verify','reset','otp','reactivate')),
  token_hash            text NOT NULL,
  attempts              int NOT NULL DEFAULT 0,
  expires_at            timestamptz NOT NULL,
  consumed_at           timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX email_tokens_lookup_idx ON email_tokens(purpose, token_hash);
CREATE INDEX email_tokens_user_idx ON email_tokens(user_id, purpose);

CREATE TABLE recovery_codes (
  id                    text PRIMARY KEY,
  user_id               text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash             text NOT NULL,
  used_at               timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX recovery_codes_user_idx ON recovery_codes(user_id) WHERE used_at IS NULL;

-- ---------------------------------------------------------------- workspaces
CREATE TABLE workspaces (
  id                    text PRIMARY KEY,
  slug                  text NOT NULL UNIQUE,
  name                  text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  plan                  text NOT NULL DEFAULT 'free' CHECK (plan IN ('free','pro','team')),
  status                text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deleted')),
  limits_override       jsonb,
  created_by            text REFERENCES users(id) ON DELETE SET NULL,
  created_at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  id                    text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id               text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role                  text NOT NULL CHECK (role IN ('owner','admin','member','viewer')),
  created_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id)
);
CREATE INDEX memberships_user_idx ON memberships(user_id);

CREATE TABLE invitations (
  id                    text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  email                 citext NOT NULL,
  role                  text NOT NULL CHECK (role IN ('admin','member','viewer')),
  token_hash            text NOT NULL UNIQUE,
  invited_by            text REFERENCES users(id) ON DELETE SET NULL,
  expires_at            timestamptz NOT NULL,
  accepted_at           timestamptz,
  revoked_at            timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invitations_ws_idx ON invitations(workspace_id);

-- ---------------------------------------------------------------- buckets and objects
CREATE TABLE buckets (
  id                    text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  slug                  text NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$'),
  visibility            text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','public_read')),
  max_object_bytes      bigint CHECK (max_object_bytes IS NULL OR max_object_bytes > 0),
  allowed_mime          text[] NOT NULL DEFAULT '{}',
  default_ttl_seconds   int CHECK (default_ttl_seconds IS NULL OR default_ttl_seconds > 0),
  created_by            text REFERENCES users(id) ON DELETE SET NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  deleted_at            timestamptz
);
CREATE UNIQUE INDEX buckets_live_slug_idx ON buckets(workspace_id, slug) WHERE deleted_at IS NULL;

CREATE TABLE objects (
  id                    text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  bucket_id             text NOT NULL REFERENCES buckets(id) ON DELETE CASCADE,
  key                   text NOT NULL CHECK (char_length(key) BETWEEN 1 AND 1024),
  state                 text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','verifying','available','rejected','missing','soft_deleted','purged')),
  size_bytes            bigint NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
  content_type          text NOT NULL DEFAULT 'application/octet-stream',
  sha256                text,
  storage_key           text NOT NULL,
  owner_type            text NOT NULL CHECK (owner_type IN ('user','api_key')),
  owner_id              text NOT NULL,
  access_mode           text NOT NULL DEFAULT 'workspace' CHECK (access_mode IN ('workspace','owner')),
  metadata              jsonb NOT NULL DEFAULT '{}'::jsonb,
  tags                  text[] NOT NULL DEFAULT '{}',
  expires_at            timestamptz,
  expiry_reason         text,
  reject_reason         text,
  cold                  boolean NOT NULL DEFAULT false,
  last_accessed_at      timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  available_at          timestamptz,
  deleted_at            timestamptz,
  purge_after           timestamptz,
  version               int NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX objects_live_key_idx ON objects(bucket_id, key) WHERE state IN ('pending','verifying','available','missing');
CREATE INDEX objects_prefix_idx ON objects(bucket_id, key text_pattern_ops);
CREATE INDEX objects_ws_state_idx ON objects(workspace_id, state);
CREATE INDEX objects_stuck_idx ON objects(workspace_id) WHERE state IN ('pending','verifying');
CREATE INDEX objects_expiry_idx ON objects(expires_at) WHERE expires_at IS NOT NULL AND state = 'available';
CREATE INDEX objects_purge_idx ON objects(purge_after) WHERE state = 'soft_deleted';
CREATE INDEX objects_meta_idx ON objects USING gin (metadata jsonb_path_ops);
CREATE INDEX objects_key_trgm_idx ON objects USING gin (key gin_trgm_ops);

CREATE TABLE upload_sessions (
  id                    text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  bucket_id             text NOT NULL REFERENCES buckets(id) ON DELETE CASCADE,
  object_id             text NOT NULL REFERENCES objects(id) ON DELETE CASCADE,
  declared_size         bigint NOT NULL CHECK (declared_size >= 0),
  declared_sha256       text,
  declared_type         text NOT NULL,
  received_bytes        bigint NOT NULL DEFAULT 0,
  received_sha256       text,
  status                text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','uploaded','completed','aborted','expired')),
  principal_type        text NOT NULL,
  principal_id          text NOT NULL,
  expires_at            timestamptz NOT NULL,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX upload_sessions_object_idx ON upload_sessions(object_id);
CREATE INDEX upload_sessions_stale_idx ON upload_sessions(created_at) WHERE status IN ('pending','uploaded');

CREATE TABLE policies (
  id                    text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  scope                 text NOT NULL CHECK (scope IN ('bucket','prefix','object')),
  bucket_id             text NOT NULL REFERENCES buckets(id) ON DELETE CASCADE,
  object_id             text REFERENCES objects(id) ON DELETE CASCADE,
  prefix                text,
  effect                text NOT NULL CHECK (effect IN ('allow','deny')),
  principal_type        text NOT NULL CHECK (principal_type IN ('user','role','api_key','any')),
  principal_ref         text NOT NULL DEFAULT '*',
  actions               text[] NOT NULL CHECK (cardinality(actions) > 0),
  created_by            text,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX policies_bucket_idx ON policies(bucket_id);
CREATE INDEX policies_object_idx ON policies(object_id) WHERE object_id IS NOT NULL;

-- ---------------------------------------------------------------- signed links
CREATE TABLE signing_keys (
  kid                   text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  secret_enc            text NOT NULL,
  status                text NOT NULL DEFAULT 'active' CHECK (status IN ('active','retiring','retired')),
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX signing_keys_ws_idx ON signing_keys(workspace_id, status);

CREATE TABLE signed_links (
  id                    text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  object_id             text NOT NULL REFERENCES objects(id) ON DELETE CASCADE,
  kid                   text NOT NULL REFERENCES signing_keys(kid),
  label                 text,
  expires_at            timestamptz NOT NULL,
  max_downloads         int CHECK (max_downloads IS NULL OR max_downloads > 0),
  download_count        int NOT NULL DEFAULT 0,
  ip_allow              text[],
  disposition           text NOT NULL DEFAULT 'attachment' CHECK (disposition IN ('attachment','inline')),
  created_by_type       text NOT NULL,
  created_by            text NOT NULL,
  revoked_at            timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);
CREATE INDEX signed_links_object_idx ON signed_links(object_id);
CREATE INDEX signed_links_ws_idx ON signed_links(workspace_id, created_at DESC);

CREATE TABLE access_events (
  id                    text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  link_id               text,
  object_id             text,
  ip                    text,
  user_agent            text,
  result                text NOT NULL CHECK (result IN ('ok','expired','revoked','bad_sig','policy_denied','limit_reached','ip_denied','unavailable')),
  bytes                 bigint NOT NULL DEFAULT 0,
  at                    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX access_events_ws_idx ON access_events(workspace_id, at DESC);
CREATE INDEX access_events_object_idx ON access_events(object_id, at DESC);

-- ---------------------------------------------------------------- lifecycle
CREATE TABLE lifecycle_rules (
  id                    text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  bucket_id             text NOT NULL REFERENCES buckets(id) ON DELETE CASCADE,
  name                  text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  prefix                text NOT NULL DEFAULT '',
  tag                   text,
  min_age_seconds       int NOT NULL CHECK (min_age_seconds >= 60),
  since                 text NOT NULL DEFAULT 'created' CHECK (since IN ('created','last_access')),
  action                text NOT NULL DEFAULT 'expire' CHECK (action IN ('expire','mark_cold')),
  enabled               boolean NOT NULL DEFAULT false,
  last_run_at           timestamptz,
  created_by            text,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lifecycle_rules_ws_idx ON lifecycle_rules(workspace_id);

CREATE TABLE lifecycle_runs (
  id                    text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  rule_id               text NOT NULL REFERENCES lifecycle_rules(id) ON DELETE CASCADE,
  started_at            timestamptz NOT NULL DEFAULT now(),
  finished_at           timestamptz,
  matched               int NOT NULL DEFAULT 0,
  matched_bytes         bigint NOT NULL DEFAULT 0,
  acted                 int NOT NULL DEFAULT 0,
  status                text NOT NULL DEFAULT 'running' CHECK (status IN ('running','done','failed')),
  dry_run               boolean NOT NULL DEFAULT false,
  trigger               text NOT NULL DEFAULT 'schedule'
);
CREATE INDEX lifecycle_runs_rule_idx ON lifecycle_runs(rule_id, started_at DESC);

-- ---------------------------------------------------------------- usage and quotas
CREATE TABLE usage_daily (
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  day                   date NOT NULL,
  egress_bytes          bigint NOT NULL DEFAULT 0,
  api_calls             bigint NOT NULL DEFAULT 0,
  uploads               int NOT NULL DEFAULT 0,
  stored_bytes          bigint NOT NULL DEFAULT 0,
  object_count          int NOT NULL DEFAULT 0,
  snapped               boolean NOT NULL DEFAULT false,
  PRIMARY KEY (workspace_id, day)
);

CREATE TABLE quota_alerts (
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  metric                text NOT NULL,
  threshold             int NOT NULL,
  period                text NOT NULL,
  fired_at              timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, metric, threshold, period)
);

-- ---------------------------------------------------------------- api keys, webhooks
CREATE TABLE api_keys (
  id                    text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name                  text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  prefix                text NOT NULL UNIQUE,
  key_hash              text NOT NULL,
  permission            text NOT NULL CHECK (permission IN ('read','write','admin')),
  bucket_ids            text[],
  created_by            text REFERENCES users(id) ON DELETE SET NULL,
  last_used_at          timestamptz,
  expires_at            timestamptz,
  revoked_at            timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX api_keys_ws_idx ON api_keys(workspace_id);

CREATE TABLE webhook_endpoints (
  id                    text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  url                   text NOT NULL,
  secret_enc            text NOT NULL,
  events                text[] NOT NULL,
  enabled               boolean NOT NULL DEFAULT true,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX webhook_endpoints_ws_idx ON webhook_endpoints(workspace_id);

CREATE TABLE webhook_deliveries (
  id                    text PRIMARY KEY,
  endpoint_id           text NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  event_id              text NOT NULL,
  event                 text NOT NULL,
  payload               jsonb NOT NULL,
  status                text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','delivered','failed')),
  attempts              int NOT NULL DEFAULT 0,
  next_attempt_at       timestamptz NOT NULL DEFAULT now(),
  last_status           int,
  last_error            text,
  delivered_at          timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX webhook_deliveries_due_idx ON webhook_deliveries(next_attempt_at) WHERE status = 'pending';
CREATE INDEX webhook_deliveries_ep_idx ON webhook_deliveries(endpoint_id, created_at DESC);

-- ---------------------------------------------------------------- audit, notifications, queue, mail, inbox
CREATE TABLE audit_events (
  id                    text PRIMARY KEY,
  workspace_id          text REFERENCES workspaces(id) ON DELETE CASCADE,
  actor_type            text NOT NULL DEFAULT 'user',
  actor_id              text,
  action                text NOT NULL,
  resource_type         text,
  resource_id           text,
  ip                    text,
  request_id            text,
  detail                jsonb,
  at                    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_ws_idx ON audit_events(workspace_id, at DESC);
CREATE INDEX audit_actor_idx ON audit_events(actor_id, at DESC);

CREATE TABLE notifications (
  id                    text PRIMARY KEY,
  workspace_id          text REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id               text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind                  text NOT NULL,
  title                 text NOT NULL,
  body                  text,
  payload               jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at               timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications(user_id, created_at DESC);

CREATE TABLE outbox (
  sequence              bigserial,
  id                    text PRIMARY KEY,
  topic                 text NOT NULL,
  workspace_id          text,
  payload               jsonb NOT NULL,
  available_at          timestamptz NOT NULL DEFAULT now(),
  leased_until          timestamptz,
  attempts              int NOT NULL DEFAULT 0,
  last_error            text,
  processed_at          timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX outbox_pending_idx ON outbox(available_at) WHERE processed_at IS NULL;

CREATE TABLE dev_mail (
  id                    text PRIMARY KEY,
  to_email              text NOT NULL,
  subject               text NOT NULL,
  body_text             text NOT NULL,
  link                  text,
  created_at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE threads (
  id                    text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_by            text REFERENCES users(id) ON DELETE SET NULL,
  subject               text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 140),
  status                text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX threads_ws_idx ON threads(workspace_id, updated_at DESC);

CREATE TABLE messages (
  id                    text PRIMARY KEY,
  thread_id             text NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  author_type           text NOT NULL CHECK (author_type IN ('user','support')),
  author_id             text,
  body                  text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_thread_idx ON messages(thread_id, created_at);

-- ---------------------------------------------------------------- simulated billing
CREATE TABLE subscriptions (
  workspace_id          text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  plan                  text NOT NULL CHECK (plan IN ('free','pro','team')),
  status                text NOT NULL DEFAULT 'active' CHECK (status IN ('active','canceled')),
  cancel_at_period_end  boolean NOT NULL DEFAULT false,
  pending_plan          text CHECK (pending_plan IN ('free','pro','team')),
  period_start          timestamptz NOT NULL DEFAULT now(),
  period_end            timestamptz NOT NULL,
  simulated             boolean NOT NULL DEFAULT true
);

CREATE TABLE payment_methods (
  id                    text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  brand                 text NOT NULL,
  last4                 text NOT NULL CHECK (last4 ~ '^[0-9]{4}$'),
  exp_month             int NOT NULL CHECK (exp_month BETWEEN 1 AND 12),
  exp_year              int NOT NULL,
  is_default            boolean NOT NULL DEFAULT false,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_methods_ws_idx ON payment_methods(workspace_id);

CREATE TABLE invoices (
  id                    text PRIMARY KEY,
  workspace_id          text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  number                text NOT NULL,
  plan                  text NOT NULL,
  description           text NOT NULL,
  amount_cents          int NOT NULL CHECK (amount_cents >= 0),
  status                text NOT NULL DEFAULT 'paid' CHECK (status IN ('paid','void')),
  card_last4            text,
  period_start          timestamptz NOT NULL,
  period_end            timestamptz NOT NULL,
  issued_at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invoices_ws_idx ON invoices(workspace_id, issued_at DESC);
