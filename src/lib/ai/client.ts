import { z } from "zod";
import { CaseEvidenceAssessment } from "../domain/ce3-verifier";
import { EvCalculationResult, formatCents } from "../domain/ev-engine";
import { verifyAndSanitizeRebuttal } from "../domain/rebuttal";
import { DisputeCase, RebuttalDraft } from "../storage/types";
import { buildDeterministicRebuttal } from "./fallback";

const LlmRebuttalOutputSchema = z.object({
  headline: z.string().min(10).max(200),
  narrative: z.string().min(40).max(6000),
  evidenceBulletPoints: z.array(z.string().min(8).max(500)).min(2).max(10),
});

export type RequestedAiProvider =
  | "auto"
  | "gemini"
  | "openai"
  | "anthropic"
  | "deterministic";

export interface DraftRebuttalOptions {
  providerOverride?: RequestedAiProvider;
  byokApiKey?: string;
}

function resolveProviderAndKey(options: DraftRebuttalOptions): {
  provider: "gemini" | "openai" | "anthropic" | "deterministic";
  apiKey: string | null;
} {
  const envPref = (
    process.env.DISPUTEGUARD_AI_PROVIDER?.trim().toLowerCase() ?? "auto"
  ) as RequestedAiProvider;
  const preferred =
    options.providerOverride && options.providerOverride !== "auto"
      ? options.providerOverride
      : envPref;

  const byok = options.byokApiKey?.trim() || "";
  const geminiKey =
    preferred === "gemini" && byok
      ? byok
      : process.env.GEMINI_API_KEY?.trim() || "";
  const openaiKey =
    preferred === "openai" && byok
      ? byok
      : process.env.OPENAI_API_KEY?.trim() || "";
  const anthropicKey =
    preferred === "anthropic" && byok
      ? byok
      : process.env.ANTHROPIC_API_KEY?.trim() || "";

  if (preferred === "deterministic") {
    return { provider: "deterministic", apiKey: null };
  }
  if (preferred === "gemini") {
    return geminiKey
      ? { provider: "gemini", apiKey: geminiKey }
      : { provider: "deterministic", apiKey: null };
  }
  if (preferred === "openai") {
    return openaiKey
      ? { provider: "openai", apiKey: openaiKey }
      : { provider: "deterministic", apiKey: null };
  }
  if (preferred === "anthropic") {
    return anthropicKey
      ? { provider: "anthropic", apiKey: anthropicKey }
      : { provider: "deterministic", apiKey: null };
  }

  if (geminiKey || (byok && byok.startsWith("AIza"))) {
    return {
      provider: "gemini",
      apiKey: byok.startsWith("AIza") ? byok : geminiKey,
    };
  }
  if (openaiKey || (byok && byok.startsWith("sk-") && !byok.startsWith("sk-ant-"))) {
    return {
      provider: "openai",
      apiKey:
        byok.startsWith("sk-") && !byok.startsWith("sk-ant-") ? byok : openaiKey,
    };
  }
  if (anthropicKey || (byok && byok.startsWith("sk-ant-"))) {
    return {
      provider: "anthropic",
      apiKey: byok.startsWith("sk-ant-") ? byok : anthropicKey,
    };
  }

  return { provider: "deterministic", apiKey: null };
}

function buildPromptContext(
  disputeCase: DisputeCase,
  assessment: CaseEvidenceAssessment,
  ev: EvCalculationResult
): string {
  return JSON.stringify(
    {
      caseRef: disputeCase.caseRef,
      network: disputeCase.network,
      reasonCode: disputeCase.reasonCode,
      disputedAmount: formatCents(
        disputeCase.disputedAmountCents,
        disputeCase.currency
      ),
      fee: formatCents(ev.feeCents, disputeCase.currency),
      netEv: formatCents(ev.netEvCents, disputeCase.currency),
      verifiedWinProbability: assessment.verifiedWinProbability,
      ce3Qualified: assessment.ce3Qualified,
      merchantDescriptor: disputeCase.merchantDescriptor,
      maskedPan: disputeCase.maskedPan,
      disputedOrderAtUtc: disputeCase.disputedOrderAtUtc,
      openedAtUtc: disputeCase.openedAtUtc,
      ipAddress: disputeCase.ipAddress,
      deviceFingerprint: disputeCase.deviceFingerprint,
      shippingAddress: disputeCase.shippingAddress,
      carrierTracking: disputeCase.carrierTracking,
      deliveredAtUtc: disputeCase.deliveredAtUtc,
      termsAcceptedAtUtc: disputeCase.termsAcceptedAtUtc,
      postBillingActivityCount: disputeCase.postBillingActivityCount,
      threeDsStatus: disputeCase.threeDsStatus,
      qualifyingPriorOrders: assessment.priorOrderEvaluations
        .filter((o) => o.qualifiesForCe3)
        .map((o) => ({
          orderRef: o.orderRef,
          settledAtUtc: o.settledAtUtc,
          daysBeforeDispute: o.daysBeforeDispute,
          matchedIdentifiers: o.matchedIdentifiers,
        })),
      gates: assessment.gates.map((g) => ({
        label: g.label,
        passed: g.passed,
        detail: g.detail,
      })),
      rawLogsExcerpt: disputeCase.rawLogs.slice(0, 4000),
    },
    null,
    2
  );
}

