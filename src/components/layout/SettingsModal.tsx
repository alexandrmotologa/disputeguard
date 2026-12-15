"use client";

import { useEffect, useState } from "react";
import { KeyRound, Shield, X } from "lucide-react";
import { AiProviderChoice, useWorkspace } from "@/lib/storage/store";

export function SettingsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    aiProvider,
    byokKey,
    setAiSettings,
    workspace,
    toggleMaskPii,
    persistenceMode,
    workspaceId,
  } = useWorkspace();

  const [provider, setProvider] = useState<AiProviderChoice>(aiProvider);
  const [keyInput, setKeyInput] = useState<string>(byokKey);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-lg border border-[#334155] bg-[#111827] p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1F2937] pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#38BDF8]" strokeWidth={1.75} />
            <h2
              id="settings-modal-title"
              className="font-display text-base font-semibold text-[#F1F5F9]"
            >
              Console &amp; AI Provider Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded p-1.5 text-[#94A3B8] hover:bg-[#1F2937] hover:text-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-[#38BDF8] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setAiSettings(provider, keyInput);
            onClose();
          }}
        >
          <div>
            <label
              htmlFor="ai-provider-select"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Rebuttal Compiler Mode
            </label>
            <select
              id="ai-provider-select"
              autoFocus
              value={provider}
              onChange={(e) => setProvider(e.target.value as AiProviderChoice)}
              className="mt-1.5 w-full rounded border border-[#64748B] bg-[#0B1120] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
            >
              <option value="auto">Auto (Server Key or BYOK, Deterministic Fallback)</option>
              <option value="gemini">Google Gemini (2.5 Flash)</option>
              <option value="openai">OpenAI (GPT-4o Mini)</option>
              <option value="anthropic">Anthropic (Claude 3.5 Haiku)</option>
              <option value="deterministic">Deterministic Template Only</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="byok-api-key"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Optional BYOK API Key (Session-Only)
            </label>
            <input
              id="byok-api-key"
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="Paste Gemini, OpenAI, or Anthropic key..."
              autoComplete="off"
              className="mt-1.5 w-full rounded border border-[#64748B] bg-[#0B1120] px-3 py-2 text-sm font-mono-tabular text-[#F1F5F9] placeholder:text-[#94A3B8] focus:border-[#38BDF8] focus:outline-none"
            />
            <p className="mt-1 text-xs text-[#94A3B8]">
              Sent only via request headers for live rebuttal drafting; never written to Supabase or localStorage.
            </p>
          </div>

          <div className="flex items-center justify-between rounded border border-[#1F2937] bg-[#0F172A] px-3 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <Shield className="h-4 w-4 text-[#34D399] shrink-0" strokeWidth={1.75} />
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#F1F5F9]">Mask Cardholder Emails</p>
                <p className="text-xs text-[#94A3B8]">
                  PANs are always masked to last 4 digits on intake.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={workspace.maskPii}
              onClick={toggleMaskPii}
              className={`rounded border px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                workspace.maskPii
                  ? "border-[#34D399]/50 bg-[#34D399]/15 text-[#6EE7B7]"
                  : "border-[#334155] bg-[#111827] text-[#CBD5E1]"
              }`}
            >
              {workspace.maskPii ? "Masked" : "Visible"}
            </button>
          </div>

          <div className="rounded border border-[#1F2937] bg-[#0B1120] px-3 py-2 text-xs text-[#94A3B8] flex items-center justify-between gap-2">
            <span>Workspace ID: {workspaceId}</span>
            <span className="font-mono-tabular text-[#38BDF8] uppercase">
              {persistenceMode}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[#334155] bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#1E293B] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded border border-[#38BDF8]/40 bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-[#0B1120] hover:bg-[#7DD3FC] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
