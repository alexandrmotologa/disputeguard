import { z } from "zod";

export const CardNetworkSchema = z.enum(["Visa", "Mastercard"]);
export type CardNetwork = z.infer<typeof CardNetworkSchema>;

export const ReasonCodeSchema = z.enum([
  "10.4",
  "13.1",
  "13.2",
  "4837",
  "4855",
  "4853",
]);
export type ReasonCode = z.infer<typeof ReasonCodeSchema>;

export const FeeModeSchema = z.enum([
  "non_refundable_challenge_fee",
  "refunded_on_win",
]);
export type FeeMode = z.infer<typeof FeeModeSchema>;

export const DisputeStatusSchema = z.enum([
  "open",
  "contested",
  "conceded",
  "expired",
]);
export type DisputeStatus = z.infer<typeof DisputeStatusSchema>;

export const AnalystDecisionSchema = z.enum(["pending", "contest", "concede"]);
export type AnalystDecision = z.infer<typeof AnalystDecisionSchema>;

export const ThreeDsStatusSchema = z.enum([
  "authenticated",
  "attempted",
  "none",
]);
export type ThreeDsStatus = z.infer<typeof ThreeDsStatusSchema>;

export const PriorOrderSchema = z.object({
  id: z.string().min(1).max(64),
  orderRef: z.string().min(1).max(64),
  settledAtUtc: z.string().min(10).max(40),
  amountCents: z.number().int().nonnegative(),
  status: z.enum(["settled", "disputed", "refunded"]),
  ipAddress: z.string().max(64).default(""),
  deviceFingerprint: z.string().max(128).default(""),
  customerEmail: z.string().max(160).default(""),
  shippingAddress: z.string().max(240).default(""),
});
export type PriorOrder = z.infer<typeof PriorOrderSchema>;

export const RebuttalDraftSchema = z.object({
  mode: z.enum(["ai", "deterministic"]),
  provider: z.string().min(1).max(64),
  generatedAtUtc: z.string().min(10).max(40),
  headline: z.string().min(1).max(200),
  narrative: z.string().min(1).max(12000),
  evidenceBulletPoints: z.array(z.string().max(600)).max(20),
  citedTokens: z.array(z.string().max(160)).max(100),
  verifiedTokens: z.array(z.string().max(160)).max(100),
  unverifiedClaimsStripped: z.array(z.string().max(160)).max(100),
  confidenceLevel: z.enum(["high", "medium", "low"]),
});
export type RebuttalDraft = z.infer<typeof RebuttalDraftSchema>;

export const FinanceSignoffSchema = z.object({
  decision: z.enum(["contest", "concede"]),
  signedBy: z.string().min(1).max(100),
  signedAtUtc: z.string().min(10).max(40),
  note: z.string().max(500).default(""),
  dossierSha256: z.string().min(16).max(128),
});
export type FinanceSignoff = z.infer<typeof FinanceSignoffSchema>;

export const DisputeCaseSchema = z.object({
  id: z.string().min(1).max(64),
  caseRef: z.string().min(1).max(64),
  network: CardNetworkSchema,
  reasonCode: ReasonCodeSchema,
  status: DisputeStatusSchema.default("open"),
  decision: AnalystDecisionSchema.default("pending"),
  disputedAmountCents: z.number().int().nonnegative(),
  currency: z.string().min(3).max(3).default("USD"),
  feeCents: z.number().int().nonnegative().default(1500),
  cogRecoveryCents: z.number().int().nonnegative().default(0),
  openedAtUtc: z.string().min(10).max(40),
  disputedOrderAtUtc: z.string().min(10).max(40),
  deadlineUtc: z.string().min(10).max(40),
  merchantDescriptor: z.string().min(1).max(120),
  customerName: z.string().min(1).max(120),
  customerEmail: z.string().max(160),
  maskedPan: z.string().min(4).max(32),
  ipAddress: z.string().max(64).default(""),
  deviceFingerprint: z.string().max(128).default(""),
  shippingAddress: z.string().max(240).default(""),
  carrierTracking: z.string().max(96).nullable().default(null),
  deliveredAtUtc: z.string().max(40).nullable().default(null),
  termsAcceptedAtUtc: z.string().max(40).nullable().default(null),
  cancellationEventAtUtc: z.string().max(40).nullable().default(null),
  postBillingActivityCount: z.number().int().nonnegative().default(0),
  threeDsStatus: ThreeDsStatusSchema.default("none"),
  avsMatch: z.boolean().default(false),
  cvvMatch: z.boolean().default(false),
  priorOrders: z.array(PriorOrderSchema).max(50).default([]),
  rawLogs: z.string().max(25000).default(""),
  rebuttalDraft: RebuttalDraftSchema.nullable().default(null),
  financeSignoff: FinanceSignoffSchema.nullable().default(null),
});
export type DisputeCase = z.infer<typeof DisputeCaseSchema>;

export const PolicyConfigSchema = z.object({
  feeMode: FeeModeSchema.default("non_refundable_challenge_fee"),
  defaultFeeCents: z.number().int().min(0).max(25000).default(1500),
  overrideCaseFeesWithDefault: z.boolean().default(false),
  requireDeviceOrIpForCe3: z.boolean().default(true),
  autoFlagNegativeEv: z.boolean().default(true),
  ce3MinPriorOrders: z.number().int().min(1).max(10).default(2),
  ce3MinDays: z.number().int().min(1).max(365).default(120),
  ce3MaxDays: z.number().int().min(120).max(730).default(365),
  slaCriticalHours: z.number().int().min(1).max(72).default(24),
  slaUrgentHours: z.number().int().min(24).max(336).default(72),
  webhookUrl: z.string().max(500).default(""),
});
export type PolicyConfig = z.infer<typeof PolicyConfigSchema>;

export const AuditEventSchema = z.object({
  id: z.string().min(1).max(64),
  timestamp: z.string().min(10).max(40),
  actor: z.string().min(1).max(100),
  action: z.string().min(1).max(80),
  targetId: z.string().max(64).nullable().default(null),
  detail: z.string().max(600),
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;

export const OutboxMessageSchema = z.object({
  id: z.string().min(1).max(64),
  channel: z.enum(["slack", "processor_api", "webhook"]),
  recipient: z.string().min(1).max(160),
  subject: z.string().min(1).max(200),
  body: z.string().min(1).max(4000),
  status: z.enum(["queued", "dispatched", "failed"]).default("queued"),
  createdAt: z.string().min(10).max(40),
  dispatchedAt: z.string().max(40).nullable().default(null),
});
export type OutboxMessage = z.infer<typeof OutboxMessageSchema>;

export const DisputeGuardWorkspaceSchema = z.object({
  version: z.number().int().positive().default(1),
  activeCaseId: z.string().min(1).max(64),
  policy: PolicyConfigSchema,
  maskPii: z.boolean().default(true),
  cases: z.array(DisputeCaseSchema).min(1).max(200),
  auditLog: z.array(AuditEventSchema).max(500),
  outbox: z.array(OutboxMessageSchema).max(200),
});
export type DisputeGuardWorkspace = z.infer<typeof DisputeGuardWorkspaceSchema>;
