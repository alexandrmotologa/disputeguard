"use client";

import { useState } from "react";
import { Download, FileJson, Printer, Save, Sliders } from "lucide-react";
import { formatCents } from "@/lib/domain/ev-engine";
import { buildDossierExportText } from "@/lib/domain/rebuttal";
import { FeeMode, PolicyConfig } from "@/lib/storage/types";
import { useWorkspace } from "@/lib/storage/store";
import { formatCsvRow, triggerFileDownload } from "@/lib/utils/download";

function PolicyRulesForm({
  initialPolicy,
  onSave,
  onError,
}: {
  initialPolicy: PolicyConfig;
  onSave: (patch: Partial<PolicyConfig>) => void;
  onError: (title: string, detail: string) => void;
}) {
  const [feeMode, setFeeMode] = useState<FeeMode>(initialPolicy.feeMode);
  const [defaultFeeDollars, setDefaultFeeDollars] = useState<string>(
    (initialPolicy.defaultFeeCents / 100).toFixed(2)
  );
  const [overrideCaseFeesWithDefault, setOverrideCaseFeesWithDefault] =
    useState<boolean>(initialPolicy.overrideCaseFeesWithDefault);
  const [requireDeviceOrIpForCe3, setRequireDeviceOrIpForCe3] =
    useState<boolean>(initialPolicy.requireDeviceOrIpForCe3);
  const [autoFlagNegativeEv, setAutoFlagNegativeEv] = useState<boolean>(
    initialPolicy.autoFlagNegativeEv
  );
  const [ce3MinDays, setCe3MinDays] = useState<number>(
    initialPolicy.ce3MinDays
  );
  const [ce3MaxDays, setCe3MaxDays] = useState<number>(
    initialPolicy.ce3MaxDays
  );
  const [slaCriticalHours, setSlaCriticalHours] = useState<number>(
    initialPolicy.slaCriticalHours
  );
  const [webhookUrl, setWebhookUrl] = useState<string>(
    initialPolicy.webhookUrl
  );

  const handleSavePolicy = (e: React.FormEvent) => {
    e.preventDefault();
    const numericFee =
      defaultFeeDollars.trim() === "" ? 15 : Number(defaultFeeDollars);
    if (!Number.isFinite(numericFee) || numericFee < 0 || numericFee > 250) {
      onError(
        "Invalid representment fee",
        "Default representment fee must be between $0.00 and $250.00."
      );
      return;
    }
    const parsedFeeCents = Math.round(numericFee * 100);

    if (ce3MinDays > ce3MaxDays) {
      onError(
        "Invalid CE 3.0 window",
        "Minimum prior order age (days) must be less than or equal to maximum age."
      );
      return;
    }

    const trimmedUrl = webhookUrl.trim();
    if (trimmedUrl && !trimmedUrl.startsWith("https://")) {
      onError(
        "Invalid webhook URL",
        "Outbound webhook endpoints must use HTTPS."
      );
      return;
    }

    onSave({
      feeMode,
      defaultFeeCents: parsedFeeCents,
      overrideCaseFeesWithDefault,
      requireDeviceOrIpForCe3,
      autoFlagNegativeEv,
      ce3MinDays: Math.max(1, Math.min(365, ce3MinDays)),
      ce3MaxDays: Math.max(120, Math.min(730, ce3MaxDays)),
      slaCriticalHours: Math.max(1, Math.min(72, slaCriticalHours)),
      webhookUrl: trimmedUrl,
    });
  };

  return (
    <form
      onSubmit={handleSavePolicy}
      className="no-print rounded-lg border border-[#1F2937] bg-[#111827] p-4 space-y-4"
    >
      <div className="flex items-center gap-2 border-b border-[#1F2937] pb-3">
        <Sliders className="h-4 w-4 text-[#38BDF8]" strokeWidth={1.75} />
        <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
          Representment &amp; CE 3.0 Rules
        </h2>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="policy-fee-mode"
            className="block text-xs font-medium text-[#CBD5E1]"
          >
            Processor Dispute Fee Model
          </label>
          <select
            id="policy-fee-mode"
            value={feeMode}
            onChange={(e) => setFeeMode(e.target.value as FeeMode)}
            className="mt-1.5 w-full rounded border border-[#64748B] bg-[#0B1120] px-3 py-2 text-xs text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
          >
            <option value="non_refundable_challenge_fee">
              Non-refundable challenge fee
            </option>
            <option value="refunded_on_win">Refunded on win</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="policy-default-fee"
            className="block text-xs font-medium text-[#CBD5E1]"
          >
            Default Representment Fee (USD)
          </label>
          <input
            id="policy-default-fee"
            type="number"
            step="0.5"
            min="0"
            max="250"
            value={defaultFeeDollars}
            onChange={(e) => setDefaultFeeDollars(e.target.value)}
            className="mt-1.5 w-full rounded border border-[#64748B] bg-[#0B1120] px-3 py-2 font-mono-tabular text-xs text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="policy-ce3-min"
            className="block text-xs font-medium text-[#CBD5E1]"
          >
            CE 3.0 Min Prior Age (Days)
          </label>
          <input
            id="policy-ce3-min"
            type="number"
            min={1}
            max={365}
            value={ce3MinDays}
            onChange={(e) => setCe3MinDays(Number(e.target.value))}
            className="mt-1.5 w-full rounded border border-[#64748B] bg-[#0B1120] px-3 py-2 font-mono-tabular text-xs text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="policy-ce3-max"
            className="block text-xs font-medium text-[#CBD5E1]"
          >
            CE 3.0 Max Prior Age (Days)
          </label>
          <input
            id="policy-ce3-max"
            type="number"
            min={120}
            max={730}
            value={ce3MaxDays}
            onChange={(e) => setCe3MaxDays(Number(e.target.value))}
            className="mt-1.5 w-full rounded border border-[#64748B] bg-[#0B1120] px-3 py-2 font-mono-tabular text-xs text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="policy-sla-critical"
            className="block text-xs font-medium text-[#CBD5E1]"
          >
            Critical SLA Alert Threshold (Hours)
          </label>
          <input
            id="policy-sla-critical"
            type="number"
            min={1}
            max={72}
            value={slaCriticalHours}
            onChange={(e) => setSlaCriticalHours(Number(e.target.value))}
            className="mt-1.5 w-full rounded border border-[#64748B] bg-[#0B1120] px-3 py-2 font-mono-tabular text-xs text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="policy-webhook-url"
            className="block text-xs font-medium text-[#CBD5E1]"
          >
            Outbound Slack / Webhook URL (HTTPS)
          </label>
          <input
            id="policy-webhook-url"
            type="url"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="https://hooks.slack.com/services/..."
            className="mt-1.5 w-full rounded border border-[#64748B] bg-[#0B1120] px-3 py-2 font-mono-tabular text-xs text-[#F1F5F9] placeholder:text-[#94A3B8] focus:border-[#38BDF8] focus:outline-none"
          />
        </div>
      </div>

      <div className="space-y-2.5 pt-1">
        <label className="flex items-center gap-2.5 text-xs text-[#CBD5E1] cursor-pointer">
          <input
            type="checkbox"
            checked={overrideCaseFeesWithDefault}
            onChange={(e) => setOverrideCaseFeesWithDefault(e.target.checked)}
            className="h-4 w-4 rounded accent-[#38BDF8]"
          />
          <span>
            Override per-case processor fees with this policy default fee across all active disputes
          </span>
        </label>

        <label className="flex items-center gap-2.5 text-xs text-[#CBD5E1] cursor-pointer">
          <input
            type="checkbox"
            checked={requireDeviceOrIpForCe3}
            onChange={(e) => setRequireDeviceOrIpForCe3(e.target.checked)}
            className="h-4 w-4 rounded accent-[#38BDF8]"
          />
          <span>
            Enforce IP address or device fingerprint match on every qualifying CE 3.0 prior transaction
          </span>
        </label>

        <label className="flex items-center gap-2.5 text-xs text-[#CBD5E1] cursor-pointer">
          <input
            type="checkbox"
            checked={autoFlagNegativeEv}
            onChange={(e) => setAutoFlagNegativeEv(e.target.checked)}
            className="h-4 w-4 rounded accent-[#38BDF8]"
          />
          <span>
            Automatically flag disputes with Net EV &lt;= 0 as Recommend Concede
          </span>
        </label>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-md border border-[#38BDF8]/40 bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-[#0B1120] hover:bg-[#7DD3FC] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Save className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          <span>Save Policy Rules</span>
        </button>
      </div>
    </form>
  );
}

export default function PoliciesPage() {
  const { workspace, evaluatedCases, activeEvaluation, updatePolicy, pushToast } =
    useWorkspace();

  const handleExportCsv = () => {
    const headers = [
      "case_ref",
      "network",
      "reason_code",
      "status",
      "decision",
      "disputed_amount",
      "processor_fee",
      "verified_win_rate",
      "net_ev",
      "recommendation",
      "ce3_qualified",
      "deadline_utc",
      "masked_pan",
      "ip_address",
    ];
    const rows = evaluatedCases.map((item) =>
      formatCsvRow([
        item.disputeCase.caseRef,
        item.disputeCase.network,
        item.disputeCase.reasonCode,
        item.disputeCase.status,
        item.disputeCase.decision,
        formatCents(
          item.disputeCase.disputedAmountCents,
          item.disputeCase.currency
        ),
        formatCents(item.ev.feeCents, item.disputeCase.currency),
        `${Math.round(item.ev.winProbability * 100)}%`,
        formatCents(item.ev.netEvCents, item.disputeCase.currency),
        item.recommendation,
        item.assessment.ce3Qualified ? "true" : "false",
        item.disputeCase.deadlineUtc,
        item.disputeCase.maskedPan,
        item.disputeCase.ipAddress,
      ])
    );

    const csvContent = [formatCsvRow(headers), ...rows].join("\r\n");
    triggerFileDownload(
      "disputeguard-ledger.csv",
      csvContent,
      "text/csv;charset=utf-8"
    );
    pushToast({
      tone: "success",
      title: "CSV ledger exported",
      detail: `Exported ${evaluatedCases.length} dispute rows with formula-injection protection.`,
    });
  };

  const handleExportProcessorJson = () => {
    const bundle = {
      schema: "disputeguard.processor-evidence.v1",
      exportedAtUtc: new Date().toISOString(),
      policy: {
        feeMode: workspace.policy.feeMode,
        defaultFeeCents: workspace.policy.defaultFeeCents,
        overrideCaseFeesWithDefault: workspace.policy.overrideCaseFeesWithDefault,
        requireDeviceOrIpForCe3: workspace.policy.requireDeviceOrIpForCe3,
      },
      disputes: evaluatedCases.map((item) => ({
        caseRef: item.disputeCase.caseRef,
        network: item.disputeCase.network,
        reasonCode: item.disputeCase.reasonCode,
        recommendation: item.recommendation,
        disputedAmountCents: item.disputeCase.disputedAmountCents,
        netEvCents: item.ev.netEvCents,
        verifiedWinProbability: item.assessment.verifiedWinProbability,
        ce3Qualified: item.assessment.ce3Qualified,
        evidence: {
          customerIpAddress: item.disputeCase.ipAddress,
          deviceFingerprint: item.disputeCase.deviceFingerprint,
          shippingAddress: item.disputeCase.shippingAddress,
          shippingTrackingNumber: item.disputeCase.carrierTracking,
          deliveredAtUtc: item.disputeCase.deliveredAtUtc,
          priorUndisputedTransactions: item.assessment.priorOrderEvaluations
            .filter((p) => p.qualifiesForCe3)
            .map((p) => ({
              orderRef: p.orderRef,
              settledAtUtc: p.settledAtUtc,
              daysBeforeDispute: p.daysBeforeDispute,
              matchedIdentifiers: p.matchedIdentifiers,
            })),
          rebuttalNarrative: item.disputeCase.rebuttalDraft?.narrative ?? null,
          verifiedCitations:
            item.disputeCase.rebuttalDraft?.verifiedTokens ?? [],
        },
        financeSignoff: item.disputeCase.financeSignoff,
      })),
    };

    triggerFileDownload(
      "disputeguard-processor-bundle.json",
      JSON.stringify(bundle, null, 2),
      "application/json;charset=utf-8"
    );
    pushToast({
      tone: "success",
      title: "Processor JSON exported",
      detail: "Generated Stripe/Adyen structured evidence bundle.",
    });
  };

  const handleExportActiveDossier = () => {
    const content = buildDossierExportText(
      activeEvaluation.disputeCase,
      activeEvaluation.assessment,
      activeEvaluation.ev
    );
    triggerFileDownload(
      `${activeEvaluation.disputeCase.caseRef.toLowerCase()}-dossier.md`,
      content,
      "text/markdown;charset=utf-8"
    );
  };

  return (
    <div className="space-y-5">
      <div className="no-print border-b border-[#1F2937] pb-4">
        <h1 className="font-display text-[clamp(1.375rem,2.2vw,1.875rem)] font-bold tracking-tight text-[#F1F5F9]">
          Network Policies, Fee Models &amp; Exports
        </h1>
        <p className="mt-1 text-xs text-[#94A3B8]">
          Configure processor fee behavior, Visa Compelling Evidence 3.0 strictness, SLA alerts, and bank-ready exports.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <PolicyRulesForm
          key={JSON.stringify(workspace.policy)}
          initialPolicy={workspace.policy}
          onSave={updatePolicy}
          onError={(title, detail) =>
            pushToast({ tone: "error", title, detail })
          }
        />

        {/* Export Center */}
        <div className="no-print rounded-lg border border-[#1F2937] bg-[#111827] p-4 space-y-3">
          <h2 className="font-display text-sm font-semibold text-[#F1F5F9] border-b border-[#1F2937] pb-3">
            Bank &amp; Processor Export Center
          </h2>

          <button
            type="button"
            onClick={handleExportCsv}
            className="flex w-full items-center justify-between gap-2 rounded-md border border-[#334155] bg-[#0B1120] px-3.5 py-2.5 text-xs font-medium text-[#F1F5F9] hover:border-[#38BDF8] cursor-pointer"
          >
            <span className="whitespace-nowrap">Full Dispute Ledger (RFC-4180 CSV)</span>
            <Download className="h-4 w-4 text-[#38BDF8] shrink-0" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={handleExportProcessorJson}
            className="flex w-full items-center justify-between gap-2 rounded-md border border-[#334155] bg-[#0B1120] px-3.5 py-2.5 text-xs font-medium text-[#F1F5F9] hover:border-[#34D399] cursor-pointer"
          >
            <span className="whitespace-nowrap">Processor Evidence Bundle (JSON)</span>
            <FileJson className="h-4 w-4 text-[#34D399] shrink-0" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={handleExportActiveDossier}
            className="flex w-full items-center justify-between gap-2 rounded-md border border-[#334155] bg-[#0B1120] px-3.5 py-2.5 text-xs font-medium text-[#F1F5F9] hover:border-[#38BDF8] cursor-pointer"
          >
            <span className="truncate">
              Active Case Dossier ({activeEvaluation.disputeCase.caseRef}.md)
            </span>
            <Download className="h-4 w-4 text-[#38BDF8] shrink-0" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="flex w-full items-center justify-between gap-2 rounded-md border border-[#38BDF8]/40 bg-[#38BDF8]/15 px-3.5 py-2.5 text-xs font-semibold text-[#7DD3FC] hover:bg-[#38BDF8]/25 cursor-pointer"
          >
            <span className="whitespace-nowrap">Print A4 Bank Rebuttal Packet</span>
            <Printer className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Printable A4 Preview */}
      <section className="print-surface rounded-lg border border-[#1F2937] bg-[#111827] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937] pb-3">
          <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
            A4 Dossier Preview: {activeEvaluation.disputeCase.caseRef}
          </h2>
          <span className="font-mono-tabular text-xs text-[#94A3B8]">
            {activeEvaluation.disputeCase.network}{" "}
            {activeEvaluation.disputeCase.reasonCode}
          </span>
        </div>
        <pre className="mt-3 whitespace-pre-wrap font-mono-tabular text-xs leading-relaxed text-[#CBD5E1]">
          {buildDossierExportText(
            activeEvaluation.disputeCase,
            activeEvaluation.assessment,
            activeEvaluation.ev
          )}
        </pre>
      </section>
    </div>
  );
}
