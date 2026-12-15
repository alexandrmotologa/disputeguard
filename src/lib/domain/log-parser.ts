import {
  CardNetwork,
  DisputeCase,
  DisputeCaseSchema,
  PriorOrder,
  ReasonCode,
} from "../storage/types";
import { assertNoPciLeak, maskCardReference } from "./pci-guard";

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_LOG_CHARS = 25000;
export const MAX_BATCH_CASES = 200;

export interface ExtractedLogTokens {
  ips: string[];
  timestamps: string[];
  trackingIds: string[];
  orderRefs: string[];
}

const IPV4_RE = /\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g;
const ISO_TS_RE = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\b/g;
const TRACKING_RE = /\b(?:1Z[0-9A-Z]{8,16}|TRK-[A-Z0-9-]{4,24}|FDX-[0-9]{6,14}|DHL-[0-9]{6,14})\b/gi;
const ORDER_REF_RE = /\b(?:ORD|TXN|INV|CH|DP)-[A-Z0-9-]{3,24}\b/gi;
const DEVICE_FP_RE = /\bdfp_[a-zA-Z0-9_-]{4,64}\b/g;

export function extractLogTokens(rawLogs: string): ExtractedLogTokens {
  const unique = (arr: string[]) => Array.from(new Set(arr));
  return {
    ips: unique(rawLogs.match(IPV4_RE) ?? []),
    timestamps: unique(rawLogs.match(ISO_TS_RE) ?? []),
    trackingIds: unique(rawLogs.match(TRACKING_RE) ?? []),
    orderRefs: unique([
      ...(rawLogs.match(ORDER_REF_RE) ?? []),
      ...(rawLogs.match(DEVICE_FP_RE) ?? []),
    ]),
  };
}

export function parseRfc4180Csv(csvText: string): string[][] {
  const cleaned = csvText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }
  return rows;
}

function normalizeReasonCode(raw: string): ReasonCode {
  const trimmed = raw.trim();
  const allowed: ReasonCode[] = ["10.4", "13.1", "13.2", "4837", "4855", "4853"];
  if (allowed.includes(trimmed as ReasonCode)) {
    return trimmed as ReasonCode;
  }
  return "10.4";
}

function normalizeNetwork(raw: string, reasonCode: ReasonCode): CardNetwork {
  const lower = raw.trim().toLowerCase();
  if (lower.includes("master")) return "Mastercard";
  if (lower.includes("visa")) return "Visa";
  return reasonCode.startsWith("48") ? "Mastercard" : "Visa";
}

export interface ParsedIntakeResult {
  kind: "cases" | "raw_log_attachment";
  cases?: DisputeCase[];
  rawLogText?: string;
  extractedTokens: ExtractedLogTokens;
}

