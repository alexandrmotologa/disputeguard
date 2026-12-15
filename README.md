# DisputeGuard

Chargeback compelling-evidence compiler, representment expected-value calculator, and bank rebuttal dossier generator for payment operations and finance teams.

## Overview

DisputeGuard helps merchants and SaaS finance teams triage incoming card disputes before network deadlines expire. Instead of fighting low-value chargebacks at a net loss or submitting unstructured screenshots, DisputeGuard runs deterministic math on processor fees, checks Visa Compelling Evidence 3.0 and reason-code gates against raw transaction logs, prevents raw PAN leaks, and builds verifiable bank rebuttal dossiers.

### Ecosystem Positioning (0% Overlap)

Within the FinOps toolset in `B:\workgit`, each project covers a separate operational boundary:

- `reconcileai`: Accounts Payable 3-way matching across supplier invoices, purchase orders, and packing slips.
- `claimguard`: Real-time LLM semantic claim-verification reverse proxy.
- `arautopilot`: Accounts Receivable overdue B2B invoice collections and P1-incident dunning holds.
- `expensepilot`: Employee travel, per-diem, and receipt compliance checks.
- `payrollguard`: Pre-close payroll variance auditing and IBAN collision checks.
- `disputeguard`: Card network chargeback triage, Visa CE 3.0 prior-order matching, representment EV calculation, and bank rebuttal export.

## Core Capabilities

- **Integer-Cent Representment EV Engine:** Evaluates `NetEV` in integer cents across both `non_refundable_challenge_fee` and `refunded_on_win` fee models, factoring optional unrecovered COGS and computing exact break-even win probability `p*`. Low-value disputes where fees exceed expected recovery are flagged `RECOMMEND_CONCEDE`.
- **Visa Compelling Evidence 3.0 & Reason-Code Matrix:** Enforces deterministic rules for `Visa 10.4` (2+ prior undisputed transactions settled 120 to 365 days prior with 2+ shared identifiers), `Visa 13.1 / MC 4855` (tracking and delivery prior to dispute date), `Visa 13.2 / MC 4853` (terms acceptance and post-billing activity without prior cancellation), and `MC 4837`.
- **Verbatim Log Grounding & PCI Guard:** Rejects Luhn-valid full card PANs and CVV strings on intake, parses `CSV`, `JSON`, `TXT`, and `MD` evidence logs up to 4 MB, and verifies every IP address, tracking number, transaction ID, and UTC timestamp in generated rebuttals against ingested logs.
- **Forensic Split-View Console:** Built on a high-contrast dark palette (`#0B1120`, `#111827`, `#38BDF8`, `#34D399`) with an Inbox-to-Forensic Split View on `/`, deep log inspection on `/workbench`, fee/threshold simulation on `/analytics`, and network policy and export tools on `/policies`.
- **Resilient AI & Persistence:** Supports server-configured Gemini, OpenAI, or Anthropic keys as well as client-supplied BYOK headers, backed by Zod schema validation, rate limiting, and an instant deterministic template fallback. Persists workspaces, audit logs, and outbox dispatches to isolated `disputeguard_*` tables in Supabase with `localStorage` fallback.

## Tech Stack

- **Framework:** Next.js 16 (App Router), React 19, TypeScript
- **Styling:** Tailwind CSS v4, `Space Grotesk`, `Inter`, `JetBrains Mono`
- **Validation & Testing:** Zod, Vitest
- **Persistence & Deployment:** Supabase Postgres (RLS server-secret gated), Vercel

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and configure optional Supabase, AI provider, or webhook keys.
3. Run the test suite, typecheck, and development server:
   ```bash
   npm test
   npm run typecheck
   npm run dev
   ```

## Documentation

- [System Architecture](docs/ARCHITECTURE.md)
- [Compelling Evidence 3.0 & Network Rules](docs/CE3_RULES.md)
- [Supabase Schema](docs/supabase_schema.sql)

## License

MIT License. See [LICENSE](LICENSE).
