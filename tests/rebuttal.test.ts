import { describe, expect, it } from "vitest";
import { createSeedWorkspace } from "@/lib/data/seed";
import { evaluateCaseEvidence } from "@/lib/domain/ce3-verifier";
import { calculateRepresentmentEv, getEffectiveFeeCents } from "@/lib/domain/ev-engine";
import { buildDeterministicRebuttal } from "@/lib/ai/fallback";
import { verifyAndSanitizeRebuttal } from "@/lib/domain/rebuttal";

describe("Rebuttal Grounding & Verbatim Substring Verification", () => {
  it("verifies all tokens in deterministic rebuttal without stripping real citations", () => {
    const ws = createSeedWorkspace(Date.parse("2026-12-15T12:00:00.000Z"));
    const ce3Case = ws.cases.find((c) => c.id === "case-ce3-480")!;
    const assessment = evaluateCaseEvidence(ce3Case, ws.policy);
    const ev = calculateRepresentmentEv({
      disputedAmountCents: ce3Case.disputedAmountCents,
      feeCents: getEffectiveFeeCents(ce3Case, ws.policy),
      cogRecoveryCents: ce3Case.cogRecoveryCents,
      winProbability: assessment.verifiedWinProbability,
      feeMode: ws.policy.feeMode,
    });

    const draft = buildDeterministicRebuttal(ce3Case, assessment, ev);
    expect(draft.unverifiedClaimsStripped).toHaveLength(0);
    expect(draft.verifiedTokens).toContain("198.51.100.44");
    expect(draft.confidenceLevel).toBe("high");
  });

  it("strips hallucinated IPs, tracking numbers, and timestamps not present in source logs", () => {
    const ws = createSeedWorkspace(Date.parse("2026-12-15T12:00:00.000Z"));
    const ce3Case = ws.cases.find((c) => c.id === "case-ce3-480")!;

    const sanitized = verifyAndSanitizeRebuttal(ce3Case, {
      mode: "ai",
      provider: "gemini",
      headline: "Rebuttal for DP-2026-8841",
      narrative:
        "Verified IP 198.51.100.44 and hallucinated IP 8.8.4.4, fake IPv6 2001:db8:85a3::8a2e, fake device dfp_fake999, fake email attacker@evil.test, with fake tracking 1Z999FAKE123456 at 2026-01-01T00:00:00Z.",
      evidenceBulletPoints: ["Real order ORD-2025-4410", "Fake order ORD-9999-FAKE"],
    });

    expect(sanitized.verifiedTokens).toContain("198.51.100.44");
    expect(sanitized.verifiedTokens).toContain("ORD-2025-4410");
    expect(sanitized.unverifiedClaimsStripped).toContain("8.8.4.4");
    expect(sanitized.unverifiedClaimsStripped).toContain("2001:db8:85a3::8a2e");
    expect(sanitized.unverifiedClaimsStripped).toContain("dfp_fake999");
    expect(sanitized.unverifiedClaimsStripped).toContain("attacker@evil.test");
    expect(sanitized.unverifiedClaimsStripped).toContain("1Z999FAKE123456");
    expect(sanitized.unverifiedClaimsStripped).toContain("ORD-9999-FAKE");
    expect(sanitized.narrative).not.toContain("8.8.4.4");
    expect(sanitized.narrative).not.toContain("dfp_fake999");
    expect(sanitized.narrative).not.toContain("attacker@evil.test");
    expect(sanitized.narrative).toContain("[UNVERIFIED_REDACTED]");
    expect(sanitized.confidenceLevel).toBe("low");
  });
});
