"use client";

import { Send, ShieldCheck, Terminal } from "lucide-react";
import { useWorkspace } from "@/lib/storage/store";

export function AuditOutbox() {
  const { workspace, dispatchOutboxItem, busyLabel } = useWorkspace();

  return (
    <section
      aria-label="Audit trail and notification outbox"
      className="grid grid-cols-1 gap-4 lg:grid-cols-2"
    >
      <div className="rounded-lg border border-[#1F2937] bg-[#111827] p-4 min-w-0">
        <div className="flex items-center justify-between gap-2 border-b border-[#1F2937] pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <Terminal
              className="h-4 w-4 text-[#38BDF8] shrink-0"
              strokeWidth={1.75}
            />
            <h2 className="font-display text-sm font-semibold text-[#F1F5F9] truncate">
              Forensic Audit Trail
            </h2>
          </div>
          <span className="text-xs font-mono-tabular text-[#94A3B8] whitespace-nowrap shrink-0">
            {workspace.auditLog.length} events
          </span>
        </div>

        <ul className="mt-3 space-y-2 max-h-64 overflow-y-auto pr-1">
          {workspace.auditLog.slice(0, 12).map((evt) => (
            <li
              key={evt.id}
              className="rounded border border-[#1F2937] bg-[#0F172A] px-3 py-2 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-tabular font-medium text-[#38BDF8]">
                  {evt.action}
                </span>
                <span className="font-mono-tabular text-[#94A3B8]">
                  {evt.timestamp.replace("T", " ").slice(0, 19)} UTC
                </span>
              </div>
              <p className="mt-1 text-[#CBD5E1] leading-relaxed">{evt.detail}</p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">Actor: {evt.actor}</p>
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-lg border border-[#1F2937] bg-[#111827] p-4 min-w-0">
        <div className="flex items-center justify-between gap-2 border-b border-[#1F2937] pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck
              className="h-4 w-4 text-[#34D399] shrink-0"
              strokeWidth={1.75}
            />
            <h2 className="font-display text-sm font-semibold text-[#F1F5F9] truncate">
              Processor &amp; Slack Outbox
            </h2>
          </div>
          <span className="text-xs font-mono-tabular text-[#94A3B8] whitespace-nowrap shrink-0">
            {workspace.outbox.filter((m) => m.status === "queued").length} queued
          </span>
        </div>

        <ul className="mt-3 space-y-2 max-h-64 overflow-y-auto pr-1">
          {workspace.outbox.slice(0, 10).map((msg) => (
            <li
              key={msg.id}
              className="rounded border border-[#1F2937] bg-[#0F172A] px-3 py-2.5 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular text-[11px] uppercase text-[#38BDF8]">
                      {msg.channel}
                    </span>
                    <span className="text-[#94A3B8] truncate">
                      {msg.recipient}
                    </span>
                  </div>
                  <p className="mt-1 font-medium text-[#F1F5F9]">{msg.subject}</p>
                </div>
                {msg.status === "queued" ? (
                  <button
                    type="button"
                    disabled={Boolean(busyLabel)}
                    onClick={() => void dispatchOutboxItem(msg.id)}
                    className="inline-flex items-center gap-1.5 rounded border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-2.5 py-1 text-xs font-medium text-[#7DD3FC] hover:bg-[#38BDF8]/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                    <span>Dispatch<span className="sr-only"> {msg.subject}</span></span>
                  </button>
                ) : (
                  <span className="inline-flex items-center rounded border border-[#34D399]/35 bg-[#34D399]/10 px-2 py-0.5 text-[11px] font-mono-tabular text-[#6EE7B7] whitespace-nowrap shrink-0">
                    Dispatched
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-[#CBD5E1] leading-relaxed">{msg.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
