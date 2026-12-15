-- Isolated schema and tables for DisputeGuard on shared or dedicated Supabase Postgres.
-- Run once in the Supabase SQL Editor, then configure environment variables:
--   SUPABASE_URL, SUPABASE_API_KEY, DISPUTEGUARD_SERVER_DB_SECRET

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE SCHEMA IF NOT EXISTS disputeguard_internal;
REVOKE ALL ON SCHEMA disputeguard_internal FROM PUBLIC;
GRANT USAGE ON SCHEMA disputeguard_internal TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS disputeguard_internal.app_config (
  key text PRIMARY KEY,
  secret_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE disputeguard_internal.app_config FROM PUBLIC, anon, authenticated;
ALTER TABLE disputeguard_internal.app_config ENABLE ROW LEVEL SECURITY;

-- Populate server secret hash (lowercase hex SHA-256 of DISPUTEGUARD_SERVER_DB_SECRET):
-- INSERT INTO disputeguard_internal.app_config (key, secret_hash)
-- VALUES ('server_secret', '<SHA256_OF_YOUR_DISPUTEGUARD_SERVER_DB_SECRET>')
-- ON CONFLICT (key) DO UPDATE SET secret_hash = EXCLUDED.secret_hash, updated_at = now();

CREATE OR REPLACE FUNCTION disputeguard_internal.verify_server_secret()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  provided text;
  expected_hash text;
BEGIN
  provided := coalesce(current_setting('request.headers', true)::jsonb ->> 'x-disputeguard-server-secret', '');
  IF provided = '' THEN
    RETURN false;
  END IF;
  SELECT secret_hash INTO expected_hash
  FROM disputeguard_internal.app_config
  WHERE key = 'server_secret'
  LIMIT 1;
  IF expected_hash IS NULL THEN
    RETURN false;
  END IF;
  RETURN encode(extensions.digest(convert_to(provided, 'UTF8'), 'sha256'), 'hex') = expected_hash;
END;
$$;

REVOKE ALL ON FUNCTION disputeguard_internal.verify_server_secret() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION disputeguard_internal.verify_server_secret() TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.disputeguard_workspaces (
  id text PRIMARY KEY,
  version int NOT NULL DEFAULT 1,
  active_case_id text NOT NULL,
  policy jsonb NOT NULL,
  mask_pii boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.disputeguard_cases (
  workspace_id text NOT NULL REFERENCES public.disputeguard_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  case_ref text NOT NULL,
  network text NOT NULL,
  reason_code text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  decision text NOT NULL DEFAULT 'pending',
  disputed_amount_cents int NOT NULL,
  currency text NOT NULL DEFAULT 'USD',
  fee_cents int NOT NULL DEFAULT 1500,
  cog_recovery_cents int NOT NULL DEFAULT 0,
  opened_at_utc timestamptz NOT NULL,
  disputed_order_at_utc timestamptz NOT NULL,
  deadline_utc timestamptz NOT NULL,
  merchant_descriptor text NOT NULL,
  customer_name text NOT NULL,
  customer_email text NOT NULL,
  masked_pan text NOT NULL,
  ip_address text NOT NULL,
  device_fingerprint text NOT NULL,
  shipping_address text NOT NULL,
  carrier_tracking text,
  delivered_at_utc timestamptz,
  terms_accepted_at_utc timestamptz,
  cancellation_event_at_utc timestamptz,
  post_billing_activity_count int NOT NULL DEFAULT 0,
  three_ds_status text NOT NULL DEFAULT 'none',
  avs_match boolean NOT NULL DEFAULT false,
  cvv_match boolean NOT NULL DEFAULT false,
  prior_orders jsonb NOT NULL DEFAULT '[]'::jsonb,
  raw_logs text NOT NULL DEFAULT '',
  rebuttal_draft jsonb,
  finance_signoff jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.disputeguard_audit_log (
  workspace_id text NOT NULL REFERENCES public.disputeguard_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  timestamp timestamptz NOT NULL,
  actor text NOT NULL,
  action text NOT NULL,
  target_id text,
  detail text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.disputeguard_outbox (
  workspace_id text NOT NULL REFERENCES public.disputeguard_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  channel text NOT NULL,
  recipient text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  created_at timestamptz NOT NULL,
  dispatched_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.disputeguard_rate_limits (
  bucket_key text PRIMARY KEY,
  hits int NOT NULL DEFAULT 0,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Enable Row Level Security on every exposed table
ALTER TABLE public.disputeguard_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputeguard_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputeguard_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputeguard_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputeguard_rate_limits ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.disputeguard_workspaces,
  public.disputeguard_cases,
  public.disputeguard_audit_log,
  public.disputeguard_outbox,
  public.disputeguard_rate_limits
TO anon, authenticated, service_role;

CREATE POLICY disputeguard_workspaces_secret_policy
  ON public.disputeguard_workspaces FOR ALL
  TO anon, authenticated
  USING (disputeguard_internal.verify_server_secret())
  WITH CHECK (disputeguard_internal.verify_server_secret());

CREATE POLICY disputeguard_cases_secret_policy
  ON public.disputeguard_cases FOR ALL
  TO anon, authenticated
  USING (disputeguard_internal.verify_server_secret())
  WITH CHECK (disputeguard_internal.verify_server_secret());

CREATE POLICY disputeguard_audit_log_secret_policy
  ON public.disputeguard_audit_log FOR ALL
  TO anon, authenticated
  USING (disputeguard_internal.verify_server_secret())
  WITH CHECK (disputeguard_internal.verify_server_secret());

CREATE POLICY disputeguard_outbox_secret_policy
  ON public.disputeguard_outbox FOR ALL
  TO anon, authenticated
  USING (disputeguard_internal.verify_server_secret())
  WITH CHECK (disputeguard_internal.verify_server_secret());

CREATE POLICY disputeguard_rate_limits_secret_policy
  ON public.disputeguard_rate_limits FOR ALL
  TO anon, authenticated
  USING (disputeguard_internal.verify_server_secret())
  WITH CHECK (disputeguard_internal.verify_server_secret());
