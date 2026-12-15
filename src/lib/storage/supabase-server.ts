import { createSeedWorkspace } from "../data/seed";
import {
  AuditEvent,
  DisputeCase,
  DisputeGuardWorkspace,
  DisputeGuardWorkspaceSchema,
  OutboxMessage,
  PolicyConfig,
} from "./types";

export interface SupabaseServerConfig {
  url: string;
  apiKey: string;
  serverSecret: string;
}

export function getSupabaseConfig(): SupabaseServerConfig | null {
  const url = process.env.SUPABASE_URL?.trim();
  const apiKey = process.env.SUPABASE_API_KEY?.trim();
  const serverSecret = process.env.DISPUTEGUARD_SERVER_DB_SECRET?.trim();
  if (!url || !apiKey || !serverSecret) return null;
  return { url: url.replace(/\/$/, ""), apiKey, serverSecret };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function sanitizeWorkspaceId(raw?: string | null): string {
  const clean = (raw ?? "default")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 32);
  return clean || "default";
}

export async function sbFetch<T = unknown>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new Error("Supabase server configuration is not available.");
  }

  const headers = new Headers(init.headers);
  headers.set("apikey", cfg.apiKey);
  headers.set("Authorization", `Bearer ${cfg.apiKey}`);
  headers.set("x-disputeguard-server-secret", cfg.serverSecret);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Supabase REST ${res.status}: ${errText.slice(0, 200)}`);
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

interface WorkspaceRow {
  id: string;
  version: number;
  active_case_id: string;
  policy: PolicyConfig;
  mask_pii: boolean;
}

interface CaseRow {
  workspace_id: string;
  id: string;
  case_ref: string;
  network: DisputeCase["network"];
  reason_code: DisputeCase["reasonCode"];
  status: DisputeCase["status"];
  decision: DisputeCase["decision"];
  disputed_amount_cents: number;
  currency: string;
  fee_cents: number;
  cog_recovery_cents: number;
  opened_at_utc: string;
  disputed_order_at_utc: string;
  deadline_utc: string;
  merchant_descriptor: string;
  customer_name: string;
  customer_email: string;
  masked_pan: string;
  ip_address: string;
  device_fingerprint: string;
  shipping_address: string;
  carrier_tracking: string | null;
  delivered_at_utc: string | null;
  terms_accepted_at_utc: string | null;
  cancellation_event_at_utc: string | null;
  post_billing_activity_count: number;
  three_ds_status: DisputeCase["threeDsStatus"];
  avs_match: boolean;
  cvv_match: boolean;
  prior_orders: DisputeCase["priorOrders"];
  raw_logs: string;
  rebuttal_draft: DisputeCase["rebuttalDraft"];
  finance_signoff: DisputeCase["financeSignoff"];
}

interface AuditLogRow {
  workspace_id: string;
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  target_id: string | null;
  detail: string;
  sort_order: number;
}

interface OutboxRow {
  workspace_id: string;
  id: string;
  channel: OutboxMessage["channel"];
  recipient: string;
  subject: string;
  body: string;
  status: OutboxMessage["status"];
  created_at: string;
  dispatched_at: string | null;
}

export async function loadWorkspaceFromSupabase(
  workspaceId: string
): Promise<DisputeGuardWorkspace> {
  const id = sanitizeWorkspaceId(workspaceId);
  const wsRows = await sbFetch<WorkspaceRow[]>(
    `disputeguard_workspaces?id=eq.${encodeURIComponent(id)}&select=id,version,active_case_id,policy,mask_pii`
  );

  if (wsRows.length === 0) {
    const seed = createSeedWorkspace();
    await saveWorkspaceToSupabase(id, seed);
    return seed;
  }

  const ws = wsRows[0];
  const [caseRows, auditRows, outboxRows] = await Promise.all([
    sbFetch<CaseRow[]>(
      `disputeguard_cases?workspace_id=eq.${encodeURIComponent(id)}&select=*`
    ),
    sbFetch<AuditLogRow[]>(
      `disputeguard_audit_log?workspace_id=eq.${encodeURIComponent(id)}&order=sort_order.asc&select=*`
    ),
    sbFetch<OutboxRow[]>(
      `disputeguard_outbox?workspace_id=eq.${encodeURIComponent(id)}&order=created_at.desc&select=*`
    ),
  ]);

  if (caseRows.length === 0) {
    const seed = createSeedWorkspace();
    await saveWorkspaceToSupabase(id, seed);
    return seed;
  }

  const cases: DisputeCase[] = caseRows.map((row) => ({
    id: row.id,
    caseRef: row.case_ref,
    network: row.network,
    reasonCode: row.reason_code,
    status: row.status,
    decision: row.decision,
    disputedAmountCents: row.disputed_amount_cents,
    currency: row.currency,
    feeCents: row.fee_cents,
    cogRecoveryCents: row.cog_recovery_cents,
    openedAtUtc: row.opened_at_utc,
    disputedOrderAtUtc: row.disputed_order_at_utc,
    deadlineUtc: row.deadline_utc,
    merchantDescriptor: row.merchant_descriptor,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    maskedPan: row.masked_pan,
    ipAddress: row.ip_address,
    deviceFingerprint: row.device_fingerprint,
    shippingAddress: row.shipping_address,
    carrierTracking: row.carrier_tracking,
    deliveredAtUtc: row.delivered_at_utc,
    termsAcceptedAtUtc: row.terms_accepted_at_utc,
    cancellationEventAtUtc: row.cancellation_event_at_utc,
    postBillingActivityCount: row.post_billing_activity_count,
    threeDsStatus: row.three_ds_status,
    avsMatch: row.avs_match,
    cvvMatch: row.cvv_match,
    priorOrders: row.prior_orders ?? [],
    rawLogs: row.raw_logs ?? "",
    rebuttalDraft: row.rebuttal_draft ?? null,
    financeSignoff: row.finance_signoff ?? null,
  }));

  const auditLog: AuditEvent[] = auditRows.map((row) => ({
    id: row.id,
    timestamp: row.timestamp,
    actor: row.actor,
    action: row.action,
    targetId: row.target_id,
    detail: row.detail,
  }));

  const outbox: OutboxMessage[] = outboxRows.map((row) => ({
    id: row.id,
    channel: row.channel,
    recipient: row.recipient,
    subject: row.subject,
    body: row.body,
    status: row.status,
    createdAt: row.created_at,
    dispatchedAt: row.dispatched_at,
  }));

  return DisputeGuardWorkspaceSchema.parse({
    version: ws.version,
    activeCaseId: ws.active_case_id,
    policy: ws.policy,
    maskPii: ws.mask_pii,
    cases,
    auditLog,
    outbox,
  });
}

export async function saveWorkspaceToSupabase(
  workspaceId: string,
  rawWorkspace: DisputeGuardWorkspace
): Promise<DisputeGuardWorkspace> {
  const id = sanitizeWorkspaceId(workspaceId);
  const workspace = DisputeGuardWorkspaceSchema.parse(rawWorkspace);

  await sbFetch("disputeguard_workspaces", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({
      id,
      version: workspace.version,
      active_case_id: workspace.activeCaseId,
      policy: workspace.policy,
      mask_pii: workspace.maskPii,
      updated_at: new Date().toISOString(),
    }),
  });

  await Promise.all([
    sbFetch(`disputeguard_cases?workspace_id=eq.${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
    sbFetch(`disputeguard_audit_log?workspace_id=eq.${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
    sbFetch(`disputeguard_outbox?workspace_id=eq.${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  ]);

  if (workspace.cases.length > 0) {
    await sbFetch("disputeguard_cases", {
      method: "POST",
      body: JSON.stringify(
        workspace.cases.map((c) => ({
          workspace_id: id,
          id: c.id,
          case_ref: c.caseRef,
          network: c.network,
          reason_code: c.reasonCode,
          status: c.status,
          decision: c.decision,
          disputed_amount_cents: c.disputedAmountCents,
          currency: c.currency,
          fee_cents: c.feeCents,
          cog_recovery_cents: c.cogRecoveryCents,
          opened_at_utc: c.openedAtUtc,
          disputed_order_at_utc: c.disputedOrderAtUtc,
          deadline_utc: c.deadlineUtc,
          merchant_descriptor: c.merchantDescriptor,
          customer_name: c.customerName,
          customer_email: c.customerEmail,
          masked_pan: c.maskedPan,
          ip_address: c.ipAddress,
          device_fingerprint: c.deviceFingerprint,
          shipping_address: c.shippingAddress,
          carrier_tracking: c.carrierTracking,
          delivered_at_utc: c.deliveredAtUtc,
          terms_accepted_at_utc: c.termsAcceptedAtUtc,
          cancellation_event_at_utc: c.cancellationEventAtUtc,
          post_billing_activity_count: c.postBillingActivityCount,
          three_ds_status: c.threeDsStatus,
          avs_match: c.avsMatch,
          cvv_match: c.cvvMatch,
          prior_orders: c.priorOrders,
          raw_logs: c.rawLogs,
          rebuttal_draft: c.rebuttalDraft,
          finance_signoff: c.financeSignoff,
          updated_at: new Date().toISOString(),
        }))
      ),
    });
  }

  if (workspace.auditLog.length > 0) {
    await sbFetch("disputeguard_audit_log", {
      method: "POST",
      body: JSON.stringify(
        workspace.auditLog.map((a, idx) => ({
          workspace_id: id,
          id: a.id,
          timestamp: a.timestamp,
          actor: a.actor,
          action: a.action,
          target_id: a.targetId,
          detail: a.detail,
          sort_order: idx,
        }))
      ),
    });
  }

  if (workspace.outbox.length > 0) {
    await sbFetch("disputeguard_outbox", {
      method: "POST",
      body: JSON.stringify(
        workspace.outbox.map((m) => ({
          workspace_id: id,
          id: m.id,
          channel: m.channel,
          recipient: m.recipient,
          subject: m.subject,
          body: m.body,
          status: m.status,
          created_at: m.createdAt,
          dispatched_at: m.dispatchedAt,
        }))
      ),
    });
  }

  return workspace;
}

export async function updateActiveCaseInSupabase(
  workspaceId: string,
  activeCaseId: string
): Promise<void> {
  const id = sanitizeWorkspaceId(workspaceId);
  await sbFetch(`disputeguard_workspaces?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({
      active_case_id: activeCaseId,
      updated_at: new Date().toISOString(),
    }),
  });
}
