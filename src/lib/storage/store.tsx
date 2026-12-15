"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createSeedWorkspace } from "../data/seed";
import {
  CaseEvidenceAssessment,
  evaluateCaseEvidence,
} from "../domain/ce3-verifier";
import {
  calculateRepresentmentEv,
  computeSlaStatus,
  deriveTriageRecommendation,
  EvCalculationResult,
  getEffectiveFeeCents,
  SlaStatus,
  TriageRecommendation,
} from "../domain/ev-engine";
import { assertNoPciLeak } from "../domain/pci-guard";
import { buildDossierExportText } from "../domain/rebuttal";
import {
  getOrCreateLocalWorkspaceId,
  loadWorkspaceFromLocal,
  saveWorkspaceToLocal,
} from "./local-store";
import {
  DisputeCase,
  DisputeGuardWorkspace,
  OutboxMessage,
  PolicyConfig,
  RebuttalDraft,
} from "./types";

export interface CaseEvaluationBundle {
  disputeCase: DisputeCase;
  assessment: CaseEvidenceAssessment;
  ev: EvCalculationResult;
  sla: SlaStatus;
  recommendation: TriageRecommendation;
}

export interface ToastNotice {
  id: string;
  tone: "info" | "success" | "warning" | "error";
  title: string;
  detail?: string;
}

export type AiProviderChoice =
  | "auto"
  | "gemini"
  | "openai"
  | "anthropic"
  | "deterministic";

