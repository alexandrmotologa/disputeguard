"use client";

import { Loader2 } from "lucide-react";

export function ActionLoader({
  label,
  compact = false,
}: {
  label: string;
  compact?: boolean;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2 rounded-md border border-[#38BDF8]/30 bg-[#0F172A] text-[#7DD3FC] ${
        compact ? "px-2.5 py-1 text-xs" : "px-3.5 py-2 text-sm"
      }`}
    >
      <Loader2 className="h-4 w-4 animate-spin shrink-0" strokeWidth={1.75} />
      <span className="whitespace-nowrap">{label}</span>
    </div>
  );
}
