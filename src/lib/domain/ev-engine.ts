import { DisputeCase, FeeMode, PolicyConfig } from "../storage/types";

export type SlaBucket = "EXPIRED" | "CRITICAL" | "URGENT" | "STANDARD";

export type TriageRecommendation =
  | "WINDOW_CLOSED"
  | "RECOMMEND_CONCEDE"
  | "RECOMMEND_CONTEST"
  | "NEEDS_EVIDENCE";

export interface EvCalculationInput {
  disputedAmountCents: number;
  feeCents: number;
  cogRecoveryCents: number;
  winProbability: number;
  feeMode: FeeMode;
}

export interface EvCalculationResult {
  disputedAmountCents: number;
  feeCents: number;
  cogRecoveryCents: number;
  winProbability: number;
  expectedRecoveryCents: number;
  expectedFeeCostCents: number;
  expectedCogLossCents: number;
  netEvCents: number;
  breakEvenWinProbability: number;
  concedeSavingsCents: number;
  isPositiveEv: boolean;
}

export interface SlaStatus {
  bucket: SlaBucket;
  remainingMs: number;
  remainingHours: number;
  label: string;
}

export function clampProbability(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function calculateRepresentmentEv(
  input: EvCalculationInput
): EvCalculationResult {
  const A = Math.max(0, Math.round(input.disputedAmountCents));
  const F = Math.max(0, Math.round(input.feeCents));
  const C = Math.max(0, Math.round(input.cogRecoveryCents));
  const p = clampProbability(input.winProbability);

  const expectedRecoveryCents = Math.round(A * p);
  const expectedCogLossCents = Math.round(C * (1 - p));

  let expectedFeeCostCents = 0;
  let breakEvenWinProbability = 1;

  if (input.feeMode === "non_refundable_challenge_fee") {
    expectedFeeCostCents = F;
    if (A <= 0) {
      breakEvenWinProbability = 1;
    } else if (F === 0 && C === 0) {
      breakEvenWinProbability = 0;
    } else {
      breakEvenWinProbability = Math.min(1, (F + C) / (A + C));
    }
  } else {
    expectedFeeCostCents = Math.round(F * (1 - p));
    if (A <= 0) {
      breakEvenWinProbability = 1;
    } else if (F === 0 && C === 0) {
      breakEvenWinProbability = 0;
    } else {
      breakEvenWinProbability = Math.min(1, (F + C) / (A + F + C));
    }
  }

  const netEvCents =
    expectedRecoveryCents - expectedFeeCostCents - expectedCogLossCents;
  const isPositiveEv =
    netEvCents > 0 &&
    !(input.feeMode === "non_refundable_challenge_fee" && A < F);

  const concedeSavingsCents = isPositiveEv ? 0 : Math.max(0, -netEvCents);

  return {
    disputedAmountCents: A,
    feeCents: F,
    cogRecoveryCents: C,
    winProbability: p,
    expectedRecoveryCents,
    expectedFeeCostCents,
    expectedCogLossCents,
    netEvCents,
    breakEvenWinProbability,
    concedeSavingsCents,
    isPositiveEv,
  };
}

export function computeSlaStatus(
  deadlineUtc: string,
  policy: Pick<PolicyConfig, "slaCriticalHours" | "slaUrgentHours">,
  asOfUtc: string = new Date().toISOString()
): SlaStatus {
  const deadlineMs = new Date(deadlineUtc).getTime();
  const nowMs = new Date(asOfUtc).getTime();

  if (Number.isNaN(deadlineMs) || Number.isNaN(nowMs)) {
    return {
      bucket: "EXPIRED",
      remainingMs: 0,
      remainingHours: 0,
      label: "Invalid deadline",
    };
  }

  const remainingMs = deadlineMs - nowMs;
  if (remainingMs <= 0) {
    return {
      bucket: "EXPIRED",
      remainingMs: 0,
      remainingHours: 0,
      label: "Window closed",
    };
  }

  const remainingHours = remainingMs / (1000 * 60 * 60);
  const days = Math.floor(remainingHours / 24);
  const hours = Math.floor(remainingHours % 24);
  const minutes = Math.floor((remainingMs / (1000 * 60)) % 60);

  const label =
    days > 0 ? `${days}d ${hours}h left` : `${hours}h ${minutes}m left`;

  if (remainingHours <= policy.slaCriticalHours) {
    return { bucket: "CRITICAL", remainingMs, remainingHours, label };
  }
  if (remainingHours <= policy.slaUrgentHours) {
    return { bucket: "URGENT", remainingMs, remainingHours, label };
  }
  return { bucket: "STANDARD", remainingMs, remainingHours, label };
}

export function deriveTriageRecommendation(params: {
  sla: SlaStatus;
  ev: EvCalculationResult;
  mandatoryGatesPassed: boolean;
  autoFlagNegativeEv: boolean;
}): TriageRecommendation {
  if (params.sla.bucket === "EXPIRED") {
    return "WINDOW_CLOSED";
  }
  if (!params.ev.isPositiveEv && params.autoFlagNegativeEv) {
    return "RECOMMEND_CONCEDE";
  }
  if (params.mandatoryGatesPassed) {
    return "RECOMMEND_CONTEST";
  }
  return "NEEDS_EVIDENCE";
}

export function formatCents(cents: number, currency = "USD"): string {
  const sign = cents < 0 ? "-" : "";
  const absDollars = (Math.abs(cents) / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const symbol =
    currency === "EUR" ? "EUR " : currency === "GBP" ? "GBP " : "$";
  return `${sign}${symbol}${absDollars}`;
}

export function getEffectiveFeeCents(
  disputeCase: Pick<DisputeCase, "feeCents">,
  policy: Pick<PolicyConfig, "defaultFeeCents" | "overrideCaseFeesWithDefault">
): number {
  if (policy.overrideCaseFeesWithDefault) {
    return policy.defaultFeeCents;
  }
  return disputeCase.feeCents >= 0 ? disputeCase.feeCents : policy.defaultFeeCents;
}