export function parseDisputeUpload(
  fileName: string,
  content: string,
  defaultFeeCents = 1500
): ParsedIntakeResult {
  const byteSize = new TextEncoder().encode(content).byteLength;
  if (byteSize > MAX_UPLOAD_BYTES) {
    throw new Error("Uploaded file exceeds the 4 MB maximum intake limit.");
  }

  assertNoPciLeak(content, `file '${fileName}'`);

  const lowerName = fileName.toLowerCase();
  if (lowerName.endsWith(".json")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new Error("Uploaded JSON file is not valid JSON.");
    }

    const items = Array.isArray(parsed)
      ? parsed
      : typeof parsed === "object" &&
          parsed !== null &&
          Array.isArray((parsed as { cases?: unknown[] }).cases)
        ? (parsed as { cases: unknown[] }).cases
        : [parsed];

    if (items.length === 0 || items.length > MAX_BATCH_CASES) {
      throw new Error(`JSON upload must contain between 1 and ${MAX_BATCH_CASES} dispute cases.`);
    }

    const cases: DisputeCase[] = items.map((item, idx) => {
      const obj = item as Record<string, unknown>;
      const rawLogs = String(obj.rawLogs ?? "").slice(0, MAX_LOG_CHARS);
      const maskedPan = maskCardReference(String(obj.maskedPan ?? "4242"));
      return DisputeCaseSchema.parse({
        ...obj,
        id: String(obj.id ?? `uploaded-${Date.now()}-${idx}`),
        maskedPan,
        rawLogs,
      });
    });

    const combinedLogs = cases.map((c) => c.rawLogs).join("\n");
    return {
      kind: "cases",
      cases,
      extractedTokens: extractLogTokens(combinedLogs),
    };
  }

  if (lowerName.endsWith(".csv")) {
    const rows = parseRfc4180Csv(content);
    if (rows.length < 2) {
      throw new Error("CSV upload must include a header row and at least one dispute row.");
    }
    const headers = rows[0].map((h) => h.toLowerCase());
    const dataRows = rows.slice(1, MAX_BATCH_CASES + 1);

    const col = (r: string[], name: string, fallback = ""): string => {
      const idx = headers.indexOf(name.toLowerCase());
      return idx >= 0 && idx < r.length ? r[idx] : fallback;
    };

    // Detect if CSV is a dispute batch (has case_ref or disputed_amount_cents) vs raw log table
    const isCaseBatch =
      headers.includes("case_ref") ||
      headers.includes("caseref") ||
      headers.includes("disputed_amount_cents");

    if (isCaseBatch) {
      const groupedByRef = new Map<string, DisputeCase>();

      dataRows.forEach((r, idx) => {
        const reasonCode = normalizeReasonCode(
          col(r, "reason_code", col(r, "reasoncode", "10.4"))
        );
        const network = normalizeNetwork(col(r, "network", ""), reasonCode);
        const amountRaw = Number(col(r, "disputed_amount_cents", "15000"));
        const feeRaw = Number(col(r, "fee_cents", String(defaultFeeCents)));
        const nowIso = new Date().toISOString();
        const rawLogs = col(r, "raw_logs", "").slice(0, MAX_LOG_CHARS);
        const caseRef = col(r, "case_ref", col(r, "caseref", `DP-CSV-${idx + 1}`));

        const priorOrders: PriorOrder[] = [];
        const multiRefs = col(r, "prior_order_refs", "")
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean);
        const multiDates = col(r, "prior_settled_dates", "")
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean);

        if (multiRefs.length > 0) {
          multiRefs.forEach((ref, poIdx) => {
            priorOrders.push({
              id: `po-${idx}-${poIdx}`,
              orderRef: ref,
              settledAtUtc: multiDates[poIdx] ?? nowIso,
              amountCents: Math.max(
                0,
                Math.round(Number.isFinite(amountRaw) ? amountRaw : 0)
              ),
              status: "settled",
              ipAddress: col(r, "ip_address", ""),
              deviceFingerprint: col(r, "device_fingerprint", ""),
              customerEmail: col(r, "customer_email", ""),
              shippingAddress: col(r, "shipping_address", ""),
            });
          });
        } else {
          const priorRef = col(r, "prior_order_ref", "");
          if (priorRef) {
            priorOrders.push({
              id: `po-${idx}-1`,
              orderRef: priorRef,
              settledAtUtc: col(r, "prior_settled_at_utc", nowIso),
              amountCents: Math.max(
                0,
                Math.round(Number.isFinite(amountRaw) ? amountRaw : 0)
              ),
              status: "settled",
              ipAddress: col(r, "ip_address", ""),
              deviceFingerprint: col(r, "device_fingerprint", ""),
              customerEmail: col(r, "customer_email", ""),
              shippingAddress: col(r, "shipping_address", ""),
            });
          }
        }

        const existingCase = groupedByRef.get(caseRef);
        if (existingCase) {
          existingCase.priorOrders = [...existingCase.priorOrders, ...priorOrders];
          if (rawLogs && !existingCase.rawLogs.includes(rawLogs)) {
            existingCase.rawLogs = `${existingCase.rawLogs}\n${rawLogs}`.slice(
              0,
              MAX_LOG_CHARS
            );
          }
          return;
        }

        const parsedCase = DisputeCaseSchema.parse({
          id: col(r, "id", `csv-${Date.now()}-${idx}`),
          caseRef,
          network,
          reasonCode,
          status: "open",
          decision: "pending",
          disputedAmountCents: Math.max(
            0,
            Math.round(Number.isFinite(amountRaw) ? amountRaw : 0)
          ),
          currency: (col(r, "currency", "USD") || "USD").slice(0, 3).toUpperCase(),
          feeCents: Math.max(
            0,
            Math.round(Number.isFinite(feeRaw) ? feeRaw : defaultFeeCents)
          ),
          cogRecoveryCents: Math.max(
            0,
            Math.round(Number(col(r, "cog_recovery_cents", "0")) || 0)
          ),
          openedAtUtc: col(r, "opened_at_utc", nowIso),
          disputedOrderAtUtc: col(r, "disputed_order_at_utc", nowIso),
          deadlineUtc: col(
            r,
            "deadline_utc",
            new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString()
          ),
          merchantDescriptor: col(r, "merchant_descriptor", "DISPUTEGUARD*MERCHANT"),
          customerName: col(r, "customer_name", "Cardholder"),
          customerEmail: col(r, "customer_email", "customer@example.com"),
          maskedPan: maskCardReference(col(r, "masked_pan", "4242")),
          ipAddress: col(r, "ip_address", ""),
          deviceFingerprint: col(r, "device_fingerprint", ""),
          shippingAddress: col(r, "shipping_address", ""),
          carrierTracking: col(r, "carrier_tracking", "") || null,
          deliveredAtUtc: col(r, "delivered_at_utc", "") || null,
          termsAcceptedAtUtc: col(r, "terms_accepted_at_utc", "") || null,
          cancellationEventAtUtc: col(r, "cancellation_event_at_utc", "") || null,
          postBillingActivityCount: Math.max(
            0,
            Math.round(Number(col(r, "post_billing_activity_count", "0")) || 0)
          ),
          threeDsStatus:
            (col(r, "three_ds_status", "none") as DisputeCase["threeDsStatus"]) ||
            "none",
          avsMatch: col(r, "avs_match", "false").toLowerCase() === "true",
          cvvMatch: col(r, "cvv_match", "false").toLowerCase() === "true",
          priorOrders,
          rawLogs,
          rebuttalDraft: null,
          financeSignoff: null,
        });

        groupedByRef.set(caseRef, parsedCase);
      });

      const cases = Array.from(groupedByRef.values());
      const combinedLogs = cases.map((c) => c.rawLogs).join("\n");
      return {
        kind: "cases",
        cases,
        extractedTokens: extractLogTokens(combinedLogs),
      };
    }
  }

  // Fallback for TXT, MD, or non-case CSV: attach as forensic raw log bundle to active case
  const cappedText = content.slice(0, MAX_LOG_CHARS);
  return {
    kind: "raw_log_attachment",
    rawLogText: cappedText,
    extractedTokens: extractLogTokens(cappedText),
  };
}

