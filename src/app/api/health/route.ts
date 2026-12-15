import { NextResponse } from "next/server";
import { getAvailableAiCapabilities } from "@/lib/ai/client";
import { isSupabaseConfigured, sbFetch } from "@/lib/storage/supabase-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabaseConfigured = isSupabaseConfigured();
  let supabaseReachable = false;

  if (supabaseConfigured) {
    try {
      await sbFetch("disputeguard_workspaces?select=id&limit=1");
      supabaseReachable = true;
    } catch {
      supabaseReachable = false;
    }
  }

  return NextResponse.json({
    ok: true,
    service: "disputeguard",
    timestamp: new Date().toISOString(),
    persistence: supabaseReachable
      ? "supabase"
      : supabaseConfigured
        ? "supabase_degraded_local_fallback"
        : "local_only",
    ai: getAvailableAiCapabilities(),
  });
}
