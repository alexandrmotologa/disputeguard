"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  Clock,
  FileUp,
  Lock,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  calculateRepresentmentEv,
  formatCents,
  getEffectiveFeeCents,
} from "@/lib/domain/ev-engine";
import { parseDisputeUpload } from "@/lib/domain/log-parser";
import { maskEmailAddress } from "@/lib/domain/pci-guard";
import { useWorkspace } from "@/lib/storage/store";
import { AuditOutbox } from "@/components/shared/AuditOutbox";
import {
  HitlBadge,
  RecommendationBadge,
  SlaBadge,
} from "@/components/shared/HitlBadge";

type QueueFilter = "all" | "open" | "negative_ev" | "ce3_ready";

export default function CommandCenterPage() {
  const {
    workspace,
    evaluatedCases,
    activeEvaluation,
    setActiveCaseId,
    importCases,
    attachLogsToCase,
    recordFinanceDecision,
    pushToast,
    setBusyLabel,
    busyLabel,
  } = useWorkspace();

  const [filter, setFilter] = useState<QueueFilter>("all");
  const [simulatedWinProb, setSimulatedWinProb] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const sortedCases = useMemo(() => {
    const filtered = evaluatedCases.filter((item) => {
      if (filter === "open") return item.disputeCase.status === "open";
      if (filter === "negative_ev") return !item.ev.isPositiveEv;
      if (filter === "ce3_ready") return item.assessment.ce3Qualified;
      return true;
    });
    return [...filtered].sort((a, b) => {
      const aExp = a.sla.bucket === "EXPIRED" ? 1 : 0;
      const bExp = b.sla.bucket === "EXPIRED" ? 1 : 0;
      if (aExp !== bExp) return aExp - bExp;
      return a.sla.remainingMs - b.sla.remainingMs;
    });
  }, [evaluatedCases, filter]);

  const metrics = useMemo(() => {
    let openExposureCents = 0;
    let recoverableEvCents = 0;
    let projectedNegEvSavingsCents = 0;
    let realizedConcededSavingsCents = 0;
    let criticalCount = 0;

    for (const item of evaluatedCases) {
      if (item.disputeCase.status === "open") {
        openExposureCents += item.disputeCase.disputedAmountCents;
        if (!item.ev.isPositiveEv) {
          projectedNegEvSavingsCents += item.ev.concedeSavingsCents;
        }
      }
      if (item.ev.isPositiveEv && item.disputeCase.decision !== "concede") {
        recoverableEvCents += item.ev.netEvCents;
      }
      if (item.disputeCase.decision === "concede" || item.disputeCase.status === "conceded") {
        realizedConcededSavingsCents += item.ev.concedeSavingsCents;
      }
      if (item.sla.bucket === "CRITICAL") {
        criticalCount += 1;
      }
    }

    return {
      openExposureCents,
      recoverableEvCents,
      projectedNegEvSavingsCents,
      realizedConcededSavingsCents,
      criticalCount,
    };
  }, [evaluatedCases]);

  const active = activeEvaluation;
  const activeWinProb =
    simulatedWinProb !== null
      ? simulatedWinProb
      : active.ev.winProbability;

  const liveEv = useMemo(() => {
    return calculateRepresentmentEv({
      disputedAmountCents: active.disputeCase.disputedAmountCents,
      feeCents: getEffectiveFeeCents(active.disputeCase, workspace.policy),
      cogRecoveryCents: active.disputeCase.cogRecoveryCents,
      winProbability: activeWinProb,
      feeMode: workspace.policy.feeMode,
    });
  }, [active.disputeCase, workspace.policy, activeWinProb]);

  const handleFileUpload = async (file: File) => {
    setBusyLabel(`Parsing ${file.name}...`);
    try {
      const text = await file.text();
      const parsed = parseDisputeUpload(
        file.name,
        text,
        workspace.policy.defaultFeeCents
      );
      if (parsed.kind === "cases" && parsed.cases) {
        importCases(parsed.cases);
      } else if (parsed.rawLogText) {
        attachLogsToCase(active.disputeCase.id, parsed.rawLogText);
      }
    } catch (err) {
      pushToast({
        tone: "error",
        title: "Intake rejected",
        detail:
          err instanceof Error ? err.message : "Unable to parse uploaded file.",
      });
    } finally {
      setBusyLabel(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const displayEmail = workspace.maskPii
    ? maskEmailAddress(active.disputeCase.customerEmail)
    : active.disputeCase.customerEmail;

  const breakEvenPct = Math.round(liveEv.breakEvenWinProbability * 1000) / 10;
  const winProbPct = Math.round(activeWinProb * 100);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-[#1F2937] pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-[clamp(1.375rem,2.2vw,1.875rem)] font-bold tracking-tight text-[#F1F5F9]">
            Disputes Command Center
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#94A3B8]">
            <span>
              Open Exposure:{" "}
              <strong className="font-mono-tabular text-[#F1F5F9]">
                {formatCents(metrics.openExposureCents)}
              </strong>
            </span>
            <span>
              Positive Net EV:{" "}
              <strong className="font-mono-tabular text-[#34D399]">
                {formatCents(metrics.recoverableEvCents)}
              </strong>
            </span>
            <span>
              Projected Neg-EV Savings:{" "}
              <strong className="font-mono-tabular text-[#FBBF24]">
                {formatCents(metrics.projectedNegEvSavingsCents)}
              </strong>
            </span>
            <span>
              Realized Conceded Savings:{" "}
              <strong className="font-mono-tabular text-[#CBD5E1]">
                {formatCents(metrics.realizedConcededSavingsCents)}
              </strong>
            </span>
            <span>
              Critical SLA (&lt;{workspace.policy.slaCriticalHours}h):{" "}
              <strong className="font-mono-tabular text-[#F87171]">
                {metrics.criticalCount}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.csv,.txt,.md"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFileUpload(file);
            }}
          />
          <button
            type="button"
            disabled={Boolean(busyLabel)}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#334155] bg-[#111827] px-3 py-2 text-xs font-medium text-[#F1F5F9] hover:border-[#38BDF8] hover:text-[#38BDF8] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileUp className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>Upload Logs / CSV</span>
          </button>
          <Link
            href="/workbench"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#38BDF8]/40 bg-[#38BDF8] px-3.5 py-2 text-xs font-semibold text-[#0B1120] hover:bg-[#7DD3FC] whitespace-nowrap shrink-0"
          >
            <span>Open Workbench</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          </Link>
        </div>
      </div>

      {/* Inbox-to-Forensic Split View */}
      <section
        aria-label="Inbox to forensic split view"
        className="grid grid-cols-1 gap-4 lg:grid-cols-[380px_minmax(0,1fr)] xl:grid-cols-[410px_minmax(0,1fr)]"
      >
        {/* Left Pane: Urgent SLA Queue */}
        <div className="flex flex-col rounded-lg border border-[#1F2937] bg-[#111827] min-w-0">
          <div className="border-b border-[#1F2937] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#38BDF8]" strokeWidth={1.75} />
                <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
                  Urgent SLA Queue
                </h2>
              </div>
              <span className="font-mono-tabular text-xs text-[#94A3B8] whitespace-nowrap shrink-0">
                {sortedCases.length} cases
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "open", label: "Open" },
                  { id: "negative_ev", label: "Negative EV" },
                  { id: "ce3_ready", label: "CE 3.0 Ready" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    filter === tab.id
                      ? "border-[#38BDF8]/60 bg-[#38BDF8]/15 text-[#7DD3FC]"
                      : "border-[#1F2937] bg-[#0B1120] text-[#94A3B8] hover:text-[#F1F5F9]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <ul className="divide-y divide-[#1F2937] max-h-[640px] overflow-y-auto">
            {sortedCases.length === 0 ? (
              <li className="p-6 text-center text-xs text-[#94A3B8]">
                No disputes match the selected filter.
              </li>
            ) : (
              sortedCases.map((item) => {
                const isSelected = item.disputeCase.id === active.disputeCase.id;
                return (
                  <li key={item.disputeCase.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSimulatedWinProb(null);
                        setActiveCaseId(item.disputeCase.id);
                      }}
                      className={`w-full text-left p-3.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#38BDF8] ${
                        isSelected
                          ? "bg-[#0F172A] ring-1 ring-inset ring-[#38BDF8]/60"
                          : "hover:bg-[#0F172A]/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tabular text-xs font-semibold text-[#F1F5F9]">
                          {item.disputeCase.caseRef}
                        </span>
                        <SlaBadge
                          bucket={item.sla.bucket}
                          label={item.sla.label}
                        />
                      </div>

                      <div className="mt-1.5 flex items-baseline justify-between gap-2">
                        <span className="text-xs text-[#CBD5E1] truncate">
                          {item.disputeCase.network} {item.disputeCase.reasonCode} •{" "}
                          {item.disputeCase.customerName}
                        </span>
                        <span className="font-mono-tabular text-sm font-semibold text-[#F1F5F9] whitespace-nowrap shrink-0">
                          {formatCents(
                            item.disputeCase.disputedAmountCents,
                            item.disputeCase.currency
                          )}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <RecommendationBadge
                          recommendation={item.recommendation}
                        />
                        <span
                          className={`font-mono-tabular text-xs whitespace-nowrap shrink-0 ${
                            item.ev.isPositiveEv
                              ? "text-[#34D399]"
                              : "text-[#FBBF24]"
                          }`}
                        >
                          Net EV {formatCents(item.ev.netEvCents)}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>

        {/* Right Pane: Live EV Calculator + CE 3.0 Proof Preview */}
        <div className="flex flex-col gap-4 min-w-0">
          {/* Selected Case Header */}
          <div className="rounded-lg border border-[#1F2937] bg-[#111827] p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-bold text-[#F1F5F9] font-mono-tabular">
                    {active.disputeCase.caseRef}
                  </h2>
                  <span className="rounded border border-[#334155] bg-[#0B1120] px-2 py-0.5 text-xs font-mono-tabular text-[#38BDF8] whitespace-nowrap shrink-0">
                    {active.disputeCase.network} {active.disputeCase.reasonCode}
                  </span>
                  <HitlBadge
                    status={active.disputeCase.status}
                    decision={active.disputeCase.decision}
                  />
                </div>
                <p className="mt-1 text-xs text-[#94A3B8]">
                  {active.disputeCase.customerName} ({displayEmail}) •{" "}
                  <span className="font-mono-tabular">
                    {active.disputeCase.maskedPan}
                  </span>{" "}
                  • IP{" "}
                  <span className="font-mono-tabular text-[#CBD5E1]">
                    {active.disputeCase.ipAddress}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={
                    Boolean(busyLabel) ||
                    active.disputeCase.decision === "concede"
                  }
                  onClick={() =>
                    void recordFinanceDecision(
                      active.disputeCase.id,
                      "concede",
                      "Finance Controller",
                      "Conceded from Command Center EV triage."
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#FBBF24]/40 bg-[#FBBF24]/10 px-3 py-1.5 text-xs font-medium text-[#FDE68A] hover:bg-[#FBBF24]/20 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Concede (Save Fee)</span>
                </button>
                <button
                  type="button"
                  disabled={
                    Boolean(busyLabel) ||
                    active.sla.bucket === "EXPIRED" ||
                    active.disputeCase.decision === "contest"
                  }
                  title={
                    active.sla.bucket === "EXPIRED"
                      ? "Evidence deadline has expired"
                      : undefined
                  }
                  onClick={() =>
                    void recordFinanceDecision(
                      active.disputeCase.id,
                      "contest",
                      "Finance Controller",
                      "Contest authorized from Command Center."
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#34D399]/40 bg-[#34D399]/15 px-3 py-1.5 text-xs font-semibold text-[#6EE7B7] hover:bg-[#34D399]/25 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span>
                    {active.sla.bucket === "EXPIRED"
                      ? "Window Closed"
                      : "Contest & Lock"}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Live EV Break-Even Calculator */}
          <div className="rounded-lg border border-[#1F2937] bg-[#111827] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937] pb-3">
              <div className="flex items-center gap-2">
                <Calculator
                  className="h-4 w-4 text-[#38BDF8]"
                  strokeWidth={1.75}
                />
                <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">
                  Representment EV Break-Even Calculator
                </h3>
              </div>
              <span className="font-mono-tabular text-xs text-[#94A3B8]">
                Fee model:{" "}
                {workspace.policy.feeMode === "non_refundable_challenge_fee"
                  ? "Non-refundable challenge fee"
                  : "Refunded on win"}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded border border-[#1F2937] bg-[#0B1120] p-3">
                <p className="text-[11px] text-[#94A3B8]">Disputed Amount</p>
                <p className="mt-1 font-mono-tabular text-base font-bold text-[#F1F5F9]">
                  {formatCents(
                    liveEv.disputedAmountCents,
                    active.disputeCase.currency
                  )}
                </p>
              </div>
              <div className="rounded border border-[#1F2937] bg-[#0B1120] p-3">
                <p className="text-[11px] text-[#94A3B8]">Expected Fee + COGS</p>
                <p className="mt-1 font-mono-tabular text-base font-bold text-[#CBD5E1]">
                  {formatCents(
                    liveEv.expectedFeeCostCents + liveEv.expectedCogLossCents,
                    active.disputeCase.currency
                  )}
                </p>
              </div>
              <div className="rounded border border-[#1F2937] bg-[#0B1120] p-3">
                <p className="text-[11px] text-[#94A3B8]">Break-Even (p*)</p>
                <p className="mt-1 font-mono-tabular text-base font-bold text-[#38BDF8]">
                  {breakEvenPct.toFixed(1)}%
                </p>
              </div>
              <div className="rounded border border-[#1F2937] bg-[#0B1120] p-3">
                <p className="text-[11px] text-[#94A3B8]">Net Expected Value</p>
                <p
                  className={`mt-1 font-mono-tabular text-base font-bold ${
                    liveEv.isPositiveEv ? "text-[#34D399]" : "text-[#FBBF24]"
                  }`}
                >
                  {formatCents(liveEv.netEvCents, active.disputeCase.currency)}
                </p>
              </div>
            </div>

            {/* Interactive Win-Rate Sensitivity Control */}
            <div className="mt-4 rounded border border-[#1F2937] bg-[#0F172A] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="ev-win-prob-slider"
                    className="font-medium text-[#CBD5E1]"
                  >
                    Win Probability Stress Test ({winProbPct}% vs verified{" "}
                    {Math.round(active.assessment.verifiedWinProbability * 100)}%)
                  </label>
                  {simulatedWinProb !== null ? (
                    <span className="rounded border border-[#38BDF8]/40 bg-[#38BDF8]/15 px-2 py-0.5 text-[11px] font-medium text-[#7DD3FC] whitespace-nowrap shrink-0">
                      What-If Simulation Active
                    </span>
                  ) : null}
                </div>
                {simulatedWinProb !== null ? (
                  <button
                    type="button"
                    onClick={() => setSimulatedWinProb(null)}
                    className="text-xs font-medium text-[#38BDF8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Reset to Verified Rate
                  </button>
                ) : null}
              </div>

              <input
                id="ev-win-prob-slider"
                type="range"
                min={5}
                max={95}
                step={1}
                value={winProbPct}
                onChange={(e) => setSimulatedWinProb(Number(e.target.value) / 100)}
                className="mt-2 w-full accent-[#38BDF8] cursor-pointer"
              />

              {/* Break-Even Visual Bar */}
              <div className="mt-2">
                <div className="relative h-2.5 w-full rounded-full bg-[#1F2937]">
                  <div
                    className={`h-2.5 rounded-full transition-all ${
                      liveEv.isPositiveEv ? "bg-[#34D399]" : "bg-[#FBBF24]"
                    }`}
                    style={{ width: `${Math.min(100, Math.max(2, winProbPct))}%` }}
                  />
                  <div
                    title={`Break-even threshold: ${breakEvenPct.toFixed(1)}%`}
                    className="absolute top-[-3px] h-4 w-0.5 bg-[#F87171]"
                    style={{
                      left: `${Math.min(99, Math.max(1, breakEvenPct))}%`,
                    }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono-tabular text-[#94A3B8]">
                  <span>0%</span>
                  <span>
                    Break-even line: {breakEvenPct.toFixed(1)}%
                  </span>
                  <span>100%</span>
                </div>
              </div>

              {!liveEv.isPositiveEv ? (
                <div className="mt-3 flex items-start gap-2 rounded border border-[#FBBF24]/40 bg-[#FBBF24]/10 px-3 py-2 text-xs text-[#FDE68A]">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]"
                    strokeWidth={1.75}
                  />
                  <span>
                    Negative EV alert: contesting yields{" "}
                    <strong className="font-mono-tabular">
                      {formatCents(liveEv.netEvCents)}
                    </strong>{" "}
                    after processor fee{" "}
                    <strong className="font-mono-tabular">
                      {formatCents(liveEv.feeCents)}
                    </strong>
                    . Conceding avoids{" "}
                    <strong className="font-mono-tabular">
                      {formatCents(liveEv.concedeSavingsCents)}
                    </strong>{" "}
                    expected loss.
                  </span>
                </div>
              ) : null}
            </div>
          </div>

          {/* CE 3.0 & Reason-Code Proof Preview */}
          <div className="rounded-lg border border-[#1F2937] bg-[#111827] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937] pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck
                  className="h-4 w-4 text-[#34D399]"
                  strokeWidth={1.75}
                />
                <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">
                  CE 3.0 &amp; Reason-Code Verification ({active.assessment.passedCount}/
                  {active.assessment.totalCount} gates)
                </h3>
              </div>
              <Link
                href="/workbench"
                className="text-xs font-medium text-[#38BDF8] hover:underline whitespace-nowrap shrink-0"
              >
                Inspect Verbatim Logs
              </Link>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {active.assessment.gates.map((gate) => (
                <div
                  key={gate.id}
                  className="rounded border border-[#1F2937] bg-[#0B1120] p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#F1F5F9]">
                      {gate.label}
                    </span>
                    {gate.passed ? (
                      <span className="inline-flex items-center gap-1 font-mono-tabular text-[#34D399] whitespace-nowrap shrink-0">
                        <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        PASS
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono-tabular text-[#F87171] whitespace-nowrap shrink-0">
                        <XCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                        FAIL
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[#94A3B8] leading-relaxed">
                    {gate.detail}
                  </p>
                </div>
              ))}
            </div>

            {active.assessment.priorOrderEvaluations.length > 0 ? (
              <div className="mt-3 overflow-x-auto rounded border border-[#1F2937]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#0B1120] text-[#94A3B8]">
                    <tr>
                      <th className="px-3 py-2 font-medium">Prior Order</th>
                      <th className="px-3 py-2 font-medium">Age</th>
                      <th className="px-3 py-2 font-medium">Matched Links</th>
                      <th className="px-3 py-2 font-medium">CE 3.0 Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1F2937] bg-[#0F172A]">
                    {active.assessment.priorOrderEvaluations.map((po) => (
                      <tr key={po.orderId}>
                        <td className="px-3 py-2 font-mono-tabular text-[#F1F5F9] whitespace-nowrap">
                          {po.orderRef}
                        </td>
                        <td className="px-3 py-2 font-mono-tabular text-[#CBD5E1] whitespace-nowrap">
                          {po.daysBeforeDispute}d prior
                        </td>
                        <td className="px-3 py-2 font-mono-tabular text-[#38BDF8]">
                          {po.matchedIdentifiers.join(", ") || "none"}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {po.qualifiesForCe3 ? (
                            <span className="text-[#34D399] font-medium">
                              Qualified
                            </span>
                          ) : (
                            <span className="text-[#FBBF24]">
                              Excluded
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* Autopilot vs Human Gate Matrix */}
      <section
        aria-label="Autopilot versus human gate matrix"
        className="rounded-lg border border-[#1F2937] bg-[#111827] p-4"
      >
        <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
          Autopilot vs. Finance Human Gate Matrix
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded border border-[#1F2937] bg-[#0B1120] p-3 text-xs">
            <p className="font-semibold text-[#38BDF8]">
              Deterministic Triage (Auto)
            </p>
            <p className="mt-1 text-[#94A3B8] leading-relaxed">
              Computes integer-cent EV, checks 120-365d CE 3.0 windows, blocks raw PCI PANs, and flags negative-EV disputes.
            </p>
          </div>
          <div className="rounded border border-[#1F2937] bg-[#0B1120] p-3 text-xs">
            <p className="font-semibold text-[#34D399]">
              Verbatim Grounding Check (Auto)
            </p>
            <p className="mt-1 text-[#94A3B8] leading-relaxed">
              Verifies every cited IP, tracking ID, order reference, and UTC timestamp against ingested source logs before preview.
            </p>
          </div>
          <div className="rounded border border-[#1F2937] bg-[#0B1120] p-3 text-xs">
            <p className="font-semibold text-[#FBBF24]">
              Representment Submission (Human Gate)
            </p>
            <p className="mt-1 text-[#94A3B8] leading-relaxed">
              Finance Analyst explicitly signs Contest or Concede with SHA-256 dossier fingerprint before processor API dispatch.
            </p>
          </div>
        </div>
      </section>

      <AuditOutbox />
    </div>
  );
}
