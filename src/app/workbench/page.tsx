"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  FileUp,
  Lock,
  Plus,
  Printer,
  ShieldAlert,
  Sparkles,
  Unlock,
  XCircle,
} from "lucide-react";
import { formatCents } from "@/lib/domain/ev-engine";
import {
  buildSampleCe3Csv,
  extractLogTokens,
  parseDisputeUpload,
} from "@/lib/domain/log-parser";
import { maskCardReference } from "@/lib/domain/pci-guard";
import { buildDossierExportText } from "@/lib/domain/rebuttal";
import {
  CardNetwork,
  DisputeCase,
  DisputeCaseSchema,
  ReasonCode,
} from "@/lib/storage/types";
import { useWorkspace } from "@/lib/storage/store";
import { triggerFileDownload } from "@/lib/utils/download";
import { ActionLoader } from "@/components/shared/ActionLoader";
import {
  HitlBadge,
  RecommendationBadge,
  SlaBadge,
} from "@/components/shared/HitlBadge";

function NewDisputeForm({
  defaultFeeCents,
  onCreate,
  onCancel,
}: {
  defaultFeeCents: number;
  onCreate: (c: DisputeCase) => { ok: boolean; error?: string };
  onCancel: () => void;
}) {
  const [caseRef, setCaseRef] = useState("DP-2026-9104");
  const [network, setNetwork] = useState<CardNetwork>("Visa");
  const [reasonCode, setReasonCode] = useState<ReasonCode>("10.4");
  const [amountDollars, setAmountDollars] = useState("295.00");
  const [customerName, setCustomerName] = useState("Jordan Hayes");
  const [customerEmail, setCustomerEmail] = useState("j.hayes@acme-ops.io");
  const [panInput, setPanInput] = useState("4242");
  const [ipAddress, setIpAddress] = useState("198.51.100.88");
  const [deviceFingerprint, setDeviceFingerprint] = useState("dfp_new_9104x");
  const [includeCe3History, setIncludeCe3History] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const amountCents = Math.round(Number(amountDollars) * 100);
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      setFormError("Disputed amount must be greater than $0.00.");
      return;
    }

    const nowMs = Date.now();
    const orderIso = new Date(nowMs - 72 * 60 * 60 * 1000).toISOString();
    const openedIso = new Date(nowMs - 12 * 60 * 60 * 1000).toISOString();
    const deadlineIso = new Date(nowMs + 72 * 60 * 60 * 1000).toISOString();

    const priorOrders =
      includeCe3History && reasonCode === "10.4"
        ? [
            {
              id: `po-${nowMs}-1`,
              orderRef: "ORD-2025-9001",
              settledAtUtc: new Date(
                nowMs - 160 * 24 * 60 * 60 * 1000
              ).toISOString(),
              amountCents,
              status: "settled" as const,
              ipAddress,
              deviceFingerprint,
              customerEmail,
              shippingAddress: "210 King St, Seattle, WA 98104",
            },
            {
              id: `po-${nowMs}-2`,
              orderRef: "ORD-2025-8411",
              settledAtUtc: new Date(
                nowMs - 245 * 24 * 60 * 60 * 1000
              ).toISOString(),
              amountCents,
              status: "settled" as const,
              ipAddress,
              deviceFingerprint,
              customerEmail,
              shippingAddress: "210 King St, Seattle, WA 98104",
            },
          ]
        : [];

    const rawLogs = [
      `[${orderIso}] CHECKOUT_AUTH case=${caseRef} ip=${ipAddress} device=${deviceFingerprint} email=${customerEmail}`,
      ...priorOrders.map(
        (po) =>
          `[${po.settledAtUtc}] PRIOR_SETTLED order=${po.orderRef} ip=${po.ipAddress} device=${po.deviceFingerprint}`
      ),
    ].join("\n");

    try {
      // Pass panInput raw inside maskedPan first if user typed a full PAN so PCI guard catches it
      const candidatePan =
        panInput.replace(/\D/g, "").length > 4
          ? panInput
          : maskCardReference(panInput);

      const newCase = DisputeCaseSchema.parse({
        id: `manual-${nowMs}`,
        caseRef: caseRef.trim() || `DP-${nowMs}`,
        network,
        reasonCode,
        status: "open",
        decision: "pending",
        disputedAmountCents: amountCents,
        currency: "USD",
        feeCents: defaultFeeCents,
        cogRecoveryCents: 0,
        openedAtUtc: openedIso,
        disputedOrderAtUtc: orderIso,
        deadlineUtc: deadlineIso,
        merchantDescriptor: "DISPUTEGUARD*MANUAL",
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        maskedPan: candidatePan,
        ipAddress: ipAddress.trim(),
        deviceFingerprint: deviceFingerprint.trim(),
        shippingAddress: "210 King St, Seattle, WA 98104",
        carrierTracking:
          reasonCode === "13.1" || reasonCode === "4855"
            ? "1Z999AA10199988877"
            : null,
        deliveredAtUtc:
          reasonCode === "13.1" || reasonCode === "4855"
            ? new Date(nowMs - 36 * 60 * 60 * 1000).toISOString()
            : null,
        termsAcceptedAtUtc:
          reasonCode === "13.2" || reasonCode === "4853" ? orderIso : null,
        cancellationEventAtUtc: null,
        postBillingActivityCount:
          reasonCode === "13.2" || reasonCode === "4853" ? 6 : 0,
        threeDsStatus: "attempted",
        avsMatch: true,
        cvvMatch: true,
        priorOrders,
        rawLogs,
        rebuttalDraft: null,
        financeSignoff: null,
      });

      const res = onCreate(newCase);
      if (!res.ok && res.error) {
        setFormError(res.error);
        return;
      }
      onCancel();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Invalid dispute fields."
      );
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="no-print rounded-lg border border-[#38BDF8]/40 bg-[#111827] p-4 space-y-3"
    >
      <div className="flex items-center justify-between border-b border-[#1F2937] pb-2.5">
        <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
          Create Custom Dispute Case
        </h2>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
        >
          Close
        </button>
      </div>

      {formError ? (
        <div
          role="alert"
          className="rounded border border-[#F87171]/50 bg-[#1F1215] px-3 py-2 text-xs text-[#FECACA]"
        >
          {formError}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="new-case-ref" className="block text-xs text-[#CBD5E1]">
            Case Reference
          </label>
          <input
            id="new-case-ref"
            type="text"
            value={caseRef}
            onChange={(e) => setCaseRef(e.target.value)}
            required
            className="mt-1 w-full rounded border border-[#64748B] bg-[#0B1120] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F1F5F9]"
          />
        </div>
        <div>
          <label htmlFor="new-network" className="block text-xs text-[#CBD5E1]">
            Network &amp; Reason
          </label>
          <div className="mt-1 flex gap-1.5">
            <select
              id="new-network"
              value={network}
              onChange={(e) => setNetwork(e.target.value as CardNetwork)}
              className="w-1/2 rounded border border-[#64748B] bg-[#0B1120] px-2 py-1.5 text-xs text-[#F1F5F9]"
            >
              <option value="Visa">Visa</option>
              <option value="Mastercard">Mastercard</option>
            </select>
            <select
              aria-label="Reason Code"
              value={reasonCode}
              onChange={(e) => setReasonCode(e.target.value as ReasonCode)}
              className="w-1/2 rounded border border-[#64748B] bg-[#0B1120] px-2 py-1.5 font-mono-tabular text-xs text-[#F1F5F9]"
            >
              <option value="10.4">10.4</option>
              <option value="13.1">13.1</option>
              <option value="13.2">13.2</option>
              <option value="4837">4837</option>
              <option value="4855">4855</option>
              <option value="4853">4853</option>
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="new-amount" className="block text-xs text-[#CBD5E1]">
            Amount (USD)
          </label>
          <input
            id="new-amount"
            type="number"
            step="0.01"
            min="0.01"
            value={amountDollars}
            onChange={(e) => setAmountDollars(e.target.value)}
            required
            className="mt-1 w-full rounded border border-[#64748B] bg-[#0B1120] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F1F5F9]"
          />
        </div>
        <div>
          <label htmlFor="new-pan" className="block text-xs text-[#CBD5E1]">
            Last 4 Digits (PCI Guarded)
          </label>
          <input
            id="new-pan"
            type="text"
            value={panInput}
            onChange={(e) => setPanInput(e.target.value)}
            required
            className="mt-1 w-full rounded border border-[#64748B] bg-[#0B1120] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F1F5F9]"
          />
        </div>
        <div>
          <label htmlFor="new-name" className="block text-xs text-[#CBD5E1]">
            Cardholder Name
          </label>
          <input
            id="new-name"
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            required
            className="mt-1 w-full rounded border border-[#64748B] bg-[#0B1120] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
          />
        </div>
        <div>
          <label htmlFor="new-email" className="block text-xs text-[#CBD5E1]">
            Cardholder Email
          </label>
          <input
            id="new-email"
            type="email"
            value={customerEmail}
            onChange={(e) => setCustomerEmail(e.target.value)}
            required
            className="mt-1 w-full rounded border border-[#64748B] bg-[#0B1120] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F1F5F9]"
          />
        </div>
        <div>
          <label htmlFor="new-ip" className="block text-xs text-[#CBD5E1]">
            IP Address
          </label>
          <input
            id="new-ip"
            type="text"
            value={ipAddress}
            onChange={(e) => setIpAddress(e.target.value)}
            className="mt-1 w-full rounded border border-[#64748B] bg-[#0B1120] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F1F5F9]"
          />
        </div>
        <div>
          <label htmlFor="new-dfp" className="block text-xs text-[#CBD5E1]">
            Device Fingerprint
          </label>
          <input
            id="new-dfp"
            type="text"
            value={deviceFingerprint}
            onChange={(e) => setDeviceFingerprint(e.target.value)}
            className="mt-1 w-full rounded border border-[#64748B] bg-[#0B1120] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F1F5F9]"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <label className="flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
          <input
            type="checkbox"
            checked={includeCe3History}
            onChange={(e) => setIncludeCe3History(e.target.checked)}
            className="h-4 w-4 rounded accent-[#38BDF8]"
          />
          <span>Attach 2 prior 120-365d settled orders for Visa 10.4 CE 3.0</span>
        </label>

        <button
          type="submit"
          className="rounded-md border border-[#34D399]/40 bg-[#34D399] px-4 py-1.5 text-xs font-semibold text-[#0B1120] hover:bg-[#6EE7B7] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Add Dispute to Queue
        </button>
      </div>
    </form>
  );
}

