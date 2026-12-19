<p align="center">
  <img src="docs/images/logo.png?raw=true" alt="DisputeGuard Logo" width="130" style="border-radius: 24px;" />
</p>

<h1 align="center">DisputeGuard</h1>

<p align="center">
  <strong>Chargeback compelling-evidence compiler, integer-cent representment EV calculator, and bank rebuttal dossier generator.</strong>
</p>

<p align="center">
  <a href="https://disputeguard-red.vercel.app"><img src="https://img.shields.io/badge/demo-live-0284c7?style=flat-square" alt="Live Demo" /></a>
  <a href="https://nextjs.org"><img src="https://img.shields.io/badge/Next.js-16-0f172a?style=flat-square" alt="Next.js 16" /></a>
  <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-5.8-1d4ed8?style=flat-square" alt="TypeScript" /></a>
  <a href="https://vitest.dev"><img src="https://img.shields.io/badge/Vitest-19%20passed-059669?style=flat-square" alt="Vitest" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-334155?style=flat-square" alt="MIT License" /></a>
</p>

## Live Demo

DisputeGuard is deployed at [disputeguard-red.vercel.app](https://disputeguard-red.vercel.app) with Supabase Postgres persistence and deterministic fallback execution.

<p align="center">
  <img src="docs/images/disputeguard_demo.gif" alt="DisputeGuard Live Workflow Demo" width="900" />
</p>

## Overview

DisputeGuard helps merchants and SaaS finance teams triage incoming card disputes before network evidence deadlines expire. Instead of contesting low-value chargebacks at a net loss or submitting unordered screenshots, DisputeGuard calculates exact representment Expected Value (EV) in integer cents, checks Visa Compelling Evidence 3.0 and reason-code gates against raw transaction logs, blocks raw PCI PAN leaks, and compiles bank-ready A4 rebuttal dossiers upon Finance sign-off.

### Ecosystem Positioning (0% Overlap)

Within the FinOps toolset, each repository covers a distinct operational boundary:

- [reconcileai](https://github.com/alexandrmotologa/reconcileai): Accounts Payable 3-way matching across supplier invoices, purchase orders, and packing slips.
- [claimguard](https://github.com/alexandrmotologa/claimguard): Real-time LLM semantic claim-verification reverse proxy.
- [arautopilot](https://github.com/alexandrmotologa/arautopilot): Accounts Receivable overdue B2B invoice collections and P1-incident dunning holds.
- [expensepilot](https://github.com/alexandrmotologa/expensepilot): Employee travel, per-diem, and receipt compliance checks.
- [payrollguard](https://github.com/alexandrmotologa/payrollguard): Pre-close payroll variance auditing and IBAN collision checks.
- `disputeguard`: Card network chargeback triage, Visa CE 3.0 prior-order matching, representment EV calculation, and bank rebuttal export.

## Core Capabilities

- **Integer-Cent Representment EV Engine:** Computes `NetEV` in integer cents across both `non_refundable_challenge_fee` (`p* = F / A`) and `refunded_on_win` (`p* = F / (A + F)`) fee models, with optional unrecovered COGS. Low-value disputes where processor fees outweigh expected recovery are flagged `RECOMMEND_CONCEDE`.
- **Visa Compelling Evidence 3.0 & Reason-Code Matrix:** Enforces deterministic rules for `Visa 10.4` (2+ prior undisputed transactions settled 120 to 365 days prior with 2+ shared identifiers), `Visa 13.1 / MC 4855` (tracking and delivery prior to dispute date), `Visa 13.2 / MC 4853` (terms acceptance and post-billing activity without prior cancellation), and `MC 4837`.
- **Verbatim Log Grounding & PCI Guard:** Rejects Luhn-valid full card PANs and CVV strings on intake, parses `CSV`, `JSON`, `TXT`, and `MD` evidence logs up to 4 MB (including multi-order CE 3.0 CSV rows), and verifies every IPv4/IPv6 address, device fingerprint, email, tracking number, order ID, and UTC timestamp in generated rebuttals against ingested source logs.
- **Forensic Split-View Console:** Built on a dark palette (`#0B1120`, `#111827`, `#38BDF8`, `#34D399`) featuring an Inbox-to-Forensic Split View on `/`, log citation highlighting and Finance SHA-256 dossier locking on `/workbench`, fee/threshold simulation on `/analytics`, and network policy plus CSV/JSON/A4 exports on `/policies`.
- **Resilient AI & Persistence:** Supports server-configured Gemini, OpenAI, or Anthropic keys as well as session-only BYOK headers, backed by Zod schema validation, rate limiting, anti-SSRF webhook validation, and an instant deterministic template fallback. Persists workspaces, audit logs, and outbox messages to isolated `disputeguard_*` tables in Supabase with `localStorage` fallback.

## Screenshots

| Command Center (Inbox-to-Forensic Split View) | Evidence Compiler & CE 3.0 Workbench |
| :---: | :---: |
| <img src="docs/images/disputeguard_command_center.png" alt="Command Center" width="460" /> | <img src="docs/images/disputeguard_workbench.png" alt="Workbench" width="460" /> |

| EV Threshold & Break-Even Simulator | Policies & Bank Exports | Mobile Responsive View (`375px`) |
| :---: | :---: | :---: |
| <img src="docs/images/disputeguard_analytics.png" alt="EV Analytics" width="320" /> | <img src="docs/images/disputeguard_policies.png" alt="Policies and Exports" width="320" /> | <img src="docs/images/disputeguard_mobile.png" alt="Mobile Command Center" width="180" /> |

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
2. Copy `.env.example` to `.env.local` and configure optional Supabase, AI provider, or HTTPS webhook keys.
3. Run the test suite, typecheck, linter, and development server:
   ```bash
   npm test
   npm run typecheck
   npm run lint
   npm run dev
   ```

## Documentation

- [System Architecture](docs/ARCHITECTURE.md)
- [Compelling Evidence 3.0 & Network Rules](docs/CE3_RULES.md)
- [Supabase Schema](docs/supabase_schema.sql)

## License

MIT License. See [LICENSE](LICENSE).