const SYSTEM_INSTRUCTION =
  "You are a card-network chargeback representment specialist. Return ONLY valid JSON with keys: headline, narrative, evidenceBulletPoints (array of 2 to 8 strings). Cite ONLY exact IP addresses, order references, tracking IDs, and UTC timestamps present in the provided JSON payload. Never invent or alter any identifier, never include em-dashes, and keep prose factual and bank-ready.";

function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate);
}

async function callGemini(
  apiKey: string,
  prompt: string
): Promise<{ text: string; model: string }> {
  const model = "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    throw new Error(`Gemini HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Empty Gemini response");
  return { text, model };
}

async function callOpenAi(
  apiKey: string,
  prompt: string
): Promise<{ text: string; model: string }> {
  const model = "gpt-4o-mini";
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_INSTRUCTION },
        { role: "user", content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    throw new Error(`OpenAI HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("Empty OpenAI response");
  return { text, model };
}

async function callAnthropic(
  apiKey: string,
  prompt: string
): Promise<{ text: string; model: string }> {
  const model = "claude-3-5-haiku-latest";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 1500,
      temperature: 0.1,
      system: SYSTEM_INSTRUCTION,
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    throw new Error(`Anthropic HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    content?: Array<{ text?: string }>;
  };
  const text = data.content?.[0]?.text;
  if (!text) throw new Error("Empty Anthropic response");
  return { text, model };
}

export async function generateGroundedRebuttal(
  disputeCase: DisputeCase,
  assessment: CaseEvidenceAssessment,
  ev: EvCalculationResult,
  options: DraftRebuttalOptions = {}
): Promise<{
  draft: RebuttalDraft;
  fallbackUsed: boolean;
  fallbackReason: string | null;
}> {
  const { provider, apiKey } = resolveProviderAndKey(options);
  if (provider === "deterministic" || !apiKey) {
    return {
      draft: buildDeterministicRebuttal(disputeCase, assessment, ev),
      fallbackUsed: false,
      fallbackReason: null,
    };
  }

  const prompt = `Draft a concise acquiring-bank representment rebuttal strictly from these verified dispute facts:\n${buildPromptContext(
    disputeCase,
    assessment,
    ev
  )}`;

  try {
    let raw: { text: string; model: string };
    if (provider === "gemini") {
      raw = await callGemini(apiKey, prompt);
    } else if (provider === "openai") {
      raw = await callOpenAi(apiKey, prompt);
    } else {
      raw = await callAnthropic(apiKey, prompt);
    }

    const parsedJson = extractJsonObject(raw.text);
    const validated = LlmRebuttalOutputSchema.parse(parsedJson);

    const verifiedDraft = verifyAndSanitizeRebuttal(disputeCase, {
      mode: "ai",
      provider: `${provider}:${raw.model}`,
      headline: validated.headline,
      narrative: validated.narrative,
      evidenceBulletPoints: validated.evidenceBulletPoints,
    });

    return {
      draft: verifiedDraft,
      fallbackUsed: false,
      fallbackReason: null,
    };
  } catch (err) {
    const fallback = buildDeterministicRebuttal(disputeCase, assessment, ev);
    const reason =
      err instanceof Error ? err.message : "LLM provider call failed";
    return {
      draft: fallback,
      fallbackUsed: true,
      fallbackReason: reason,
    };
  }
}

export function getAvailableAiCapabilities(): {
  hasServerGemini: boolean;
  hasServerOpenAi: boolean;
  hasServerAnthropic: boolean;
  defaultMode: string;
} {
  const hasServerGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasServerOpenAi = Boolean(process.env.OPENAI_API_KEY?.trim());
  const hasServerAnthropic = Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  const defaultMode = hasServerGemini
    ? "gemini"
    : hasServerOpenAi
      ? "openai"
      : hasServerAnthropic
        ? "anthropic"
        : "deterministic";
  return {
    hasServerGemini,
    hasServerOpenAi,
    hasServerAnthropic,
    defaultMode,
  };
}
