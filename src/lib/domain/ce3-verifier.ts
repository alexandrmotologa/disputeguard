import { DisputeCase, PolicyConfig, PriorOrder } from "../storage/types";

const DAY_MS = 24 * 60 * 60 * 1000;

export type CoreIdentifierKey =
  | "ipAddress"
  | "deviceFingerprint"
  | "customerEmail"
  | "shippingAddress";

export interface PriorOrderEvaluation {
  orderId: string;
  orderRef: string;
  settledAtUtc: string;
  amountCents: number;
  status: PriorOrder["status"];
  daysBeforeDispute: number;
  inCe3Window: boolean;
  matchedIdentifiers: CoreIdentifierKey[];
  qualifiesForCe3: boolean;
  disqualificationReason: string | null;
}

export interface EvidenceGateResult {
  id: string;
  label: string;
  requirement: string;
  passed: boolean;
  mandatory: boolean;
  detail: string;
}

export interface CaseEvidenceAssessment {
  caseId: string;
  network: DisputeCase["network"];
  reasonCode: DisputeCase["reasonCode"];
  priorOrderEvaluations: PriorOrderEvaluation[];
  qualifyingCe3OrderCount: number;
  gates: EvidenceGateResult[];
  mandatoryPassed: boolean;
  passedCount: number;
  totalCount: number;
  verifiedWinProbability: number;
  ce3Qualified: boolean;
}

