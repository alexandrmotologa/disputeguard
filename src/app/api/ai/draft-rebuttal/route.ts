import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { generateGroundedRebuttal, RequestedAiProvider } from "@/lib/ai/client";
import { buildDeterministicRebuttal } from "@/lib/ai/fallback";
import { enforceAiRateLimit } from "@/lib/ai/rate-limit";
import { evaluateCaseEvidence } from "@/lib/domain/ce3-verifier";
import {
  calculateRepresentmentEv,
  getEffectiveFeeCents,
} from "@/lib/domain/ev-engine";
import { assertNoPciLeak } from "@/lib/domain/pci-guard";
import { DisputeCaseSchema, PolicyConfigSchema } from "@/lib/storage/types";
import { extractClientIp, hashClientIp } from "@/lib/utils/security";

export const dynamic = "force-dynamic";

const DraftRebuttalRequestSchema = z.object({
  disputeCase: DisputeCaseSchema,
  policy: PolicyConfigSchema,
  provider: z
    .enum(["auto", "gemini", "openai", "anthropic", "deterministic"])
    .optional(),
});

export async function POST(req: NextRequest) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = DraftRebuttalRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid rebuttal request schema.",
        issues: parsed.error.issues.slice(0, 5),
      },
      { status: 400 }
    );
  }

  const { disputeCase, policy } = parsed.data;

  try {
    assertNoPciLeak(disputeCase.rawLogs, "dispute rawLogs");
    assertNoPciLeak(disputeCase.maskedPan, "maskedPan");
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "PCI validation failed." },
      { status: 400 }
    );
  }

  const assessment = evaluateCaseEvidence(disputeCase, policy);
  const ev = calculateRepresentmentEv({
    disputedAmountCents: disputeCase.disputedAmountCents,
    feeCents: getEffectiveFeeCents(disputeCase, policy),
    cogRecoveryCents: disputeCase.cogRecoveryCents,
    winProbability: assessment.verifiedWinProbability,
    feeMode: policy.feeMode,
  });

  const providerOverride = (parsed.data.provider ?? "auto") as RequestedAiProvider;
  const byokApiKey = req.headers.get("x-disputeguard-api-key")?.trim() || undefined;

  if (providerOverride === "deterministic") {
    const draft = buildDeterministicRebuttal(disputeCase, assessment, ev);
    return NextResponse.json({
      draft,
      rateLimited: false,
      fallbackUsed: false,
      fallbackReason: null,
    });
  }

  const clientIp = extractClientIp(req.headers);
  const hashedIp = hashClientIp(clientIp);
  const limit = await enforceAiRateLimit(hashedIp);

  if (!limit.allowed) {
    const draft = buildDeterministicRebuttal(disputeCase, assessment, ev);
    return NextResponse.json({
      draft,
      rateLimited: true,
      retryAfterSeconds: limit.retryAfterSeconds,
      fallbackUsed: true,
      fallbackReason: limit.reason,
    });
  }

  const result = await generateGroundedRebuttal(disputeCase, assessment, ev, {
    providerOverride,
    byokApiKey,
  });

  return NextResponse.json({
    draft: result.draft,
    rateLimited: false,
    fallbackUsed: result.fallbackUsed,
    fallbackReason: result.fallbackReason,
  });
}
