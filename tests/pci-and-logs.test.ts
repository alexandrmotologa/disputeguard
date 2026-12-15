import { describe, expect, it } from "vitest";
import {
  assertNoPciLeak,
  isLuhnValid,
  maskCardReference,
  scanForPciViolations,
} from "@/lib/domain/pci-guard";
import {
  buildSampleCe3Csv,
  parseDisputeUpload,
  parseRfc4180Csv,
} from "@/lib/domain/log-parser";
import { evaluateCaseEvidence } from "@/lib/domain/ce3-verifier";
import { createDefaultPolicy } from "@/lib/data/seed";
import { neutralizeCsvCell } from "@/lib/utils/download";

describe("PCI Guard & Log Ingestion", () => {
  it("detects and blocks Luhn-valid 16-digit PANs and CVV strings", () => {
    // 4111111111111111 is Luhn-valid test number
    expect(isLuhnValid("4111111111111111")).toBe(true);
    expect(isLuhnValid("4111111111111112")).toBe(false);

    const panScan = scanForPciViolations("Auth attempt card 4111-1111-1111-1111 failed");
    expect(panScan.safe).toBe(false);
    expect(panScan.violations[0]).toContain("1111");

    const cvvScan = scanForPciViolations("payload cvv=987 auth=ok");
    expect(cvvScan.safe).toBe(false);

    expect(() => assertNoPciLeak("card 4111 1111 1111 1111")).toThrow(/PCI DSS guard/);
    expect(maskCardReference("4111111111114242")).toBe("•••• 4242");
  });

  it("parses RFC-4180 CSV batches and extracts verbatim log tokens", () => {
    const csv = [
      'case_ref,network,reason_code,disputed_amount_cents,fee_cents,ip_address,raw_logs',
      '"DP-CSV-100","Visa","10.4",25000,1500,"198.51.100.12","[2026-12-01T10:00:00Z] ip=198.51.100.12 order=ORD-991"',
    ].join("\n");

    const parsed = parseDisputeUpload("batch.csv", csv);
    expect(parsed.kind).toBe("cases");
    expect(parsed.cases).toHaveLength(1);
    expect(parsed.cases![0].disputedAmountCents).toBe(25000);
    expect(parsed.extractedTokens.ips).toContain("198.51.100.12");
    expect(parsed.extractedTokens.orderRefs).toContain("ORD-991");
  });

  it("handles quoted commas inside RFC-4180 CSV", () => {
    const rows = parseRfc4180Csv('a,b\n"hello, world","x""y"');
    expect(rows[1][0]).toBe("hello, world");
    expect(rows[1][1]).toBe('x"y');
  });

  it("neutralizes spreadsheet formula prefixes on CSV export", () => {
    expect(neutralizeCsvCell("=CMD()")).toBe("'=CMD()");
    expect(neutralizeCsvCell("+SUM(A1)")).toBe("'+SUM(A1)");
    expect(neutralizeCsvCell("DP-2026-8841")).toBe("DP-2026-8841");
  });

  it("parses multi-order CE 3.0 sample CSV and qualifies Visa 10.4", () => {
    const csv = buildSampleCe3Csv(Date.parse("2026-12-15T12:00:00.000Z"));
    const parsed = parseDisputeUpload("sample-ce3.csv", csv);
    expect(parsed.kind).toBe("cases");
    expect(parsed.cases).toHaveLength(2);
    expect(parsed.cases![0].priorOrders).toHaveLength(2);

    const assessment = evaluateCaseEvidence(
      parsed.cases![0],
      createDefaultPolicy()
    );
    expect(assessment.ce3Qualified).toBe(true);
    expect(assessment.qualifyingCe3OrderCount).toBe(2);
  });
});
