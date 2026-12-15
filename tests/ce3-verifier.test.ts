import { describe, expect, it } from "vitest";
import { createSeedWorkspace } from "@/lib/data/seed";
import { evaluateCaseEvidence } from "@/lib/domain/ce3-verifier";

describe("CE 3.0 & Reason-Code Verifier", () => {
  it("qualifies Visa 10.4 case with 2+ prior settled orders in 120-365d window sharing IP and device", () => {
    const ws = createSeedWorkspace(Date.parse("2026-12-15T12:00:00.000Z"));
    const ce3Case = ws.cases.find((c) => c.id === "case-ce3-480")!;
    const assessment = evaluateCaseEvidence(ce3Case, ws.policy);

    expect(assessment.qualifyingCe3OrderCount).toBe(2);
    expect(assessment.ce3Qualified).toBe(true);
    expect(assessment.mandatoryPassed).toBe(true);
    expect(assessment.verifiedWinProbability).toBeGreaterThanOrEqual(0.8);
  });

  it("disqualifies prior orders outside 120-365d window or with disputed status", () => {
    const ws = createSeedWorkspace(Date.parse("2026-12-15T12:00:00.000Z"));
    const needsEv = ws.cases.find((c) => c.id === "case-needs-ev-260")!;
    const assessment = evaluateCaseEvidence(needsEv, ws.policy);

    expect(assessment.qualifyingCe3OrderCount).toBe(0);
    expect(assessment.ce3Qualified).toBe(false);
    expect(assessment.mandatoryPassed).toBe(false);
    expect(assessment.priorOrderEvaluations[0].disqualificationReason).toContain("outside 120-365d window");
  });

  it("verifies Visa 13.1 delivery timestamp prior to dispute opening and shipping token match", () => {
    const ws = createSeedWorkspace(Date.parse("2026-12-15T12:00:00.000Z"));
    const podCase = ws.cases.find((c) => c.id === "case-pod-325")!;
    const assessment = evaluateCaseEvidence(podCase, ws.policy);

    expect(assessment.mandatoryPassed).toBe(true);
    expect(assessment.gates.every((g) => g.passed)).toBe(true);
  });

  it("verifies MC 4853 recurring subscription consent and post-billing activity", () => {
    const ws = createSeedWorkspace(Date.parse("2026-12-15T12:00:00.000Z"));
    const saasCase = ws.cases.find((c) => c.id === "case-saas-199")!;
    const assessment = evaluateCaseEvidence(saasCase, ws.policy);

    expect(assessment.mandatoryPassed).toBe(true);
    expect(assessment.verifiedWinProbability).toBeGreaterThanOrEqual(0.8);
  });
});
