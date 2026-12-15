import { describe, expect, it } from "vitest";
import {
  calculateRepresentmentEv,
  computeSlaStatus,
  deriveTriageRecommendation,
  getEffectiveFeeCents,
} from "@/lib/domain/ev-engine";
import { createDefaultPolicy } from "@/lib/data/seed";

describe("Representment EV Engine", () => {
  it("flags negative EV when disputed amount is smaller than non-refundable fee", () => {
    const result = calculateRepresentmentEv({
      disputedAmountCents: 1400,
      feeCents: 1500,
      cogRecoveryCents: 0,
      winProbability: 0.88,
      feeMode: "non_refundable_challenge_fee",
    });

    expect(result.expectedRecoveryCents).toBe(1232);
    expect(result.netEvCents).toBe(-268);
    expect(result.isPositiveEv).toBe(false);
    expect(result.concedeSavingsCents).toBe(268);
    expect(result.breakEvenWinProbability).toBe(1);
  });

  it("computes positive EV and exact break-even p* = F / A for non-refundable fee", () => {
    const result = calculateRepresentmentEv({
      disputedAmountCents: 48000,
      feeCents: 1500,
      cogRecoveryCents: 0,
      winProbability: 0.85,
      feeMode: "non_refundable_challenge_fee",
    });

    expect(result.expectedRecoveryCents).toBe(40800);
    expect(result.netEvCents).toBe(39300);
    expect(result.isPositiveEv).toBe(true);
    expect(result.breakEvenWinProbability).toBeCloseTo(1500 / 48000, 6);
  });

  it("computes exact break-even p* = F / (A + F) when fee is refunded on win", () => {
    const result = calculateRepresentmentEv({
      disputedAmountCents: 3000,
      feeCents: 1500,
      cogRecoveryCents: 0,
      winProbability: 0.5,
      feeMode: "refunded_on_win",
    });

    // At p=0.5: recovery = 1500, expected fee = 750 -> NetEV = +750
    expect(result.netEvCents).toBe(750);
    expect(result.isPositiveEv).toBe(true);
    expect(result.breakEvenWinProbability).toBeCloseTo(1500 / 4500, 6);
  });

  it("handles zero amount and zero fee edge cases cleanly", () => {
    const zeroAmount = calculateRepresentmentEv({
      disputedAmountCents: 0,
      feeCents: 1500,
      cogRecoveryCents: 0,
      winProbability: 0.9,
      feeMode: "non_refundable_challenge_fee",
    });
    expect(zeroAmount.breakEvenWinProbability).toBe(1);
    expect(zeroAmount.isPositiveEv).toBe(false);

    const zeroFee = calculateRepresentmentEv({
      disputedAmountCents: 10000,
      feeCents: 0,
      cogRecoveryCents: 0,
      winProbability: 0.5,
      feeMode: "non_refundable_challenge_fee",
    });
    expect(zeroFee.breakEvenWinProbability).toBe(0);
    expect(zeroFee.isPositiveEv).toBe(true);
  });

  it("categorizes SLA countdown buckets and WINDOW_CLOSED accurately", () => {
    const policy = createDefaultPolicy();
    const asOf = "2026-12-15T12:00:00.000Z";

    const expired = computeSlaStatus("2026-12-15T11:59:00.000Z", policy, asOf);
    expect(expired.bucket).toBe("EXPIRED");

    const critical = computeSlaStatus("2026-12-16T00:00:00.000Z", policy, asOf);
    expect(critical.bucket).toBe("CRITICAL");

    const urgent = computeSlaStatus("2026-12-17T12:00:00.000Z", policy, asOf);
    expect(urgent.bucket).toBe("URGENT");

    const standard = computeSlaStatus("2026-12-20T12:00:00.000Z", policy, asOf);
    expect(standard.bucket).toBe("STANDARD");

    const ev = calculateRepresentmentEv({
      disputedAmountCents: 48000,
      feeCents: 1500,
      cogRecoveryCents: 0,
      winProbability: 0.85,
      feeMode: "non_refundable_challenge_fee",
    });
    expect(
      deriveTriageRecommendation({
        sla: expired,
        ev,
        mandatoryGatesPassed: true,
        autoFlagNegativeEv: true,
      })
    ).toBe("WINDOW_CLOSED");
  });

  it("applies overrideCaseFeesWithDefault and autoFlagNegativeEv toggle accurately", () => {
    const policy = createDefaultPolicy();
    expect(getEffectiveFeeCents({ feeCents: 2500 }, policy)).toBe(2500);
    expect(
      getEffectiveFeeCents(
        { feeCents: 2500 },
        { ...policy, defaultFeeCents: 1800, overrideCaseFeesWithDefault: true }
      )
    ).toBe(1800);
    expect(getEffectiveFeeCents({ feeCents: 0 }, policy)).toBe(0);

    const asOf = "2026-12-15T12:00:00.000Z";
    const standard = computeSlaStatus("2026-12-20T12:00:00.000Z", policy, asOf);
    const negEv = calculateRepresentmentEv({
      disputedAmountCents: 1400,
      feeCents: 1500,
      cogRecoveryCents: 0,
      winProbability: 0.88,
      feeMode: "non_refundable_challenge_fee",
    });

    expect(
      deriveTriageRecommendation({
        sla: standard,
        ev: negEv,
        mandatoryGatesPassed: true,
        autoFlagNegativeEv: true,
      })
    ).toBe("RECOMMEND_CONCEDE");

    expect(
      deriveTriageRecommendation({
        sla: standard,
        ev: negEv,
        mandatoryGatesPassed: true,
        autoFlagNegativeEv: false,
      })
    ).toBe("RECOMMEND_CONTEST");
  });
});
