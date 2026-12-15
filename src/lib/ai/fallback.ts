import { CaseEvidenceAssessment } from "../domain/ce3-verifier";
import { EvCalculationResult, formatCents } from "../domain/ev-engine";
import { verifyAndSanitizeRebuttal } from "../domain/rebuttal";
import { DisputeCase, RebuttalDraft } from "../storage/types";

export function buildDeterministicRebuttal(
  disputeCase: DisputeCase,
  assessment: CaseEvidenceAssessment,
  ev: EvCalculationResult
): RebuttalDraft {
  const qualifyingOrders = assessment.priorOrderEvaluations.filter(
    (o) => o.qualifiesForCe3
  );

  const evidenceBulletPoints: string[] = [];

  if (disputeCase.reasonCode === "10.4") {
    evidenceBulletPoints.push(
      `Disputed transaction ${disputeCase.caseRef} (${disputeCase.disputedOrderAtUtc}) originated from IP ${disputeCase.ipAddress} and device ${disputeCase.deviceFingerprint} with card reference ${disputeCase.maskedPan}.`
    );
    for (const po of qualifyingOrders.slice(0, 3)) {
      evidenceBulletPoints.push(
        `Undisputed prior transaction ${po.orderRef} settled on ${po.settledAtUtc} (${po.daysBeforeDispute} days prior) matching ${po.matchedIdentifiers.join(", ")}.`
      );
    }
    if (qualifyingOrders.length < 2) {
      evidenceBulletPoints.push(
        `Only ${qualifyingOrders.length} prior undisputed transaction(s) met the 120-365 day CE 3.0 window; supplementary issuer telemetry attached.`
      );
    }
  } else if (
    disputeCase.reasonCode === "13.1" ||
    disputeCase.reasonCode === "4855"
  ) {
    evidenceBulletPoints.push(
      `Shipment for ${disputeCase.caseRef} was dispatched under tracking ${disputeCase.carrierTracking ?? "N/A"} to ${disputeCase.shippingAddress}.`
    );
    if (disputeCase.deliveredAtUtc) {
      evidenceBulletPoints.push(
        `Carrier proof of delivery confirms receipt at ${disputeCase.deliveredAtUtc}, prior to dispute filing at ${disputeCase.openedAtUtc}.`
      );
    }
  } else if (
    disputeCase.reasonCode === "13.2" ||
    disputeCase.reasonCode === "4853"
  ) {
    evidenceBulletPoints.push(
      `Recurring billing terms were accepted at ${disputeCase.termsAcceptedAtUtc ?? "N/A"} prior to billing timestamp ${disputeCase.disputedOrderAtUtc}.`
    );
    evidenceBulletPoints.push(
      `Authenticated post-billing activity log records ${disputeCase.postBillingActivityCount} session events from IP ${disputeCase.ipAddress} with no prior cancellation.`
    );
  } else {
    evidenceBulletPoints.push(
      `3DS status for ${disputeCase.caseRef} is '${disputeCase.threeDsStatus}' (AVS: ${disputeCase.avsMatch ? "match" : "no"}, CVV: ${disputeCase.cvvMatch ? "match" : "no"}) on IP ${disputeCase.ipAddress}.`
    );
    if (disputeCase.carrierTracking && disputeCase.deliveredAtUtc) {
      evidenceBulletPoints.push(
        `Courier tracking ${disputeCase.carrierTracking} confirms delivery at ${disputeCase.deliveredAtUtc} to ${disputeCase.shippingAddress}.`
      );
    }
  }

  const headline = `${disputeCase.network} ${disputeCase.reasonCode} Representment Evidence: ${disputeCase.caseRef} (${formatCents(disputeCase.disputedAmountCents, disputeCase.currency)})`;

  const narrativeParts: string[] = [
    `Merchant ${disputeCase.merchantDescriptor} submits this structured evidence dossier for ${disputeCase.network} dispute ${disputeCase.caseRef} (${formatCents(disputeCase.disputedAmountCents, disputeCase.currency)}, reason code ${disputeCase.reasonCode}).`,
  ];

  if (!ev.isPositiveEv) {
    narrativeParts.push(
      `Representment ROI note: Expected Net EV is ${formatCents(ev.netEvCents, disputeCase.currency)} against processor fee ${formatCents(ev.feeCents, disputeCase.currency)} (break-even ${(ev.breakEvenWinProbability * 100).toFixed(1)}%). Finance review recommends conceding unless policy requires contesting.`
    );
  } else {
    narrativeParts.push(
      `Verified evidence gate score is ${assessment.passedCount}/${assessment.totalCount} (${Math.round(ev.winProbability * 100)}% verified win rate, Net EV ${formatCents(ev.netEvCents, disputeCase.currency)}).`
    );
  }

  if (disputeCase.reasonCode === "10.4" && assessment.ce3Qualified) {
    narrativeParts.push(
      `Under Visa Compelling Evidence 3.0, this submission documents ${qualifyingOrders.length} prior undisputed transactions settled 120 to 365 days before ${disputeCase.disputedOrderAtUtc}, linked via IP ${disputeCase.ipAddress} and device fingerprint ${disputeCase.deviceFingerprint}.`
    );
  }

  narrativeParts.push(
    `All referenced timestamps, tracking numbers, and IP identifiers are extracted verbatim from attached transaction and telemetry logs.`
  );

  return verifyAndSanitizeRebuttal(disputeCase, {
    mode: "deterministic",
    provider: "deterministic-template",
    headline,
    narrative: narrativeParts.join(" "),
    evidenceBulletPoints,
  });
}
