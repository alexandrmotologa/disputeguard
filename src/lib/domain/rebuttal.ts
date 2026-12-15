import { DisputeCase, RebuttalDraft } from "../storage/types";
import { CaseEvidenceAssessment } from "./ce3-verifier";
import { EvCalculationResult, formatCents } from "./ev-engine";

const TOKEN_PATTERNS: RegExp[] = [
  /\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g,
  /(?<![a-zA-Z0-9:.])(?:[0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}(?![a-zA-Z0-9:.])/g,
  /\bdfp_[a-zA-Z0-9_-]{4,64}\b/g,
  /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g,
  /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\b/g,
  /\b(?:1Z[0-9A-Z]{8,16}|TRK-[A-Z0-9-]{4,24}|FDX-[0-9]{6,14}|DHL-[0-9]{6,14})\b/gi,
  /\b(?:ORD|TXN|INV|CH|DP)-[A-Z0-9-]{3,24}\b/gi,
];

function isLikelyIpv6(candidate: string): boolean {
  if (!candidate.includes(":")) return false;
  // Exclude HH:MM:SS time fragments (exactly 2 colons and no ::)
  const colonCount = (candidate.match(/:/g) ?? []).length;
  if (!candidate.includes("::") && colonCount < 7) return false;
  if ((candidate.match(/::/g) ?? []).length > 1) return false;
  const groups = candidate.split(":").filter((g) => g.length > 0);
  return groups.length >= 2 && groups.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g));
}

export function buildAllowedEvidenceCorpus(disputeCase: DisputeCase): string {
  const parts: string[] = [
    disputeCase.caseRef,
    disputeCase.openedAtUtc,
    disputeCase.disputedOrderAtUtc,
    disputeCase.deadlineUtc,
    disputeCase.ipAddress,
    disputeCase.deviceFingerprint,
    disputeCase.customerEmail,
    disputeCase.shippingAddress,
    disputeCase.carrierTracking ?? "",
    disputeCase.deliveredAtUtc ?? "",
    disputeCase.termsAcceptedAtUtc ?? "",
    disputeCase.cancellationEventAtUtc ?? "",
    disputeCase.rawLogs,
  ];
  for (const po of disputeCase.priorOrders) {
    parts.push(
      po.orderRef,
      po.settledAtUtc,
      po.ipAddress,
      po.deviceFingerprint,
      po.customerEmail,
      po.shippingAddress
    );
  }
  return parts.join("\n").toLowerCase();
}

export function extractForensicTokens(text: string): string[] {
  const found = new Set<string>();
  TOKEN_PATTERNS.forEach((pattern, idx) => {
    const matches = text.match(pattern) ?? [];
    for (const m of matches) {
      if (idx === 1 && !isLikelyIpv6(m)) continue;
      found.add(m);
    }
  });
  return Array.from(found);
}

/**
 * Verifies every IP address, tracking ID, transaction reference, and UTC timestamp
 * in a generated rebuttal against the case's ingested source corpus.
 * Any unverified token is stripped from the narrative and flagged.
 */
export function verifyAndSanitizeRebuttal(
  disputeCase: DisputeCase,
  draftInput: {
    mode: "ai" | "deterministic";
    provider: string;
    headline: string;
    narrative: string;
    evidenceBulletPoints: string[];
    generatedAtUtc?: string;
  }
): RebuttalDraft {
  const corpus = buildAllowedEvidenceCorpus(disputeCase);
  const allText = [
    draftInput.headline,
    draftInput.narrative,
    ...draftInput.evidenceBulletPoints,
  ].join("\n");

  const citedTokens = extractForensicTokens(allText);
  const verifiedTokens: string[] = [];
  const unverifiedClaimsStripped: string[] = [];

  for (const token of citedTokens) {
    if (corpus.includes(token.toLowerCase())) {
      verifiedTokens.push(token);
    } else {
      unverifiedClaimsStripped.push(token);
    }
  }

  let sanitizedNarrative = draftInput.narrative;
  let sanitizedHeadline = draftInput.headline;
  let sanitizedBullets = [...draftInput.evidenceBulletPoints];

  for (const unverified of unverifiedClaimsStripped) {
    const escaped = unverified.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(escaped, "g");
    sanitizedHeadline = sanitizedHeadline.replace(re, "[UNVERIFIED_REDACTED]");
    sanitizedNarrative = sanitizedNarrative.replace(re, "[UNVERIFIED_REDACTED]");
    sanitizedBullets = sanitizedBullets.map((b) =>
      b.replace(re, "[UNVERIFIED_REDACTED]")
    );
  }

  let confidenceLevel: RebuttalDraft["confidenceLevel"] = "high";
  if (unverifiedClaimsStripped.length > 0 || verifiedTokens.length === 0) {
    confidenceLevel = unverifiedClaimsStripped.length >= 2 ? "low" : "medium";
  }

  return {
    mode: draftInput.mode,
    provider: draftInput.provider,
    generatedAtUtc: draftInput.generatedAtUtc ?? new Date().toISOString(),
    headline: sanitizedHeadline,
    narrative: sanitizedNarrative,
    evidenceBulletPoints: sanitizedBullets,
    citedTokens,
    verifiedTokens,
    unverifiedClaimsStripped,
    confidenceLevel,
  };
}