export function normalizeIdentifier(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function extractAddressTokens(address: string): string[] {
  return normalizeIdentifier(address)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
}

export function evaluatePriorOrdersForCe3(
  disputeCase: DisputeCase,
  policy: Pick<PolicyConfig, "ce3MinDays" | "ce3MaxDays" | "requireDeviceOrIpForCe3">
): PriorOrderEvaluation[] {
  const disputedOrderMs = new Date(disputeCase.disputedOrderAtUtc).getTime();

  return disputeCase.priorOrders.map((order) => {
    const settledMs = new Date(order.settledAtUtc).getTime();
    const daysBeforeDispute =
      Number.isNaN(disputedOrderMs) || Number.isNaN(settledMs)
        ? -1
        : Math.floor((disputedOrderMs - settledMs) / DAY_MS);

    const inCe3Window =
      daysBeforeDispute >= policy.ce3MinDays &&
      daysBeforeDispute <= policy.ce3MaxDays;

    const matchedIdentifiers: CoreIdentifierKey[] = [];
    if (
      normalizeIdentifier(order.ipAddress) &&
      normalizeIdentifier(order.ipAddress) === normalizeIdentifier(disputeCase.ipAddress)
    ) {
      matchedIdentifiers.push("ipAddress");
    }
    if (
      normalizeIdentifier(order.deviceFingerprint) &&
      normalizeIdentifier(order.deviceFingerprint) ===
        normalizeIdentifier(disputeCase.deviceFingerprint)
    ) {
      matchedIdentifiers.push("deviceFingerprint");
    }
    if (
      normalizeIdentifier(order.customerEmail) &&
      normalizeIdentifier(order.customerEmail) ===
        normalizeIdentifier(disputeCase.customerEmail)
    ) {
      matchedIdentifiers.push("customerEmail");
    }
    if (
      normalizeIdentifier(order.shippingAddress) &&
      normalizeIdentifier(order.shippingAddress) ===
        normalizeIdentifier(disputeCase.shippingAddress)
    ) {
      matchedIdentifiers.push("shippingAddress");
    }

    const hasDeviceOrIp =
      matchedIdentifiers.includes("ipAddress") ||
      matchedIdentifiers.includes("deviceFingerprint");

    let disqualificationReason: string | null = null;
    if (order.status !== "settled") {
      disqualificationReason = `Prior order status is '${order.status}' (must be settled and undisputed).`;
    } else if (!inCe3Window) {
      disqualificationReason = `Settled ${daysBeforeDispute}d before dispute (outside ${policy.ce3MinDays}-${policy.ce3MaxDays}d window).`;
    } else if (matchedIdentifiers.length < 2) {
      disqualificationReason = `Only ${matchedIdentifiers.length} core identifier(s) matched (requires >= 2).`;
    } else if (policy.requireDeviceOrIpForCe3 && !hasDeviceOrIp) {
      disqualificationReason =
        "Missing IP address or device fingerprint match required by CE 3.0 strictness policy.";
    }

    return {
      orderId: order.id,
      orderRef: order.orderRef,
      settledAtUtc: order.settledAtUtc,
      amountCents: order.amountCents,
      status: order.status,
      daysBeforeDispute,
      inCe3Window,
      matchedIdentifiers,
      qualifiesForCe3: disqualificationReason === null,
      disqualificationReason,
    };
  });
}

export function evaluateCaseEvidence(
  disputeCase: DisputeCase,
  policy: Pick<
    PolicyConfig,
    "ce3MinPriorOrders" | "ce3MinDays" | "ce3MaxDays" | "requireDeviceOrIpForCe3"
  >
): CaseEvidenceAssessment {
  const priorOrderEvaluations = evaluatePriorOrdersForCe3(disputeCase, policy);
  const qualifyingOrders = priorOrderEvaluations.filter((o) => o.qualifiesForCe3);
  const hasRawLogs = disputeCase.rawLogs.trim().length > 0;
  const gates: EvidenceGateResult[] = [];

  if (disputeCase.reasonCode === "10.4") {
    const enoughPriorOrders = qualifyingOrders.length >= policy.ce3MinPriorOrders;
    const hasDeviceOrIpAcrossQualifying =
      qualifyingOrders.filter(
        (o) =>
          o.matchedIdentifiers.includes("ipAddress") ||
          o.matchedIdentifiers.includes("deviceFingerprint")
      ).length >= policy.ce3MinPriorOrders;

    gates.push({
      id: "ce3_prior_orders",
      label: "CE 3.0 Undisputed History",
      requirement: `>= ${policy.ce3MinPriorOrders} settled undisputed orders within ${policy.ce3MinDays}-${policy.ce3MaxDays} days prior`,
      passed: enoughPriorOrders,
      mandatory: true,
      detail: enoughPriorOrders
        ? `${qualifyingOrders.length} qualifying historical orders matched.`
        : `Found ${qualifyingOrders.length} of ${policy.ce3MinPriorOrders} required historical orders.`,
    });

    gates.push({
      id: "ce3_identifier_link",
      label: "Core Identifier Linkage",
      requirement:
        "2+ shared identifiers per prior order including IP address or device fingerprint",
      passed: policy.requireDeviceOrIpForCe3
        ? hasDeviceOrIpAcrossQualifying
        : enoughPriorOrders,
      mandatory: true,
      detail: hasDeviceOrIpAcrossQualifying
        ? "IP/device fingerprint verified across qualifying historical orders."
        : "Insufficient IP/device matches across historical transactions.",
    });

    gates.push({
      id: "auth_telemetry",
      label: "AVS / CVV / 3DS Telemetry",
      requirement: "Issuer verification signals (AVS, CVV, or 3DS) present on disputed charge",
      passed:
        disputeCase.avsMatch ||
        disputeCase.cvvMatch ||
        disputeCase.threeDsStatus === "authenticated",
      mandatory: false,
      detail: `3DS: ${disputeCase.threeDsStatus}, AVS: ${disputeCase.avsMatch ? "match" : "no"}, CVV: ${disputeCase.cvvMatch ? "match" : "no"}.`,
    });

    gates.push({
      id: "verbatim_logs",
      label: "Verbatim Source Log Bundle",
      requirement: "Ingested session, IP, and checkout log artifact attached",
      passed: hasRawLogs,
      mandatory: true,
      detail: hasRawLogs
        ? `${disputeCase.rawLogs.length} characters indexed for verbatim citation checks.`
        : "No raw log bundle attached yet.",
    });
  } else if (disputeCase.reasonCode === "4837") {
    const authPassed =
      disputeCase.threeDsStatus === "authenticated" ||
      (disputeCase.avsMatch && disputeCase.cvvMatch) ||
      qualifyingOrders.length >= 1;

    gates.push({
      id: "mc_auth_or_history",
      label: "3DS / Cardholder Identity Link",
      requirement: "3DS authentication, dual AVS+CVV match, or verified prior account history",
      passed: authPassed,
      mandatory: true,
      detail: `3DS: ${disputeCase.threeDsStatus}, qualifying history orders: ${qualifyingOrders.length}.`,
    });

    gates.push({
      id: "mc_delivery_or_usage",
      label: "Delivery or Account Usage Proof",
      requirement: "Tracking delivery proof or post-billing account activity",
      passed:
        Boolean(disputeCase.carrierTracking?.trim() && disputeCase.deliveredAtUtc) ||
        disputeCase.postBillingActivityCount > 0,
      mandatory: true,
      detail: disputeCase.carrierTracking
        ? `Tracking ${disputeCase.carrierTracking} recorded.`
        : `Post-billing sessions: ${disputeCase.postBillingActivityCount}.`,
    });

    gates.push({
      id: "verbatim_logs",
      label: "Verbatim Source Log Bundle",
      requirement: "Ingested auth and session log artifact attached",
      passed: hasRawLogs,
      mandatory: true,
      detail: hasRawLogs
        ? `${disputeCase.rawLogs.length} characters indexed.`
        : "No raw log bundle attached.",
    });
  } else if (disputeCase.reasonCode === "13.1" || disputeCase.reasonCode === "4855") {
    const hasTracking = Boolean(disputeCase.carrierTracking?.trim());
    const deliveredMs = disputeCase.deliveredAtUtc
      ? new Date(disputeCase.deliveredAtUtc).getTime()
      : Number.NaN;
    const openedMs = new Date(disputeCase.openedAtUtc).getTime();
    const deliveredBeforeDispute =
      !Number.isNaN(deliveredMs) && !Number.isNaN(openedMs) && deliveredMs < openedMs;

    const addrTokens = extractAddressTokens(disputeCase.shippingAddress);
    const normalizedLogs = normalizeIdentifier(disputeCase.rawLogs);
    const addressMatchedInLogs =
      addrTokens.length >= 2 &&
      addrTokens.filter((tok) => normalizedLogs.includes(tok)).length >=
        Math.min(2, addrTokens.length);

    gates.push({
      id: "carrier_tracking",
      label: "Carrier Tracking Reference",
      requirement: "Non-empty carrier tracking ID recorded for shipment",
      passed: hasTracking,
      mandatory: true,
      detail: hasTracking
        ? `Tracking ID ${disputeCase.carrierTracking} attached.`
        : "Missing carrier tracking number.",
    });

    gates.push({
      id: "delivered_before_dispute",
      label: "Delivered Prior to Dispute",
      requirement: "Courier deliveredTimestampUtc must precede dispute openedAtUtc",
      passed: deliveredBeforeDispute,
      mandatory: true,
      detail: deliveredBeforeDispute
        ? `Delivered ${disputeCase.deliveredAtUtc} prior to dispute ${disputeCase.openedAtUtc}.`
        : "Missing or post-dispute delivery timestamp.",
    });

    gates.push({
      id: "destination_address_match",
      label: "Shipping Destination Match",
      requirement: "Delivery log destination tokens match invoice shipping address",
      passed: addressMatchedInLogs,
      mandatory: true,
      detail: addressMatchedInLogs
        ? "Destination address tokens verified in delivery logs."
        : "Shipping address tokens not verified inside attached delivery logs.",
    });

    gates.push({
      id: "verbatim_logs",
      label: "Courier POD Log Bundle",
      requirement: "Courier proof-of-delivery log attached",
      passed: hasRawLogs,
      mandatory: true,
      detail: hasRawLogs
        ? `${disputeCase.rawLogs.length} characters indexed.`
        : "No courier log attached.",
    });
  } else {
    // Visa 13.2 / MC 4853 (Cancelled Recurring / Subscription)
    const termsMs = disputeCase.termsAcceptedAtUtc
      ? new Date(disputeCase.termsAcceptedAtUtc).getTime()
      : Number.NaN;
    const orderMs = new Date(disputeCase.disputedOrderAtUtc).getTime();
    const termsAcceptedPrior =
      !Number.isNaN(termsMs) && !Number.isNaN(orderMs) && termsMs <= orderMs;

    const cancelMs = disputeCase.cancellationEventAtUtc
      ? new Date(disputeCase.cancellationEventAtUtc).getTime()
      : Number.NaN;
    const noPreBillingCancellation =
      !disputeCase.cancellationEventAtUtc ||
      (!Number.isNaN(cancelMs) && !Number.isNaN(orderMs) && cancelMs > orderMs);

    const hasUsage = disputeCase.postBillingActivityCount > 0;

    gates.push({
      id: "terms_accepted",
      label: "Recurring Billing Consent",
      requirement: "termsAcceptedTimestampUtc recorded on or before disputed charge",
      passed: termsAcceptedPrior,
      mandatory: true,
      detail: termsAcceptedPrior
        ? `Terms accepted at ${disputeCase.termsAcceptedAtUtc}.`
        : "Missing or invalid terms acceptance timestamp.",
    });

    gates.push({
      id: "post_billing_usage",
      label: "Post-Billing Service Activity",
      requirement: "postBillingSessionActivityCount > 0 after disputed renewal",
      passed: hasUsage,
      mandatory: true,
      detail: hasUsage
        ? `${disputeCase.postBillingActivityCount} authenticated session events logged after billing.`
        : "No post-billing usage recorded.",
    });

    gates.push({
      id: "no_prior_cancel",
      label: "No Pre-Charge Cancellation",
      requirement: "No cancellation event recorded before disputed billing timestamp",
      passed: noPreBillingCancellation,
      mandatory: true,
      detail: noPreBillingCancellation
        ? "No pre-billing cancellation found in subscription ledger."
        : `Cancellation recorded at ${disputeCase.cancellationEventAtUtc} before charge.`,
    });

    gates.push({
      id: "verbatim_logs",
      label: "Subscription Audit Logs",
      requirement: "Billing consent and session activity logs attached",
      passed: hasRawLogs,
      mandatory: true,
      detail: hasRawLogs
        ? `${disputeCase.rawLogs.length} characters indexed.`
        : "No subscription logs attached.",
    });
  }

  const mandatoryGates = gates.filter((g) => g.mandatory);
  const mandatoryPassed = mandatoryGates.every((g) => g.passed);
  const passedCount = gates.filter((g) => g.passed).length;
  const totalCount = gates.length;

  const mandatoryRatio =
    mandatoryGates.length > 0
      ? mandatoryGates.filter((g) => g.passed).length / mandatoryGates.length
      : 0;
  const optionalGates = gates.filter((g) => !g.mandatory);
  const optionalRatio =
    optionalGates.length > 0
      ? optionalGates.filter((g) => g.passed).length / optionalGates.length
      : 1;

  // Deterministic win probability model bounded between 0.14 and 0.88
  const rawProb =
    0.14 +
    mandatoryRatio * 0.62 +
    optionalRatio * 0.08 +
    (qualifyingOrders.length >= policy.ce3MinPriorOrders ? 0.04 : 0);
  const verifiedWinProbability = Number(
    Math.max(0.14, Math.min(0.88, rawProb)).toFixed(2)
  );

  return {
    caseId: disputeCase.id,
    network: disputeCase.network,
    reasonCode: disputeCase.reasonCode,
    priorOrderEvaluations,
    qualifyingCe3OrderCount: qualifyingOrders.length,
    gates,
    mandatoryPassed,
    passedCount,
    totalCount,
    verifiedWinProbability,
    ce3Qualified:
      disputeCase.reasonCode === "10.4" &&
      qualifyingOrders.length >= policy.ce3MinPriorOrders &&
      mandatoryPassed,
  };
}