export function buildSampleCe3Csv(nowMs = Date.now()): string {
  const orderAt = new Date(nowMs - 4 * 24 * 60 * 60 * 1000).toISOString();
  const openedAt = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const deadlineAt = new Date(nowMs + 48 * 60 * 60 * 1000).toISOString();
  const prior1 = new Date(nowMs - 150 * 24 * 60 * 60 * 1000).toISOString();
  const prior2 = new Date(nowMs - 240 * 24 * 60 * 60 * 1000).toISOString();

  return [
    "case_ref,network,reason_code,disputed_amount_cents,fee_cents,customer_name,customer_email,masked_pan,ip_address,device_fingerprint,shipping_address,disputed_order_at_utc,opened_at_utc,deadline_utc,prior_order_refs,prior_settled_dates,raw_logs",
    `"DP-SAMPLE-901","Visa","10.4",38000,1500,"Nadia Sterling","nadia@verge-cloud.io","4242","198.51.100.77","dfp_sample_901a","500 Howard St San Francisco CA",${orderAt},${openedAt},${deadlineAt},"ORD-2025-801;ORD-2025-602","${prior1};${prior2}","[${orderAt}] AUTH case=DP-SAMPLE-901 ip=198.51.100.77 device=dfp_sample_901a | [${prior1}] PRIOR order=ORD-2025-801 | [${prior2}] PRIOR order=ORD-2025-602"`,
    `"DP-SAMPLE-902","Visa","10.4",1200,1500,"Liam Chen","liam@byte-works.org","1188","203.0.113.55","dfp_sample_902b","120 Broadway New York NY",${orderAt},${openedAt},${deadlineAt},"ORD-2025-710;ORD-2025-512","${prior1};${prior2}","[${orderAt}] AUTH case=DP-SAMPLE-902 amount_cents=1200 ip=203.0.113.55"`,
  ].join("\n");
}