export function buildDossierExportText(
  disputeCase: DisputeCase,
  assessment: CaseEvidenceAssessment,
  ev: EvCalculationResult
): string {
  const lines: string[] = [
    `DISPUTEGUARD REPRESENTMENT DOSSIER`,
    `==================================================`,
    `Case Reference:   ${disputeCase.caseRef}`,
    `Card Network:     ${disputeCase.network} Reason Code ${disputeCase.reasonCode}`,
    `Disputed Amount:  ${formatCents(disputeCase.disputedAmountCents, disputeCase.currency)}`,
    `Processor Fee:    ${formatCents(ev.feeCents, disputeCase.currency)}`,
    `Verified Net EV:  ${formatCents(ev.netEvCents, disputeCase.currency)} (${Math.round(ev.winProbability * 100)}% verified win rate)`,
    `Order Timestamp:  ${disputeCase.disputedOrderAtUtc}`,
    `Dispute Opened:   ${disputeCase.openedAtUtc}`,
    `Response Deadline:${disputeCase.deadlineUtc}`,
    `Merchant Descr.:  ${disputeCase.merchantDescriptor}`,
    `Masked Card Ref:  ${disputeCase.maskedPan}`,
    ``,
    `1. EVIDENCE GATE SUMMARY (${assessment.passedCount}/${assessment.totalCount} PASSED)`,
    ...assessment.gates.map(
      (g) => `- [${g.passed ? "PASS" : "FAIL"}] ${g.label}: ${g.detail}`
    ),
    ``,
    `2. PRIOR UNDISPUTED TRANSACTIONS (CE 3.0 EVALUATION)`,
    ...(assessment.priorOrderEvaluations.length > 0
      ? assessment.priorOrderEvaluations.map(
          (po) =>
            `- ${po.orderRef} | Settled ${po.settledAtUtc} (${po.daysBeforeDispute}d prior) | ${formatCents(po.amountCents, disputeCase.currency)} | Matched: ${po.matchedIdentifiers.join(", ") || "none"} | ${po.qualifiesForCe3 ? "QUALIFIES" : po.disqualificationReason}`
        )
      : ["- None recorded"]),
    ``,
    `3. REBUTTAL NARRATIVE`,
    disputeCase.rebuttalDraft
      ? `${disputeCase.rebuttalDraft.headline}\n\n${disputeCase.rebuttalDraft.narrative}\n\nKey Citations:\n${disputeCase.rebuttalDraft.evidenceBulletPoints.map((b) => `* ${b}`).join("\n")}`
      : "No rebuttal draft compiled yet.",
    ``,
    `4. VERBATIM LOG EXCERPT`,
    disputeCase.rawLogs || "No raw logs attached.",
    ``,
    `5. FINANCE APPROVAL RECORD`,
    disputeCase.financeSignoff
      ? `Decision: ${disputeCase.financeSignoff.decision.toUpperCase()} | Signed by: ${disputeCase.financeSignoff.signedBy} | Timestamp: ${disputeCase.financeSignoff.signedAtUtc} | SHA-256: ${disputeCase.financeSignoff.dossierSha256}`
      : "Pending Finance sign-off.",
  ];
  return lines.join("\n");
}