interface WorkspaceContextValue {
  workspace: DisputeGuardWorkspace;
  workspaceId: string;
  persistenceMode: "supabase" | "local" | "syncing";
  activeCase: DisputeCase;
  evaluatedCases: CaseEvaluationBundle[];
  activeEvaluation: CaseEvaluationBundle;
  aiProvider: AiProviderChoice;
  byokKey: string;
  setAiSettings: (provider: AiProviderChoice, apiKey: string) => void;
  setActiveCaseId: (caseId: string) => void;
  updatePolicy: (patch: Partial<PolicyConfig>) => void;
  toggleMaskPii: () => void;
  attachLogsToCase: (caseId: string, rawLogs: string) => { ok: boolean; error?: string };
  importCases: (cases: DisputeCase[]) => { ok: boolean; error?: string };
  addManualDisputeCase: (disputeCase: DisputeCase) => { ok: boolean; error?: string };
  applyRebuttalDraft: (caseId: string, draft: RebuttalDraft) => void;
  recordFinanceDecision: (
    caseId: string,
    decision: "contest" | "concede",
    signedBy: string,
    note: string
  ) => Promise<void>;
  unlockFinanceDecision: (caseId: string) => Promise<void>;
  dispatchOutboxItem: (outboxId: string) => Promise<void>;
  resetWorkspace: () => Promise<void>;
  toasts: ToastNotice[];
  pushToast: (notice: Omit<ToastNotice, "id">) => void;
  dismissToast: (id: string) => void;
  busyLabel: string | null;
  setBusyLabel: (label: string | null) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const AI_PROVIDER_KEY = "disputeguard.aiProvider";
const BYOK_SESSION_KEY = "disputeguard.byokKey";

async function sha256BrowserHex(input: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Fallback deterministic hash if SubtleCrypto is unavailable
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv1a_${(h >>> 0).toString(16).padStart(16, "0")}`;
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [workspace, setWorkspace] = useState<DisputeGuardWorkspace>(() =>
    createSeedWorkspace()
  );
  const [workspaceId, setWorkspaceId] = useState<string>("default");
  const [persistenceMode, setPersistenceMode] = useState<
    "supabase" | "local" | "syncing"
  >("local");
  const [aiProvider, setAiProvider] = useState<AiProviderChoice>("auto");
  const [byokKey, setByokKey] = useState<string>("");
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [clockIso, setClockIso] = useState<string>(() =>
    new Date().toISOString()
  );
  const initializedRef = useRef(false);

  const pushToast = useCallback((notice: Omit<ToastNotice, "id">) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { ...notice, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Refresh live SLA countdown once every 30s
  useEffect(() => {
    const timer = setInterval(() => {
      setClockIso(new Date().toISOString());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // Hydrate from localStorage + Supabase on mount
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    let cancelled = false;
    async function hydrateWorkspace() {
      const wsId = getOrCreateLocalWorkspaceId();
      const localWs = loadWorkspaceFromLocal();
      const savedProvider = window.sessionStorage.getItem(AI_PROVIDER_KEY);
      const savedByok = window.sessionStorage.getItem(BYOK_SESSION_KEY);

      if (cancelled) return;
      setWorkspaceId(wsId);
      setWorkspace(localWs);

      if (
        savedProvider === "auto" ||
        savedProvider === "gemini" ||
        savedProvider === "openai" ||
        savedProvider === "anthropic" ||
        savedProvider === "deterministic"
      ) {
        setAiProvider(savedProvider);
      }
      if (savedByok) setByokKey(savedByok);

      try {
        const res = await fetch(`/api/workspace?workspaceId=${encodeURIComponent(wsId)}`);
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!data?.workspace || cancelled) return;
        if (data.source === "supabase") {
          setPersistenceMode("supabase");
          setWorkspace(data.workspace);
          saveWorkspaceToLocal(data.workspace);
        } else {
          setPersistenceMode("local");
        }
      } catch {
        if (!cancelled) setPersistenceMode("local");
      }
    }

    void hydrateWorkspace();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistWorkspace = useCallback(
    async (nextWs: DisputeGuardWorkspace, wsIdOverride?: string) => {
      setWorkspace(nextWs);
      saveWorkspaceToLocal(nextWs);

      const targetId = wsIdOverride ?? workspaceId;
      try {
        setPersistenceMode("syncing");
        const res = await fetch("/api/workspace", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId: targetId,
            workspace: nextWs,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          setPersistenceMode(data.source === "supabase" ? "supabase" : "local");
        } else {
          setPersistenceMode("local");
        }
      } catch {
        setPersistenceMode("local");
      }
    },
    [workspaceId]
  );

  const setAiSettings = useCallback(
    (provider: AiProviderChoice, apiKey: string) => {
      setAiProvider(provider);
      setByokKey(apiKey.trim());
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(AI_PROVIDER_KEY, provider);
        if (apiKey.trim()) {
          window.sessionStorage.setItem(BYOK_SESSION_KEY, apiKey.trim());
        } else {
          window.sessionStorage.removeItem(BYOK_SESSION_KEY);
        }
      }
      pushToast({
        tone: "success",
        title: "AI provider settings updated",
        detail: `Active mode: ${provider}. API key stays in session memory only.`,
      });
    },
    [pushToast]
  );

  const evaluatedCases = useMemo<CaseEvaluationBundle[]>(() => {
    return workspace.cases.map((disputeCase) => {
      const assessment = evaluateCaseEvidence(disputeCase, workspace.policy);
      const ev = calculateRepresentmentEv({
        disputedAmountCents: disputeCase.disputedAmountCents,
        feeCents: getEffectiveFeeCents(disputeCase, workspace.policy),
        cogRecoveryCents: disputeCase.cogRecoveryCents,
        winProbability: assessment.verifiedWinProbability,
        feeMode: workspace.policy.feeMode,
      });
      const sla = computeSlaStatus(
        disputeCase.deadlineUtc,
        workspace.policy,
        clockIso
      );
      const recommendation = deriveTriageRecommendation({
        sla,
        ev,
        mandatoryGatesPassed: assessment.mandatoryPassed,
        autoFlagNegativeEv: workspace.policy.autoFlagNegativeEv,
      });
      return { disputeCase, assessment, ev, sla, recommendation };
    });
  }, [workspace.cases, workspace.policy, clockIso]);

  const activeCase = useMemo(() => {
    return (
      workspace.cases.find((c) => c.id === workspace.activeCaseId) ??
      workspace.cases[0]
    );
  }, [workspace.cases, workspace.activeCaseId]);

  const activeEvaluation = useMemo(() => {
    return (
      evaluatedCases.find((e) => e.disputeCase.id === activeCase.id) ??
      evaluatedCases[0]
    );
  }, [evaluatedCases, activeCase.id]);

  const setActiveCaseId = useCallback(
    (caseId: string) => {
      if (caseId === workspace.activeCaseId) return;
      const next: DisputeGuardWorkspace = {
        ...workspace,
        activeCaseId: caseId,
      };
      setWorkspace(next);
      saveWorkspaceToLocal(next);
      void fetch("/api/workspace", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, activeCaseId: caseId }),
      }).catch(() => {
        // Local storage already updated
      });
    },
    [workspace, workspaceId]
  );

  const updatePolicy = useCallback(
    (patch: Partial<PolicyConfig>) => {
      const nextPolicy = { ...workspace.policy, ...patch };
      const now = new Date().toISOString();
      const next: DisputeGuardWorkspace = {
        ...workspace,
        policy: nextPolicy,
        auditLog: [
          {
            id: `audit-${Date.now()}`,
            timestamp: now,
            actor: "FinOps Policy Admin",
            action: "POLICY_UPDATED",
            targetId: null,
            detail: `Updated feeMode=${nextPolicy.feeMode}, defaultFee=${nextPolicy.defaultFeeCents}c, requireDeviceOrIp=${nextPolicy.requireDeviceOrIpForCe3}.`,
          },
          ...workspace.auditLog.slice(0, 199),
        ],
      };
      void persistWorkspace(next);
      pushToast({
        tone: "success",
        title: "Network policy updated",
        detail: "EV break-even and CE 3.0 gates recalculated across all cases.",
      });
    },
    [workspace, persistWorkspace, pushToast]
  );

  const toggleMaskPii = useCallback(() => {
    const next: DisputeGuardWorkspace = {
      ...workspace,
      maskPii: !workspace.maskPii,
    };
    void persistWorkspace(next);
  }, [workspace, persistWorkspace]);

  const attachLogsToCase = useCallback(
    (caseId: string, rawLogs: string): { ok: boolean; error?: string } => {
      const targetCase = workspace.cases.find((c) => c.id === caseId);
      if (targetCase?.financeSignoff) {
        const msg =
          "Dossier is locked by Finance sign-off. Unlock for re-evaluation before editing logs.";
        pushToast({ tone: "warning", title: "Dossier locked", detail: msg });
        return { ok: false, error: msg };
      }

      try {
        assertNoPciLeak(rawLogs, "attached log bundle");
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "PCI safety check failed.";
        pushToast({ tone: "error", title: "PCI guard blocked intake", detail: msg });
        return { ok: false, error: msg };
      }

      const wasTruncated = rawLogs.length > 25000;
      const capped = rawLogs.slice(0, 25000);
      const now = new Date().toISOString();
      const nextCases = workspace.cases.map((c) =>
        c.id === caseId
          ? { ...c, rawLogs: capped, rebuttalDraft: null }
          : c
      );
      const target = nextCases.find((c) => c.id === caseId);
      const next: DisputeGuardWorkspace = {
        ...workspace,
        cases: nextCases,
        auditLog: [
          {
            id: `audit-${Date.now()}`,
            timestamp: now,
            actor: "Forensic Analyst",
            action: "LOGS_ATTACHED",
            targetId: caseId,
            detail: `Attached ${capped.length} log characters to ${target?.caseRef ?? caseId}; cleared stale rebuttal draft for re-verification.`,
          },
          ...workspace.auditLog.slice(0, 199),
        ],
      };
      void persistWorkspace(next);
      pushToast({
        tone: wasTruncated ? "warning" : "success",
        title: "Forensic logs indexed",
        detail: wasTruncated
          ? `Log text exceeded 25,000 characters and was truncated for ${target?.caseRef ?? caseId}. Recompile rebuttal to verify citations.`
          : `Attached ${capped.length} characters to ${target?.caseRef ?? caseId}. Previous rebuttal draft cleared for re-verification.`,
      });
      return { ok: true };
    },
    [workspace, persistWorkspace, pushToast]
  );

  const addManualDisputeCase = useCallback(
    (disputeCase: DisputeCase): { ok: boolean; error?: string } => {
      try {
        assertNoPciLeak(disputeCase.rawLogs, `case ${disputeCase.caseRef}`);
        assertNoPciLeak(disputeCase.maskedPan, `case ${disputeCase.caseRef} card`);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "PCI safety check failed.";
        pushToast({ tone: "error", title: "PCI guard blocked intake", detail: msg });
        return { ok: false, error: msg };
      }

      const now = new Date().toISOString();
      const next: DisputeGuardWorkspace = {
        ...workspace,
        activeCaseId: disputeCase.id,
        cases: [disputeCase, ...workspace.cases].slice(0, 200),
        auditLog: [
          {
            id: `audit-${Date.now()}`,
            timestamp: now,
            actor: "Forensic Analyst",
            action: "CASE_CREATED",
            targetId: disputeCase.id,
            detail: `Created dispute ${disputeCase.caseRef} (${disputeCase.network} ${disputeCase.reasonCode}).`,
          },
          ...workspace.auditLog.slice(0, 199),
        ],
      };
      void persistWorkspace(next);
      pushToast({
        tone: "success",
        title: `Case ${disputeCase.caseRef} created`,
        detail: "Evaluated EV and reason-code gates immediately.",
      });
      return { ok: true };
    },
    [workspace, persistWorkspace, pushToast]
  );

  const importCases = useCallback(
    (incoming: DisputeCase[]): { ok: boolean; error?: string } => {
      try {
        for (const c of incoming) {
          assertNoPciLeak(c.rawLogs, `case ${c.caseRef}`);
          assertNoPciLeak(c.maskedPan, `case ${c.caseRef} card`);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "PCI safety check failed.";
        pushToast({ tone: "error", title: "PCI guard blocked upload", detail: msg });
        return { ok: false, error: msg };
      }

      const existingIds = new Set(incoming.map((c) => c.id));
      const merged = [
        ...incoming,
        ...workspace.cases.filter((c) => !existingIds.has(c.id)),
      ].slice(0, 200);

      const now = new Date().toISOString();
      const next: DisputeGuardWorkspace = {
        ...workspace,
        activeCaseId: incoming[0]?.id ?? workspace.activeCaseId,
        cases: merged,
        auditLog: [
          {
            id: `audit-${Date.now()}`,
            timestamp: now,
            actor: "Intake Parser",
            action: "BATCH_IMPORTED",
            targetId: incoming[0]?.id ?? null,
            detail: `Imported ${incoming.length} dispute case(s) with PCI verification.`,
          },
          ...workspace.auditLog.slice(0, 199),
        ],
      };
      void persistWorkspace(next);
      pushToast({
        tone: "success",
        title: "Dispute batch imported",
        detail: `Loaded ${incoming.length} case(s) and selected ${incoming[0]?.caseRef}.`,
      });
      return { ok: true };
    },
    [workspace, persistWorkspace, pushToast]
  );

  const applyRebuttalDraft = useCallback(
    (caseId: string, draft: RebuttalDraft) => {
      const now = new Date().toISOString();
      const nextCases = workspace.cases.map((c) =>
        c.id === caseId ? { ...c, rebuttalDraft: draft } : c
      );
      const target = nextCases.find((c) => c.id === caseId);
      const next: DisputeGuardWorkspace = {
        ...workspace,
        cases: nextCases,
        auditLog: [
          {
            id: `audit-${Date.now()}`,
            timestamp: now,
            actor: draft.mode === "ai" ? `AI (${draft.provider})` : "Deterministic Compiler",
            action: "REBUTTAL_COMPILED",
            targetId: caseId,
            detail: `Verified ${draft.verifiedTokens.length} log citation(s), stripped ${draft.unverifiedClaimsStripped.length} unverified reference(s) for ${target?.caseRef ?? caseId}.`,
          },
          ...workspace.auditLog.slice(0, 199),
        ],
      };
      void persistWorkspace(next);
    },
    [workspace, persistWorkspace]
  );

  const recordFinanceDecision = useCallback(
    async (
      caseId: string,
      decision: "contest" | "concede",
      signedBy: string,
      note: string
    ) => {
      const bundle = evaluatedCases.find((e) => e.disputeCase.id === caseId);
      if (!bundle) return;

      if (decision === "contest" && bundle.sla.bucket === "EXPIRED") {
        pushToast({
          tone: "error",
          title: "Evidence window closed",
          detail: `${bundle.disputeCase.caseRef} SLA deadline has expired. Contesting is disabled; record a concession or audit note instead.`,
        });
        return;
      }

      const now = new Date().toISOString();
      const dossierText = buildDossierExportText(
        bundle.disputeCase,
        bundle.assessment,
        bundle.ev
      );
      const dossierSha256 = await sha256BrowserHex(dossierText);

      const nextCases = workspace.cases.map((c) => {
        if (c.id !== caseId) return c;
        return {
          ...c,
          status: decision === "contest" ? ("contested" as const) : ("conceded" as const),
          decision,
          financeSignoff: {
            decision,
            signedBy: signedBy.trim() || "Finance Controller",
            signedAtUtc: now,
            note: note.trim(),
            dossierSha256,
          },
        };
      });

      const outboxEntry: OutboxMessage = {
        id: `outbox-${Date.now()}`,
        channel: decision === "contest" ? "processor_api" : "slack",
        recipient:
          decision === "contest"
            ? `${bundle.disputeCase.network} Representment Queue`
            : "#finops-disputes",
        subject:
          decision === "contest"
            ? `Representment Locked: ${bundle.disputeCase.caseRef} (SHA-256 ${dossierSha256.slice(0, 12)})`
            : `Negative-EV Conceded: ${bundle.disputeCase.caseRef} (Saved fee exposure)`,
        body:
          decision === "contest"
            ? `Signed by ${signedBy.trim() || "Finance Controller"}. Verified win rate ${(bundle.ev.winProbability * 100).toFixed(0)}%, Net EV $${(bundle.ev.netEvCents / 100).toFixed(2)}.`
            : `Conceded early per Finance gate. Avoided negative EV challenge ($${(bundle.ev.netEvCents / 100).toFixed(2)}). Note: ${note.trim() || "Below break-even"}.`,
        status: "queued",
        createdAt: now,
        dispatchedAt: null,
      };

      const next: DisputeGuardWorkspace = {
        ...workspace,
        cases: nextCases,
        auditLog: [
          {
            id: `audit-${Date.now()}`,
            timestamp: now,
            actor: signedBy.trim() || "Finance Controller",
            action:
              decision === "contest"
                ? "DOSSIER_CONTEST_LOCKED"
                : "DISPUTE_CONCEDED_NEGATIVE_EV",
            targetId: caseId,
            detail: `${bundle.disputeCase.caseRef} signed as ${decision.toUpperCase()} (SHA-256 ${dossierSha256.slice(0, 12)}).`,
          },
          ...workspace.auditLog.slice(0, 199),
        ],
        outbox: [outboxEntry, ...workspace.outbox.slice(0, 99)],
      };

      await persistWorkspace(next);
      pushToast({
        tone: decision === "contest" ? "success" : "warning",
        title:
          decision === "contest"
            ? `Dossier locked for ${bundle.disputeCase.caseRef}`
            : `Dispute ${bundle.disputeCase.caseRef} conceded`,
        detail: `Recorded in audit log & outbox (${dossierSha256.slice(0, 12)}).`,
      });
    },
    [evaluatedCases, workspace, persistWorkspace, pushToast]
  );

  const unlockFinanceDecision = useCallback(
    async (caseId: string) => {
      const target = workspace.cases.find((c) => c.id === caseId);
      if (!target || !target.financeSignoff) return;

      const now = new Date().toISOString();
      const next: DisputeGuardWorkspace = {
        ...workspace,
        cases: workspace.cases.map((c) =>
          c.id === caseId
            ? { ...c, status: "open", decision: "pending", financeSignoff: null }
            : c
        ),
        auditLog: [
          {
            id: `audit-${Date.now()}`,
            timestamp: now,
            actor: "Finance Controller",
            action: "DOSSIER_UNLOCKED_FOR_REVIEW",
            targetId: caseId,
            detail: `Unlocked ${target.caseRef} for evidence re-evaluation (previous SHA-256 ${target.financeSignoff.dossierSha256.slice(0, 12)}).`,
          },
          ...workspace.auditLog.slice(0, 199),
        ],
      };
      await persistWorkspace(next);
      pushToast({
        tone: "info",
        title: `Unlocked ${target.caseRef}`,
        detail: "Logs and rebuttal drafting are re-enabled; audit event recorded.",
      });
    },
    [workspace, persistWorkspace, pushToast]
  );

  const dispatchOutboxItem = useCallback(
    async (outboxId: string) => {
      const target = workspace.outbox.find((m) => m.id === outboxId);
      if (!target) return;

      setBusyLabel("Dispatching outbox notification...");
      try {
        const res = await fetch("/api/webhooks/dispatch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: workspace.policy.webhookUrl.trim() || undefined,
            eventType: target.channel,
            subject: target.subject,
            body: target.body,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Webhook dispatch failed.");
        }

        const now = data.dispatchedAt ?? new Date().toISOString();
        const next: DisputeGuardWorkspace = {
          ...workspace,
          outbox: workspace.outbox.map((m) =>
            m.id === outboxId
              ? { ...m, status: "dispatched", dispatchedAt: now }
              : m
          ),
          auditLog: [
            {
              id: `audit-${Date.now()}`,
              timestamp: now,
              actor: "Outbox Dispatcher",
              action: data.simulated
                ? "OUTBOX_ACKNOWLEDGED"
                : "WEBHOOK_DISPATCHED",
              targetId: outboxId,
              detail: data.detail || `Delivered '${target.subject}'.`,
            },
            ...workspace.auditLog.slice(0, 199),
          ],
        };
        await persistWorkspace(next);
        pushToast({
          tone: "success",
          title: data.simulated ? "Outbox recorded" : "Webhook delivered",
          detail: data.detail || target.subject,
        });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to dispatch webhook.";
        pushToast({
          tone: "error",
          title: "Outbox dispatch blocked",
          detail: msg,
        });
      } finally {
        setBusyLabel(null);
      }
    },
    [workspace, persistWorkspace, pushToast]
  );

  const resetWorkspace = useCallback(async () => {
    setBusyLabel("Resetting workspace to clean seed...");
    try {
      const res = await fetch(
        `/api/workspace?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        const data = await res.json();
        setWorkspace(data.workspace);
        saveWorkspaceToLocal(data.workspace);
        setPersistenceMode(data.source === "supabase" ? "supabase" : "local");
      } else {
        const seed = createSeedWorkspace();
        setWorkspace(seed);
        saveWorkspaceToLocal(seed);
      }
      pushToast({
        tone: "info",
        title: "Workspace reset",
        detail: "Restored 6 baseline Visa and Mastercard disputes.",
      });
    } finally {
      setBusyLabel(null);
    }
  }, [workspaceId, pushToast]);

  const value: WorkspaceContextValue = {
    workspace,
    workspaceId,
    persistenceMode,
    activeCase,
    evaluatedCases,
    activeEvaluation,
    aiProvider,
    byokKey,
    setAiSettings,
    setActiveCaseId,
    updatePolicy,
    toggleMaskPii,
    attachLogsToCase,
    importCases,
    addManualDisputeCase,
    applyRebuttalDraft,
    recordFinanceDecision,
    unlockFinanceDecision,
    dispatchOutboxItem,
    resetWorkspace,
    toasts,
    pushToast,
    dismissToast,
    busyLabel,
    setBusyLabel,
  };

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used inside WorkspaceProvider.");
  }
  return ctx;
}