export default function WorkbenchPage() {
  const {
    workspace,
    evaluatedCases,
    activeEvaluation,
    setActiveCaseId,
    importCases,
    addManualDisputeCase,
    attachLogsToCase,
    applyRebuttalDraft,
    recordFinanceDecision,
    unlockFinanceDecision,
    aiProvider,
    byokKey,
    pushToast,
    busyLabel,
    setBusyLabel,
  } = useWorkspace();

  const { disputeCase, assessment, ev, sla, recommendation } = activeEvaluation;

  const [highlightedToken, setHighlightedToken] = useState<string>("");
  const [logDraft, setLogDraft] = useState<string>(disputeCase.rawLogs);
  const [editingLogs, setEditingLogs] = useState<boolean>(false);
  const [showNewCaseForm, setShowNewCaseForm] = useState<boolean>(false);
  const [signedBy, setSignedBy] = useState<string>("Alexandr Motologa (FinOps)");
  const [signoffNote, setSignoffNote] = useState<string>("");
  const [pciError, setPciError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isLocked = Boolean(disputeCase.financeSignoff);
  const isExpired = sla.bucket === "EXPIRED";

  const tokens = useMemo(
    () => extractLogTokens(disputeCase.rawLogs),
    [disputeCase.rawLogs]
  );

  const handleSelectCase = (id: string) => {
    setActiveCaseId(id);
    const next = workspace.cases.find((c) => c.id === id);
    if (next) {
      setLogDraft(next.rawLogs);
      setEditingLogs(false);
      setHighlightedToken("");
      setPciError(null);
    }
  };

  const handleFileUpload = async (file: File) => {
    setPciError(null);
    setBusyLabel(`Scanning ${file.name} for PCI & CE 3.0 tokens...`);
    try {
      const content = await file.text();
      const parsed = parseDisputeUpload(
        file.name,
        content,
        workspace.policy.defaultFeeCents
      );
      if (parsed.kind === "cases" && parsed.cases) {
        const res = importCases(parsed.cases);
        if (!res.ok && res.error) setPciError(res.error);
        else if (parsed.cases[0]) {
          setLogDraft(parsed.cases[0].rawLogs);
        }
      } else if (parsed.rawLogText) {
        const res = attachLogsToCase(disputeCase.id, parsed.rawLogText);
        if (!res.ok && res.error) setPciError(res.error);
        else setLogDraft(parsed.rawLogText);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to ingest uploaded file.";
      setPciError(msg);
      pushToast({ tone: "error", title: "Intake rejected", detail: msg });
    } finally {
      setBusyLabel(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSaveRawLogs = () => {
    setPciError(null);
    const res = attachLogsToCase(disputeCase.id, logDraft);
    if (!res.ok && res.error) {
      setPciError(res.error);
      return;
    }
    setEditingLogs(false);
  };

  const handleCompileRebuttal = async (modeOverride?: "deterministic") => {
    if (isLocked) return;
    setBusyLabel(
      modeOverride === "deterministic"
        ? "Compiling deterministic bank rebuttal..."
        : "Drafting grounded rebuttal..."
    );
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (byokKey && modeOverride !== "deterministic") {
        headers["x-disputeguard-api-key"] = byokKey;
      }

      const res = await fetch("/api/ai/draft-rebuttal", {
        method: "POST",
        headers,
        body: JSON.stringify({
          disputeCase,
          policy: workspace.policy,
          provider: modeOverride ?? aiProvider,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Rebuttal compilation failed.");
      }

      applyRebuttalDraft(disputeCase.id, data.draft);

      if (data.rateLimited || data.fallbackUsed) {
        pushToast({
          tone: "warning",
          title: "Fallback rebuttal compiled",
          detail:
            data.fallbackReason ||
            "Deterministic template compiled with verbatim log verification.",
        });
      } else {
        pushToast({
          tone: "success",
          title: "Rebuttal compiled & verified",
          detail: `Verified ${data.draft.verifiedTokens.length} verbatim citation(s) (${data.draft.provider}).`,
        });
      }
    } catch (err) {
      pushToast({
        tone: "error",
        title: "Rebuttal draft failed",
        detail: err instanceof Error ? err.message : "Unexpected error.",
      });
    } finally {
      setBusyLabel(null);
    }
  };

  const handleExportDossierMd = () => {
    const content = buildDossierExportText(disputeCase, assessment, ev);
    triggerFileDownload(
      `${disputeCase.caseRef.toLowerCase()}-rebuttal-dossier.md`,
      content,
      "text/markdown;charset=utf-8"
    );
  };

  const handleDownloadSampleCsv = () => {
    triggerFileDownload(
      "disputeguard-sample-ce3.csv",
      buildSampleCe3Csv(),
      "text/csv;charset=utf-8"
    );
    pushToast({
      tone: "info",
      title: "Sample CE 3.0 CSV downloaded",
      detail: "Includes a $380 Visa 10.4 CE 3.0 case and a $12 negative-EV case.",
    });
  };

  const renderHighlightedLogLine = (line: string, lineIdx: number) => {
    if (!highlightedToken) {
      return (
        <div key={lineIdx} className="leading-relaxed">
          <span className="mr-3 select-none text-[#94A3B8]">
            {String(lineIdx + 1).padStart(2, "0")}
          </span>
          <span>{line}</span>
        </div>
      );
    }

    const lowerLine = line.toLowerCase();
    const lowerToken = highlightedToken.toLowerCase();
    const matchIndex = lowerLine.indexOf(lowerToken);
    if (matchIndex === -1) {
      return (
        <div key={lineIdx} className="leading-relaxed opacity-65">
          <span className="mr-3 select-none text-[#94A3B8]">
            {String(lineIdx + 1).padStart(2, "0")}
          </span>
          <span>{line}</span>
        </div>
      );
    }

    const before = line.slice(0, matchIndex);
    const match = line.slice(matchIndex, matchIndex + highlightedToken.length);
    const after = line.slice(matchIndex + highlightedToken.length);

    return (
      <div
        key={lineIdx}
        className="rounded bg-[#38BDF8]/10 px-1 -mx-1 leading-relaxed"
      >
        <span className="mr-3 select-none text-[#38BDF8]">
          {String(lineIdx + 1).padStart(2, "0")}
        </span>
        <span>{before}</span>
        <mark className="rounded bg-[#38BDF8]/30 px-1 text-[#F8FAFC]">
          {match}
        </mark>
        <span>{after}</span>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Case Picker */}
      <div className="no-print flex flex-col gap-3 border-b border-[#1F2937] pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-[clamp(1.375rem,2.2vw,1.875rem)] font-bold tracking-tight text-[#F1F5F9]">
            Evidence Compiler &amp; CE 3.0 Workbench
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <label htmlFor="workbench-case-select" className="sr-only">
              Select active dispute case
            </label>
            <select
              id="workbench-case-select"
              value={disputeCase.id}
              onChange={(e) => handleSelectCase(e.target.value)}
              className="rounded border border-[#64748B] bg-[#111827] px-3 py-1.5 text-xs font-mono-tabular text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
            >
              {evaluatedCases.map((item) => (
                <option key={item.disputeCase.id} value={item.disputeCase.id}>
                  {item.disputeCase.caseRef} | {item.disputeCase.network}{" "}
                  {item.disputeCase.reasonCode} |{" "}
                  {formatCents(
                    item.disputeCase.disputedAmountCents,
                    item.disputeCase.currency
                  )}
                </option>
              ))}
            </select>
            <SlaBadge bucket={sla.bucket} label={sla.label} />
            <RecommendationBadge recommendation={recommendation} />
            <HitlBadge
              status={disputeCase.status}
              decision={disputeCase.decision}
            />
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
            onClick={() => setShowNewCaseForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#334155] bg-[#111827] px-3 py-2 text-xs font-medium text-[#F1F5F9] hover:border-[#38BDF8] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>New Dispute</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadSampleCsv}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#334155] bg-[#111827] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>Sample CE 3.0 CSV</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busyLabel)}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#334155] bg-[#111827] px-3 py-2 text-xs font-medium text-[#F1F5F9] hover:border-[#38BDF8] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileUp className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>Attach Log / CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportDossierMd}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#334155] bg-[#111827] px-3 py-2 text-xs font-medium text-[#F1F5F9] hover:border-[#38BDF8] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>Export .md</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#38BDF8]/40 bg-[#38BDF8] px-3 py-2 text-xs font-semibold text-[#0B1120] hover:bg-[#7DD3FC] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>Print A4 Dossier</span>
          </button>
        </div>
      </div>

      {showNewCaseForm ? (
        <NewDisputeForm
          defaultFeeCents={workspace.policy.defaultFeeCents}
          onCreate={(c) => {
            const res = addManualDisputeCase(c);
            if (res.ok) setLogDraft(c.rawLogs);
            return res;
          }}
          onCancel={() => setShowNewCaseForm(false)}
        />
      ) : null}

      {pciError ? (
        <div
          role="alert"
          className="no-print flex items-start gap-2.5 rounded-lg border border-[#F87171]/60 bg-[#1F1215] p-3.5 text-xs text-[#FECACA]"
        >
          <ShieldAlert
            className="h-4 w-4 shrink-0 text-[#F87171]"
            strokeWidth={1.75}
          />
          <div>
            <p className="font-semibold">PCI DSS Safety Guard Triggered</p>
            <p className="mt-0.5">{pciError}</p>
          </div>
        </div>
      ) : null}

      {/* Main Split Inspector */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Left: Checklist + Verbatim Log Highlighter */}
        <div className="space-y-4 min-w-0">
          <section className="print-surface rounded-lg border border-[#1F2937] bg-[#111827] p-4">
            <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
              Reason Code {disputeCase.network} {disputeCase.reasonCode} Gates (
              {assessment.passedCount}/{assessment.totalCount})
            </h2>
            <ul className="mt-3 space-y-2">
              {assessment.gates.map((g) => (
                <li
                  key={g.id}
                  className="rounded border border-[#1F2937] bg-[#0B1120] p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#F1F5F9]">{g.label}</span>
                    {g.passed ? (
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
                  <p className="mt-1 text-[#94A3B8]">{g.requirement}</p>
                  <p className="mt-1 font-mono-tabular text-[#CBD5E1]">{g.detail}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="no-print rounded-lg border border-[#1F2937] bg-[#111827] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937] pb-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#38BDF8]" strokeWidth={1.75} />
                <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
                  Verbatim Forensic Log Viewer
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {highlightedToken ? (
                  <button
                    type="button"
                    onClick={() => setHighlightedToken("")}
                    className="text-xs text-[#38BDF8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Clear highlight
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={isLocked}
                  title={
                    isLocked
                      ? "Unlock dossier to modify attached logs"
                      : undefined
                  }
                  onClick={() => {
                    setLogDraft(disputeCase.rawLogs);
                    setEditingLogs((prev) => !prev);
                  }}
                  className="rounded border border-[#334155] bg-[#0B1120] px-2.5 py-1 text-xs font-medium text-[#CBD5E1] hover:text-[#F1F5F9] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {editingLogs ? "Cancel Edit" : "Edit / Paste Logs"}
                </button>
              </div>
            </div>

            {/* Clickable Extracted Tokens */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {[
                ...tokens.ips,
                ...tokens.trackingIds,
                ...tokens.orderRefs,
                ...tokens.timestamps.slice(0, 4),
              ].map((tok) => (
                <button
                  key={tok}
                  type="button"
                  onClick={() =>
                    setHighlightedToken((prev) => (prev === tok ? "" : tok))
                  }
                  className={`rounded border px-2 py-0.5 font-mono-tabular text-[11px] whitespace-nowrap shrink-0 cursor-pointer ${
                    highlightedToken === tok
                      ? "border-[#38BDF8] bg-[#38BDF8]/20 text-[#F8FAFC]"
                      : "border-[#1F2937] bg-[#0B1120] text-[#7DD3FC] hover:border-[#38BDF8]/50"
                  }`}
                >
                  {tok}
                </button>
              ))}
            </div>

            {editingLogs && !isLocked ? (
              <div className="mt-3 space-y-2">
                <label
                  htmlFor="raw-logs-textarea"
                  className="block text-xs text-[#94A3B8]"
                >
                  Paste raw session, auth, or courier logs (max 25,000 chars; full card PANs and CVVs are blocked).
                </label>
                <textarea
                  id="raw-logs-textarea"
                  rows={8}
                  value={logDraft}
                  onChange={(e) => setLogDraft(e.target.value)}
                  className="w-full rounded border border-[#64748B] bg-[#0B1120] p-3 font-mono-tabular text-xs text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveRawLogs}
                    className="rounded border border-[#34D399]/40 bg-[#34D399] px-3.5 py-1.5 text-xs font-semibold text-[#0B1120] hover:bg-[#6EE7B7] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Scan &amp; Save Logs
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 max-h-72 overflow-auto rounded border border-[#1F2937] bg-[#0B1120] p-3 font-mono-tabular text-xs text-[#CBD5E1]">
                {disputeCase.rawLogs
                  ? disputeCase.rawLogs
                      .split("\n")
                      .map((line, idx) => renderHighlightedLogLine(line, idx))
                  : "No raw logs attached to this dispute."}
              </div>
            )}
          </section>
        </div>

        {/* Right: Rebuttal Compiler & Finance Approval Gate */}
        <div className="space-y-4 min-w-0">
          <section className="print-surface rounded-lg border border-[#1F2937] bg-[#111827] p-4">
            <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937] pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#38BDF8]" strokeWidth={1.75} />
                <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
                  Bank Rebuttal Compiler
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyLabel) || isLocked}
                  onClick={() => void handleCompileRebuttal("deterministic")}
                  className="rounded border border-[#334155] bg-[#0B1120] px-2.5 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F1F5F9] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Compile Deterministic
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyLabel) || isLocked}
                  onClick={() => void handleCompileRebuttal()}
                  className="inline-flex items-center gap-1.5 rounded border border-[#38BDF8]/40 bg-[#38BDF8]/15 px-3 py-1.5 text-xs font-semibold text-[#7DD3FC] hover:bg-[#38BDF8]/25 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span>Draft Grounded Rebuttal</span>
                </button>
              </div>
            </div>

            {busyLabel ? (
              <div className="mt-3">
                <ActionLoader label={busyLabel} />
              </div>
            ) : null}

            {disputeCase.rebuttalDraft ? (
              <div className="mt-3 space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded border border-[#34D399]/40 bg-[#34D399]/10 px-2 py-0.5 font-mono-tabular text-[#6EE7B7] whitespace-nowrap shrink-0">
                    Verified Citations:{" "}
                    {disputeCase.rebuttalDraft.verifiedTokens.length}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 font-mono-tabular whitespace-nowrap shrink-0 ${
                      disputeCase.rebuttalDraft.unverifiedClaimsStripped.length > 0
                        ? "border-[#F87171]/40 bg-[#F87171]/10 text-[#FCA5A5]"
                        : "border-[#1F2937] bg-[#0B1120] text-[#94A3B8]"
                    }`}
                  >
                    Stripped Unverified:{" "}
                    {disputeCase.rebuttalDraft.unverifiedClaimsStripped.length}
                  </span>
                  <span className="font-mono-tabular text-[#94A3B8]">
                    Source: {disputeCase.rebuttalDraft.provider}
                  </span>
                </div>

                <div className="rounded border border-[#1F2937] bg-[#0B1120] p-3.5 text-xs space-y-2.5">
                  <p className="font-display text-sm font-semibold text-[#F1F5F9]">
                    {disputeCase.rebuttalDraft.headline}
                  </p>
                  <p className="text-[#CBD5E1] leading-relaxed">
                    {disputeCase.rebuttalDraft.narrative}
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-[#CBD5E1]">
                    {disputeCase.rebuttalDraft.evidenceBulletPoints.map(
                      (pt, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {pt}
                        </li>
                      )
                    )}
                  </ul>
                </div>

                <div className="no-print flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-[#94A3B8] mr-1">
                    Click citation to highlight in logs:
                  </span>
                  {disputeCase.rebuttalDraft.verifiedTokens.map((tok) => (
                    <button
                      key={tok}
                      type="button"
                      onClick={() => setHighlightedToken(tok)}
                      className="rounded border border-[#34D399]/35 bg-[#34D399]/10 px-2 py-0.5 font-mono-tabular text-[#6EE7B7] hover:bg-[#34D399]/20 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {tok}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-3 rounded border border-dashed border-[#334155] bg-[#0B1120] p-4 text-xs text-[#94A3B8]">
                <p>
                  No rebuttal compiled for {disputeCase.caseRef} yet. Click{" "}
                  <strong>Draft Grounded Rebuttal</strong> or{" "}
                  <strong>Compile Deterministic</strong> to generate a
                  substring-verified dossier.
                </p>
              </div>
            )}
          </section>

          {/* Human Finance Gate */}
          <section className="print-surface rounded-lg border border-[#1F2937] bg-[#111827] p-4">
            <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
              Finance Representment Gate
            </h2>

            {!ev.isPositiveEv ? (
              <div className="mt-3 flex items-start gap-2 rounded border border-[#FBBF24]/40 bg-[#FBBF24]/10 p-3 text-xs text-[#FDE68A]">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]"
                  strokeWidth={1.75}
                />
                <span>
                  Net EV is negative ({formatCents(ev.netEvCents)}). Policy recommends conceding to avoid {formatCents(ev.concedeSavingsCents)} expected loss.
                </span>
              </div>
            ) : null}

            {isExpired ? (
              <div className="mt-3 flex items-start gap-2 rounded border border-[#F87171]/40 bg-[#1F1215] p-3 text-xs text-[#FECACA]">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]"
                  strokeWidth={1.75}
                />
                <span>
                  Network submission window closed ({disputeCase.deadlineUtc}). Contesting is disabled; you may still log an internal concession record.
                </span>
              </div>
            ) : null}

            <div className="no-print mt-3 space-y-3">
              <div>
                <label
                  htmlFor="signoff-actor"
                  className="block text-xs font-medium text-[#CBD5E1]"
                >
                  Approving Finance Analyst
                </label>
                <input
                  id="signoff-actor"
                  type="text"
                  disabled={isLocked}
                  value={signedBy}
                  onChange={(e) => setSignedBy(e.target.value)}
                  className="mt-1 w-full rounded border border-[#64748B] bg-[#0B1120] px-3 py-2 text-xs text-[#F1F5F9] disabled:opacity-60 focus:border-[#38BDF8] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="signoff-note"
                  className="block text-xs font-medium text-[#CBD5E1]"
                >
                  Audit Note (Optional)
                </label>
                <input
                  id="signoff-note"
                  type="text"
                  disabled={isLocked}
                  value={signoffNote}
                  onChange={(e) => setSignoffNote(e.target.value)}
                  placeholder="Reason for contesting or conceding..."
                  className="mt-1 w-full rounded border border-[#64748B] bg-[#0B1120] px-3 py-2 text-xs text-[#F1F5F9] placeholder:text-[#94A3B8] disabled:opacity-60 focus:border-[#38BDF8] focus:outline-none"
                />
              </div>

              {!isLocked ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={Boolean(busyLabel) || isExpired}
                    onClick={() =>
                      void recordFinanceDecision(
                        disputeCase.id,
                        "contest",
                        signedBy,
                        signoffNote
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#34D399]/40 bg-[#34D399] px-3.5 py-2 text-xs font-semibold text-[#0B1120] hover:bg-[#6EE7B7] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    <span>
                      {isExpired ? "Window Closed" : "Contest & Lock Dossier"}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyLabel)}
                    onClick={() =>
                      void recordFinanceDecision(
                        disputeCase.id,
                        "concede",
                        signedBy,
                        signoffNote
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#FBBF24]/40 bg-[#FBBF24]/15 px-3.5 py-2 text-xs font-medium text-[#FDE68A] hover:bg-[#FBBF24]/25 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Concede (Negative EV)</span>
                  </button>
                </div>
              ) : null}
            </div>

            {disputeCase.financeSignoff ? (
              <div className="mt-3 rounded border border-[#34D399]/30 bg-[#0B1120] p-3 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-[#34D399]">
                    Locked Decision: {disputeCase.financeSignoff.decision.toUpperCase()}
                  </p>
                  <button
                    type="button"
                    onClick={() => void unlockFinanceDecision(disputeCase.id)}
                    className="no-print inline-flex items-center gap-1 rounded border border-[#334155] bg-[#111827] px-2.5 py-1 text-[11px] font-medium text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Unlock className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                    <span>Unlock for Re-evaluation</span>
                  </button>
                </div>
                <p className="text-[#CBD5E1]">
                  Signed by {disputeCase.financeSignoff.signedBy} at{" "}
                  <span className="font-mono-tabular">
                    {disputeCase.financeSignoff.signedAtUtc}
                  </span>
                </p>
                <p className="font-mono-tabular text-[11px] text-[#94A3B8] break-all">
                  Dossier SHA-256: {disputeCase.financeSignoff.dossierSha256}
                </p>
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
