# DisputeGuard Architecture

DisputeGuard is organized into four layers so domain calculations, PCI checks, and evidence verification stay isolated from UI state and external providers.

## 1. Domain Layer (`src/lib/domain/`)

- `pci-guard.ts`: Scans uploaded logs and form inputs for Luhn-valid 13 to 19 digit card numbers and labeled CVV/CVC values. Blocks unsafe payloads before persistence and masks partial card fragments to `•••• XXXX`.
- `log-parser.ts`: Parses dispute records and forensic log bundles (`JSON`, `CSV`, `TXT`, `MD`) up to 4 MB and 25,000 log characters per case. Extracts candidate IP addresses, timestamps, tracking IDs, and transaction references for highlighting.
- `ev-engine.ts`: Computes integer-cent expected value (`NetEV`), break-even win probability (`p*`), SLA countdown buckets (`EXPIRED`, `CRITICAL`, `URGENT`, `STANDARD`), and triage recommendations (`RECOMMEND_CONTEST`, `RECOMMEND_CONCEDE`, `NEEDS_EVIDENCE`, `WINDOW_CLOSED`).
- `ce3-verifier.ts`: Evaluates card network reason-code requirements (`Visa 10.4`, `Visa 13.1`, `Visa 13.2`, `MC 4837`, `MC 4855`, `MC 4853`) and computes the verified win probability from satisfied gates.
- `rebuttal.ts`: Runs exact substring verification on every IP address, tracking ID, transaction reference, and UTC timestamp cited inside generated rebuttals. Strips unverified citations and flags confidence downgrades.

## 2. AI & Rate-Limit Layer (`src/lib/ai/`)

- `client.ts`: Calls Gemini, OpenAI, or Anthropic using server environment keys or request-scoped BYOK headers (`x-disputeguard-api-key`), validating structured JSON output with Zod.
- `fallback.ts`: Generates a complete, reason-code-specific bank rebuttal grounded solely in verified case fields and extracted verbatim log lines whenever an external provider is unavailable, unconfigured, or rate-limited.
- `rate-limit.ts`: Enforces per-IP burst limits (5 requests per 2 minutes), per-IP daily limits (25/day), and global daily limits (120/day) backed by `disputeguard_rate_limits` in Supabase or in-memory buckets.

## 3. Storage & Outbox Layer (`src/lib/storage/`)

- `types.ts`: Zod schemas for workspaces, dispute cases, prior orders, audit events, outbox messages, and network policies.
- `supabase-server.ts`: Server-side PostgREST client authenticating with `x-disputeguard-server-secret` against RLS policies in `disputeguard_internal.verify_server_secret()`.
- `local-store.ts` & `store.tsx`: Client state provider that syncs workspace mutations to `/api/workspace` while preserving instant `localStorage` fallback.

## 4. Security Boundaries (`src/lib/utils/security.ts`)

- Outbound webhook dispatch (`/api/webhooks/dispatch`) validates target URLs against HTTPS-only, credential-free, and private/metadata IP blocklists (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`, `fe80::/10`) before and after DNS resolution.
- CSV exports escape RFC-4180 delimiters and neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`).
