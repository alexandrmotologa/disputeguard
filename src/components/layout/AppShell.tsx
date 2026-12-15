"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  FileSearch,
  Menu,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sliders,
  X,
} from "lucide-react";
import { useWorkspace } from "@/lib/storage/store";
import { ActionLoader } from "../shared/ActionLoader";
import { SettingsModal } from "./SettingsModal";

const NAV_ITEMS = [
  { href: "/", label: "Command Center", icon: ShieldAlert },
  { href: "/workbench", label: "Workbench", icon: FileSearch },
  { href: "/analytics", label: "EV Analytics", icon: Activity },
  { href: "/policies", label: "Policies & Exports", icon: Sliders },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    persistenceMode,
    resetWorkspace,
    busyLabel,
    toasts,
    dismissToast,
  } = useWorkspace();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const persistenceLabel =
    persistenceMode === "supabase"
      ? "Supabase Synced"
      : persistenceMode === "syncing"
        ? "Syncing..."
        : "Local Store";

  return (
    <div className="min-h-dvh flex flex-col bg-[#0B1120] text-[#F1F5F9]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-[#38BDF8] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-[#0B1120]"
      >
        Skip to main content
      </a>
      <header className="no-print sticky top-0 z-40 border-b border-[#1F2937] bg-[#0B1120]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-6 min-w-0">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-[#38BDF8] rounded shrink-0"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[#38BDF8]/40 bg-[#111827] text-[#38BDF8]">
                <ShieldAlert className="h-4 w-4" strokeWidth={1.75} />
              </span>
              <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
                DisputeGuard
              </span>
            </Link>

            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-1"
            >
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#38BDF8] ${
                      active
                        ? "bg-[#111827] text-[#38BDF8] border border-[#334155]"
                        : "text-[#CBD5E1] hover:bg-[#111827] hover:text-[#F1F5F9] border border-transparent"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden lg:inline-flex items-center rounded border border-[#1F2937] bg-[#111827] px-2.5 py-1 text-xs font-mono-tabular text-[#94A3B8] whitespace-nowrap shrink-0">
              {persistenceLabel}
            </span>

            {busyLabel ? <ActionLoader label={busyLabel} compact /> : null}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2937] bg-[#111827] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#334155] hover:text-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-[#38BDF8] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span className="hidden sm:inline">Settings</span>
            </button>

            <button
              type="button"
              disabled={Boolean(busyLabel)}
              onClick={() => void resetWorkspace()}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-[#1F2937] bg-[#111827] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#334155] hover:text-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-[#38BDF8] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>Reset Demo</span>
            </button>

            <button
              type="button"
              aria-label={mobileNavOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen((prev) => !prev)}
              className="inline-flex md:hidden items-center justify-center rounded-md border border-[#1F2937] bg-[#111827] p-2 text-[#CBD5E1] hover:text-[#F1F5F9] cursor-pointer"
            >
              {mobileNavOpen ? (
                <X className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Menu className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>
          </div>
        </div>

        {mobileNavOpen ? (
          <div className="border-t border-[#1F2937] bg-[#0F172A] px-4 py-3 md:hidden">
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1.5">
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileNavOpen(false)}
                    className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap ${
                      active
                        ? "bg-[#111827] text-[#38BDF8] border border-[#334155]"
                        : "text-[#CBD5E1] hover:bg-[#111827]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  void resetWorkspace();
                }}
                className="mt-1 flex items-center gap-2 rounded-md border border-[#1F2937] bg-[#111827] px-3 py-2 text-sm font-medium text-[#CBD5E1] whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>Reset Demo</span>
              </button>
            </nav>
          </div>
        ) : null}
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 focus:outline-none">
        {children}
      </main>

      {toasts.length > 0 ? (
        <div
          aria-live="polite"
          className="no-print fixed bottom-4 right-4 z-50 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2"
        >
          {toasts.map((t) => {
            const toneClass =
              t.tone === "error"
                ? "border-[#F87171]/50 bg-[#1F1215] text-[#FECACA]"
                : t.tone === "warning"
                  ? "border-[#FBBF24]/50 bg-[#1C180D] text-[#FDE68A]"
                  : t.tone === "success"
                    ? "border-[#34D399]/50 bg-[#0D1E18] text-[#A7F3D0]"
                    : "border-[#38BDF8]/50 bg-[#0F172A] text-[#BAE6FD]";
            return (
              <div
                key={t.id}
                className={`flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs shadow-xl ${toneClass}`}
              >
                <div className="min-w-0">
                  <p className="font-semibold">{t.title}</p>
                  {t.detail ? (
                    <p className="mt-0.5 opacity-90 leading-relaxed">{t.detail}</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => dismissToast(t.id)}
                  className="rounded p-0.5 opacity-75 hover:opacity-100 cursor-pointer shrink-0"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            );
          })}
        </div>
      ) : null}

      {settingsOpen ? (
        <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      ) : null}
    </div>
  );
}
