"use client";

import { SlaBucket, TriageRecommendation } from "@/lib/domain/ev-engine";
import { AnalystDecision, DisputeStatus } from "@/lib/storage/types";

export function SlaBadge({
  bucket,
  label,
}: {
  bucket: SlaBucket;
  label: string;
}) {
  const styles: Record<SlaBucket, string> = {
    CRITICAL: "border-[#F87171]/40 bg-[#F87171]/10 text-[#FCA5A5]",
    URGENT: "border-[#FBBF24]/40 bg-[#FBBF24]/10 text-[#FDE68A]",
    STANDARD: "border-[#38BDF8]/35 bg-[#38BDF8]/10 text-[#7DD3FC]",
    EXPIRED: "border-[#475569]/50 bg-[#1E293B] text-[#94A3B8]",
  };

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium font-mono-tabular whitespace-nowrap shrink-0 ${styles[bucket]}`}
    >
      {label}
    </span>
  );
}

export function RecommendationBadge({
  recommendation,
}: {
  recommendation: TriageRecommendation;
}) {
  const map: Record<
    TriageRecommendation,
    { label: string; className: string }
  > = {
    RECOMMEND_CONTEST: {
      label: "CONTEST (+EV)",
      className: "border-[#34D399]/40 bg-[#34D399]/10 text-[#6EE7B7]",
    },
    RECOMMEND_CONCEDE: {
      label: "CONCEDE (-EV)",
      className: "border-[#FBBF24]/40 bg-[#FBBF24]/10 text-[#FDE68A]",
    },
    NEEDS_EVIDENCE: {
      label: "NEEDS EVIDENCE",
      className: "border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#7DD3FC]",
    },
    WINDOW_CLOSED: {
      label: "WINDOW CLOSED",
      className: "border-[#475569]/50 bg-[#1E293B] text-[#94A3B8]",
    },
  };

  const item = map[recommendation];
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium font-mono-tabular whitespace-nowrap shrink-0 ${item.className}`}
    >
      {item.label}
    </span>
  );
}

export function HitlBadge({
  status,
  decision,
}: {
  status: DisputeStatus;
  decision: AnalystDecision;
}) {
  if (decision === "contest" || status === "contested") {
    return (
      <span className="inline-flex items-center rounded border border-[#34D399]/40 bg-[#34D399]/15 px-2 py-0.5 text-xs font-medium text-[#6EE7B7] whitespace-nowrap shrink-0">
        Locked: Contest
      </span>
    );
  }
  if (decision === "concede" || status === "conceded") {
    return (
      <span className="inline-flex items-center rounded border border-[#FBBF24]/40 bg-[#FBBF24]/15 px-2 py-0.5 text-xs font-medium text-[#FDE68A] whitespace-nowrap shrink-0">
        Signed: Concede
      </span>
    );
  }
  if (status === "expired") {
    return (
      <span className="inline-flex items-center rounded border border-[#475569]/50 bg-[#1E293B] px-2 py-0.5 text-xs font-medium text-[#CBD5E1] whitespace-nowrap shrink-0">
        Expired
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded border border-[#334155] bg-[#0F172A] px-2 py-0.5 text-xs font-medium text-[#CBD5E1] whitespace-nowrap shrink-0">
      Pending Review
    </span>
  );
}
