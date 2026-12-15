import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSeedWorkspace } from "@/lib/data/seed";
import { assertNoPciLeak } from "@/lib/domain/pci-guard";
import {
  isSupabaseConfigured,
  loadWorkspaceFromSupabase,
  sanitizeWorkspaceId,
  saveWorkspaceToSupabase,
  updateActiveCaseInSupabase,
} from "@/lib/storage/supabase-server";
import { DisputeGuardWorkspaceSchema } from "@/lib/storage/types";

export const dynamic = "force-dynamic";

const SaveWorkspacePayloadSchema = z.object({
  workspaceId: z.string().min(1).max(64).optional(),
  workspace: DisputeGuardWorkspaceSchema,
});

const PatchActiveCaseSchema = z.object({
  workspaceId: z.string().min(1).max(64).optional(),
  activeCaseId: z.string().min(1).max(64),
});

export async function GET(req: NextRequest) {
  const workspaceId = sanitizeWorkspaceId(
    req.nextUrl.searchParams.get("workspaceId")
  );

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      source: "seed",
      workspaceId,
      workspace: createSeedWorkspace(),
    });
  }

  try {
    const workspace = await loadWorkspaceFromSupabase(workspaceId);
    return NextResponse.json({
      source: "supabase",
      workspaceId,
      workspace,
    });
  } catch (err) {
    return NextResponse.json(
      {
        source: "seed_fallback",
        workspaceId,
        workspace: createSeedWorkspace(),
        warning: err instanceof Error ? err.message : "Supabase unavailable",
      },
      { status: 200 }
    );
  }
}

export async function PUT(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = SaveWorkspacePayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Workspace payload validation failed.",
        issues: parsed.error.issues.slice(0, 5),
      },
      { status: 400 }
    );
  }

  try {
    for (const c of parsed.data.workspace.cases) {
      assertNoPciLeak(c.rawLogs, `case ${c.caseRef} logs`);
      assertNoPciLeak(c.maskedPan, `case ${c.caseRef} card reference`);
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "PCI safety check failed." },
      { status: 400 }
    );
  }

  const workspaceId = sanitizeWorkspaceId(parsed.data.workspaceId);

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      saved: true,
      source: "local_only",
      workspaceId,
      workspace: parsed.data.workspace,
    });
  }

  try {
    const saved = await saveWorkspaceToSupabase(workspaceId, parsed.data.workspace);
    return NextResponse.json({
      saved: true,
      source: "supabase",
      workspaceId,
      workspace: saved,
    });
  } catch (err) {
    return NextResponse.json(
      {
        saved: false,
        source: "local_fallback",
        error: err instanceof Error ? err.message : "Failed to save to Supabase.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = PatchActiveCaseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid activeCaseId payload." },
      { status: 400 }
    );
  }

  const workspaceId = sanitizeWorkspaceId(parsed.data.workspaceId);
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ updated: true, source: "local_only", workspaceId });
  }

  try {
    await updateActiveCaseInSupabase(workspaceId, parsed.data.activeCaseId);
    return NextResponse.json({ updated: true, source: "supabase", workspaceId });
  } catch (err) {
    return NextResponse.json(
      {
        updated: false,
        error: err instanceof Error ? err.message : "Failed to update active case.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const workspaceId = sanitizeWorkspaceId(
    req.nextUrl.searchParams.get("workspaceId")
  );
  const seed = createSeedWorkspace();

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      reset: true,
      source: "local_only",
      workspaceId,
      workspace: seed,
    });
  }

  try {
    const saved = await saveWorkspaceToSupabase(workspaceId, seed);
    return NextResponse.json({
      reset: true,
      source: "supabase",
      workspaceId,
      workspace: saved,
    });
  } catch (err) {
    return NextResponse.json(
      {
        reset: false,
        error: err instanceof Error ? err.message : "Failed to reset workspace.",
      },
      { status: 500 }
    );
  }
}
