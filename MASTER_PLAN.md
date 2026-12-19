# `disputeguard`: Architecture, Engineering and Vercel Deployment Master Plan

> Chargeback compelling-evidence compiler, dispute EV calculator, and bank rebuttal dossier generator.
> Target positioning: Applied AI Engineer, FinOps & Payments Automation Architect, Full-Stack Engineer.
> Ecosystem synergy: Dedicated to incoming payment card disputes and Visa Compelling Evidence 3.0, maintaining 0% overlap with [reconcileai](https://github.com/alexandrmotologa/reconcileai) (accounts payable 3-way matching), [claimguard](https://github.com/alexandrmotologa/claimguard) (LLM streaming claim-verification reverse proxy), [arautopilot](https://github.com/alexandrmotologa/arautopilot) (B2B accounts receivable dunning), [expensepilot](https://github.com/alexandrmotologa/expensepilot) (employee travel and receipt compliance), and [payrollguard](https://github.com/alexandrmotologa/payrollguard) (pre-close payroll variance auditing).

## 1. Executive Summary and Strategic Positioning

### 1.1 Real-World Business Problem
Online merchants and SaaS businesses lose 40% to 60% of friendly-fraud chargebacks (Visa `10.4` / `13.1` / `13.2`, Mastercard `4837` / `4855` / `4853`, Stripe and Adyen disputes) due to three recurring execution gaps:
1. **Missed network deadlines and weak proof:** Payment processors give strict 7-day to 14-day evidence windows, yet support and finance teams assemble unordered screenshots that fail Visa Compelling Evidence 3.0 requirements.
2. **Negative-EV challenges:** Teams routinely spend manual hours fighting $12 to $20 disputes where non-refundable $15 to $25 representment fees make contesting mathematically unprofitable even at high win rates.
3. **Scattered identity and delivery logs:** Proving cardholder match requires tying together order records, IP/device session logs, 2+ prior undisputed orders (Compelling Evidence 3.0), courier delivery tracking, and refund policy acceptance timestamps.

### 1.2 Ecosystem Positioning (0% Overlap)
Comparison against companion public repositories confirms zero functional overlap:
- [reconcileai](https://github.com/alexandrmotologa/reconcileai): Performs 3-way supplier invoice, PO, and packing slip reconciliation for Accounts Payable.
- [claimguard](https://github.com/alexandrmotologa/claimguard): Acts as a real-time LLM semantic claim-verification reverse proxy.
- [arautopilot](https://github.com/alexandrmotologa/arautopilot): Manages overdue B2B invoice collections, partial wire reconciliation, and P1-incident dunning holds.
- [expensepilot](https://github.com/alexandrmotologa/expensepilot): Audits employee travel, per-diem allowances, and receipt policy compliance.
- [payrollguard](https://github.com/alexandrmotologa/payrollguard): Executes pre-close payroll variance checks, IBAN collision detection, and pro-rata salary validation.
- `disputeguard` (this project): Automates **card network chargeback triage and rebuttal assembly**. It calculates exact representment Expected Value (EV) against processor dispute fees, enforces Visa Compelling Evidence 3.0 rules deterministically, extracts verbatim timestamps/IPs from uploaded transaction and courier logs, guards against raw PCI PAN leaks, and produces bank-ready A4 rebuttal dossiers upon Finance sign-off.

### 1.3 Portfolio and GitHub Positioning
- GitHub metadata coupling (12 topics across 4 dimensions):
  - Primary Domain: `chargeback-automation`, `finops`, `payment-disputes`, `fraud-ops`
  - Protocols / Formats: `json-schema`, `pdf-export`, `csv-ingestion`
  - Engineering Patterns: `evidence-grounded-ai`, `deterministic-roi-engine`, `human-in-the-loop`
  - Stack / Category: `nextjs`, `typescript`, `supabase`
- 90-second demo workflow: Load or upload a batch of payment disputes with raw order/IP/tracking logs (`JSON/CSV/TXT`), see `disputeguard` immediately flag a $14 dispute as `RECOMMEND_CONCEDE` (saving the $15 fee), qualify a $480 Visa `10.4` dispute under **CE 3.0** using 2 prior verified IP-matched orders with verbatim log citations, and export a formatted A4 bank rebuttal packet upon Finance approval.

## 2. System Architecture

```text
+-----------------------------------------------------------------------+
|         Dispute Intake (Reason Code + Order, Auth & Courier Logs)     |
|   CSV / JSON / TXT Log Upload (<= 4 MB) or Multi-Dispute Seed Batch   |
+-----------------------------------------------------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------+
|       Deterministic CE 3.0 Rule Verifier & Representment EV Engine    |
|                                                                       |
|  +-----------------------------+     +-----------------------------+  |
|  | Representment ROI Engine    |---->| Visa CE 3.0 / Network Matrix|  |
|  | - Integer-cent NetEV math   |     | - 2+ prior undisputed tx    |  |
|  | - Auto CONCEDE vs CONTEST   |     | - Same IP/device/email link |  |
|  | - Countdown SLA urgency     |     | - Courier POD + policy log  |  |
|  +-----------------------------+     +-----------------------------+  |
|                                                    |                  |
|                                                    v                  |
|  +-----------------------------------------------------------------+  |
|  |         Dual AI Rebuttal Writer & Verbatim Log Verifier         |  |
|  |  - Gemini / OpenAI / Anthropic Server or BYOK + template engine |  |
|  |  - Substring check: every IP, timestamp, tracking ID verified   |  |
|  +-----------------------------------------------------------------+  |
+-------------------------------------|---------------------------------+
                                      |
             +------------------------+------------------------+
             v                                                 v
+-------------------------------+         +-----------------------------+
|  Supabase Postgres + Outbox   |         |  Finance Gate & Bank Export |
|  - Isolated disputeguard_*    |         |  - Contest / Concede Gate   |
|    tables with RLS enabled    |         |  - A4 Bank Rebuttal Dossier |
|  - Rate Limits & Audit Log    |         |  - Stripe/Adyen JSON Export |
+-------------------------------+         +-----------------------------+
```

## 3. Mathematical, Algorithmic and Domain Rules

### 3.1 Representment Expected Value (EV) Calculator
All monetary amounts are represented and calculated in integer cents (`number` rounded to integers) to avoid floating-point rounding drift.

Given disputed amount $A$ (cents), processor representment fee $F$ (cents, default `1500` = `$15.00`), win probability $p_{\text{win}} \in [0, 1]$ derived from verified evidence completeness, and optional unrecovered COGS/fulfillment loss $C_{\text{cog}} \ge 0$ (cents, incurred when physical goods are already lost):
- **`non_refundable_challenge_fee`** (e.g., Stripe standard $15 dispute fee kept regardless of outcome, or non-returned fee):
  $$\text{NetEV} = \text{round}(A \cdot p_{\text{win}}) - F - \text{round}(C_{\text{cog}} \cdot (1 - p_{\text{win}}))$$
  Break-even win probability (when $C_{\text{cog}} = 0$):
  $$p^* = \min\left(1, \frac{F}{A}\right)$$
- **`refunded_on_win`** (processor refunds $F$ when merchant wins representment):
  $$\text{NetEV} = \text{round}(A \cdot p_{\text{win}}) - \text{round}(F \cdot (1 - p_{\text{win}})) - \text{round}(C_{\text{cog}} \cdot (1 - p_{\text{win}}))$$
  Break-even win probability (when $C_{\text{cog}} = 0$):
  $$p^* = \frac{F}{A + F}$$
- **ROI Decision & Edge Cases:**
  - If `deadlineUtc <= asOfUtc`: status is **`WINDOW_CLOSED`** (cannot submit new evidence).
  - If $A \le 0$: $p^* = 1$, recommendation is **`RECOMMEND_CONCEDE`**.
  - If $F = 0$ and $\text{NetEV} > 0$: $p^* = 0$.
  - If $\text{NetEV} \le 0$ or ($A < F$ under `non_refundable_challenge_fee`): engine flags **`RECOMMEND_CONCEDE`**, showing the exact dollar loss prevented by conceding early.
  - Otherwise, if critical CE 3.0 / mandatory evidence gates pass and $\text{NetEV} > 0$: engine flags **`RECOMMEND_CONTEST`**. If $\text{NetEV} > 0$ but evidence gates are incomplete, engine flags **`NEEDS_EVIDENCE`**.

### 3.2 Visa Compelling Evidence 3.0 & Network Reason-Code Checklist
Evaluates deterministic evidence gates per card network reason code:
- **`Visa 10.4` (Other Fraud / Card-Absent CE 3.0):**
  - Requires at least **2 prior undisputed transactions** (`status === "settled"`, never previously disputed or refunded) settled between **120 and 365 days inclusive** (`120 <= daysBeforeDispute <= 365`) prior to the disputed transaction date.
  - Each qualifying prior transaction must share at least **2 distinct core cardholder identifiers** with the disputed order from: `ipAddress`, `deviceFingerprint`, `customerEmail`, `shippingAddress` (normalized by trimming, lowercasing, and collapsing whitespace).
  - Optional strictness policy toggle: require `ipAddress` or `deviceFingerprint` as one of the 2 matched identifiers (recommended under Visa CE 3.0 rules).
- **`MC 4837` (Mastercard No Cardholder Authorization):**
  - Evaluates identity and device linkage (`ipAddress` / `deviceFingerprint` / `customerEmail` match on prior undisputed orders), plus `AVS/CVV` or `3DS` authentication evidence and delivery proof where physical shipping applies. Flags clearly when Visa CE 3.0 prior-order linkage is present vs. 3DS liability-shift evidence.
- **`Visa 13.1` / `MC 4855` (Merchandise or Services Not Received):**
  - Requires non-empty `carrierTrackingNumber`, valid `deliveredTimestampUtc` strictly prior to `openedAtUtc`, and shipping destination token overlap against the invoice `shippingAddress`.
- **`Visa 13.2` / `MC 4853` (Cancelled Recurring / Subscription Dispute):**
  - Requires `termsAcceptedTimestampUtc <= disputedOrderTimestampUtc`, `postBillingSessionActivityCount > 0`, and no pre-billing cancellation event (`cancellationEventTimestampUtc` absent or after billing).

### 3.3 Verbatim Log Grounding Invariant & Edge Cases
- Every ingested log bundle (`JSON`, `CSV`, `TXT`, `MD`) is normalized and indexed into exact verbatim tokens (IPv4/IPv6 addresses, tracking numbers, transaction IDs, UTC ISO timestamps, device hashes).
- Every IP address, tracking ID, transaction reference, and UTC timestamp cited inside an AI-generated or template-generated rebuttal is checked by exact case-sensitive or normalized substring match against the case's ingested source logs and verified structured fields.
- Any unverified token or hallucinated identifier is automatically stripped from the final rebuttal, logged in `unverifiedClaimsStripped`, and lowers the evidence confidence indicator so analysts never submit fabricated logs to an acquiring bank.

### 3.4 SLA Countdown Buckets
Relative to reference clock `asOfUtc` (live clock in browser, deterministic reference in tests):
- `remainingMs <= 0`: `EXPIRED` (window closed)
- `remainingMs <= 24h`: `CRITICAL` (< 24h remaining)
- `remainingMs <= 72h`: `URGENT` (24h to 72h remaining)
- `remainingMs > 72h`: `STANDARD`

### 3.5 Security, PCI Guardrails and Validation
- **PCI Data Protection:** Rejects raw Luhn-valid 13 to 19 digit card PANs (including space or hyphen separated numbers) and explicit CVV/CVC tokens (`cvv=`, `cvc:`, `security_code`) on intake and upload with an explicit PCI DSS safety error; only masked card references (`•••• 4242`) are permitted.
- **Upload & Text Limits:** Log and dispute file uploads capped at `4 MB` (`JSON`, `CSV`, `TXT`, `MD`); extracted log text capped at `25,000` characters per dispute case; max `200` cases per batch import.
- **CSV Export Hardening:** RFC-4180 quoting with formula-injection neutralization (prefixing values starting with `=`, `+`, `-`, `@`, `\t`, `\r` with `'`).
- **Rate Limiting:** Per-IP and global caps via Supabase (`disputeguard_rate_limits`: 5 AI rebuttal drafts per 2 minutes, 25/day per hashed IP, 120/day global cap) with automatic in-memory fallback and instant deterministic template fallback.
- **Anti-SSRF Guard:** Outbound webhook URLs (`Slack #finops-disputes`, custom HTTPS endpoints) must be `https://`, contain no embedded credentials, resolve no private/loopback/link-local/cloud-metadata IP ranges (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`, `fe80::/10`).

## 4. Core Workflows, Human Gates and UI Routes

1. `/` (**Disputes Command Center**):
   - Inbox-to-Forensic Split View: urgent SLA countdown queue on the left (`Visa 10.4`, `13.1`, `13.2`, `MC 4837`, `4855`, `4853`) and live **EV Break-Even Calculator + CE 3.0 Proof Preview** on the right.
   - Compact header status bar + Autopilot vs. Human Matrix + Audit Trail & Outbox.
2. `/workbench` (**Evidence Compiler & CE 3.0 Inspector**):
   - Select or upload dispute log bundle (`JSON/CSV/TXT/MD`), inspect side-by-side Reason Code Checklist, clickable verbatim log citations (highlighting matching prior IP/device orders in the raw log viewer), EV sensitivity breakdown, and AI/deterministic rebuttal draft with verbatim verification badge.
   - Human Gate: Finance Analyst confirms **"Contest & Lock Dossier"** or **"Concede (Negative EV)"**, queuing the action into the Audit Trail & Outbox.
3. `/analytics` (**Win-Rate ROI & Reason-Code Simulator**):
   - Interactive threshold explorer tuning dispute fees (`$15` vs `$25` vs custom), fee refund modes, COGS recovery sliders, win probability curves, break-even curves, and friendly-fraud repeat-offender flagging.
4. `/policies` (**Network Rules, Fee Models & Exports**):
   - Configure fee refund behavior, CE 3.0 strictness toggles (require IP/device match, auto-concede below break-even), export A4 Printable Rebuttal Dossier (`.txt` / `.md` / Print A4), processor-ready JSON (`Stripe`/`Adyen` compatible evidence bundle), and full dispute ledger RFC-4180 CSV.

## 5. UX, Visual Design Identity, Accessibility and Persistence

- **Design Genre & Palette:** Dark-Mode Forensic FinOps Console built natively on Obsidian Carbon (`#0B1120`), elevated Graphite panels (`#111827`), `1px` slate dividers (`#1F2937`), Ice Cyan primary accents (`#38BDF8`), Recovery Mint (`#34D399`), Negative-EV Amber (`#FBBF24`), and Critical SLA Coral (`#F87171`).
- **Typography Pairing:** `Space Grotesk` tactical headers paired with `Inter` body controls and `JetBrains Mono` (`tabular-nums`) for cents, representment EV, IPv4 addresses, and UTC timestamps.
- **UI Standards:** Clean English-only FinOps SaaS UI (`EN`), `tabular-nums` on all currency amounts, win rates, and UTC timestamps, `white-space: nowrap; flex-shrink: 0` on all buttons, pills, and SLA badges. Zero decorative eyebrow labels, zero thick left accent stripes, zero horizontal overflow from `320px` to `1920px`, WCAG 2.1 AA contrast and keyboard focus management.
- **Persistence:** Isolated `disputeguard_*` tables in Supabase Postgres with RLS secret gate + per-session workspace scoping and `localStorage` fallback.

## 6. Directory Structure

```text
disputeguard/
├── src/
│   ├── app/
│   │   ├── page.tsx                         # Disputes Command Center (Inbox-to-Forensic Split View)
│   │   ├── workbench/page.tsx               # Log Inspector, CE 3.0 Matrix & Rebuttal Gate
│   │   ├── analytics/page.tsx               # EV Calculator & Reason-Code Simulator
│   │   ├── policies/page.tsx                # Network Fee Rules & CSV/A4 Exports
│   │   └── api/
│   │       ├── health/route.ts
│   │       ├── workspace/route.ts
│   │       ├── webhooks/dispatch/route.ts
│   │       └── ai/
│   │           └── draft-rebuttal/route.ts
│   ├── components/
│   │   ├── layout/                          # AppShell, SettingsModal
│   │   └── shared/                          # HitlBadge, ActionLoader, RoiMeter, AuditOutbox, Toast
│   └── lib/
│       ├── ai/                              # client.ts, fallback.ts, rate-limit.ts
│       ├── domain/                          # ev-engine.ts, ce3-verifier.ts, pci-guard.ts, log-parser.ts, rebuttal.ts
│       ├── data/seed.ts                     # Realistic Visa 10.4, 13.1, 13.2 & MC disputes
│       ├── storage/                         # types.ts, supabase-server.ts, local-store.ts, store.tsx
│       └── utils/                           # download.ts, security.ts
├── docs/
│   ├── ARCHITECTURE.md
│   ├── CE3_RULES.md
│   ├── supabase_schema.sql
│   └── images/
├── tests/                                   # Vitest EV math, CE 3.0, PCI guard & rebuttal tests
├── .env.example
├── .gitignore
├── LICENSE
├── package.json
├── README.md
└── MASTER_PLAN.md
```

## 7. Implementation and Verification Roadmap

1. **Phase 1: Ecosystem Positioning, GitHub Setup & Docs**
   - Confirm 0% overlap with companion repositories, refine `MASTER_PLAN.md`, create public GitHub repo with About and 12 topics, add `LICENSE`, `.env.example`, `README.md`, and `docs/`.
2. **Phase 2: Representment EV, CE 3.0 Verifier, Log Parser & PCI Guard (`src/lib/domain/`, `tests/`)**
   - Build exact integer-cent EV calculations, CE 3.0 prior-order matching, Luhn full-PAN rejection guard, CSV/JSON/TXT log ingestion, and verbatim log citation verifier with full Vitest coverage.
3. **Phase 3: Rebuttal API, Rate Limits & Persistence (`src/lib/ai/`, `src/lib/storage/`, `src/app/api/`)**
   - Apply Supabase schema migration (`disputeguard_*` tables in Supabase Postgres), implement `/api/ai/draft-rebuttal` with Zod validation and deterministic template fallback, anti-SSRF webhooks, and workspace API.
4. **Phase 4: Forensic FinOps Console UI, Exports & Policies (`src/app/`, `src/components/`)**
   - Build all 4 routes with `ActionLoader`, toast feedback, split-pane log evidence highlighter, A4 rebuttal dossier print/export, processor JSON export, and RFC-4180 CSV export.
5. **Phase 5: Audit, Accessibility & Deployment**
   - Pass `vitest run`, `tsc --noEmit`, `eslint .`, `next build`, Playwright 6-viewport verification (`320px` to `1920px`), `accesslumens` (`0` Critical/Serious), `unslop-ui` pass, and live Vercel deploy.
