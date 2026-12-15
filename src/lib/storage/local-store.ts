import { createSeedWorkspace } from "../data/seed";
import { DisputeGuardWorkspace, DisputeGuardWorkspaceSchema } from "./types";

const WORKSPACE_STORAGE_KEY = "disputeguard.workspace.v1";
const WORKSPACE_ID_KEY = "disputeguard.workspaceId";

export function getOrCreateLocalWorkspaceId(): string {
  if (typeof window === "undefined") return "default";
  const existing = window.localStorage.getItem(WORKSPACE_ID_KEY);
  if (existing && /^[a-zA-Z0-9_-]{4,32}$/.test(existing)) {
    return existing;
  }
  const generated = `ws-${Math.random().toString(36).slice(2, 10)}`;
  window.localStorage.setItem(WORKSPACE_ID_KEY, generated);
  return generated;
}

export function loadWorkspaceFromLocal(): DisputeGuardWorkspace {
  if (typeof window === "undefined") {
    return createSeedWorkspace();
  }
  const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
  if (!raw) {
    const seed = createSeedWorkspace();
    saveWorkspaceToLocal(seed);
    return seed;
  }
  try {
    const parsed = JSON.parse(raw);
    return DisputeGuardWorkspaceSchema.parse(parsed);
  } catch {
    const seed = createSeedWorkspace();
    saveWorkspaceToLocal(seed);
    return seed;
  }
}

export function saveWorkspaceToLocal(workspace: DisputeGuardWorkspace): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(workspace));
  } catch {
    // Ignore storage quota errors in restricted browsing contexts
  }
}
