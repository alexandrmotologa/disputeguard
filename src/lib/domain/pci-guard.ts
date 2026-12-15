/**
 * PCI DSS intake guard: blocks Luhn-valid full card PANs (13-19 digits)
 * and explicit CVV/CVC security codes before storage or processing.
 */

export interface PciScanResult {
  safe: boolean;
  violations: string[];
}

export function isLuhnValid(digitsOnly: string): boolean {
  if (!/^\d{13,19}$/.test(digitsOnly)) {
    return false;
  }
  let sum = 0;
  let shouldDouble = false;
  for (let i = digitsOnly.length - 1; i >= 0; i -= 1) {
    let digit = Number(digitsOnly[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

const PAN_CANDIDATE_RE = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;
const CVV_EXPLICIT_RE = /\b(?:cvv2?|cvc2?|cid|security[_ -]?code)\s*[:=]\s*\d{3,4}\b/gi;

export function scanForPciViolations(input: string): PciScanResult {
  const violations: string[] = [];

  const panMatches = input.match(PAN_CANDIDATE_RE) ?? [];
  for (const rawCandidate of panMatches) {
    const digits = rawCandidate.replace(/[ -]/g, "");
    if (digits.length >= 13 && digits.length <= 19 && isLuhnValid(digits)) {
      const last4 = digits.slice(-4);
      violations.push(
        `Detected unmasked Luhn-valid full PAN ending in ${last4}. Mask to last 4 digits before intake.`
      );
    }
  }

  const cvvMatches = input.match(CVV_EXPLICIT_RE) ?? [];
  if (cvvMatches.length > 0) {
    violations.push(
      `Detected ${cvvMatches.length} explicit CVV/CVC security code value(s). Remove card verification codes before intake.`
    );
  }

  return {
    safe: violations.length === 0,
    violations,
  };
}

export function assertNoPciLeak(input: string, contextLabel = "payload"): void {
  const result = scanForPciViolations(input);
  if (!result.safe) {
    throw new Error(
      `PCI DSS guard blocked ${contextLabel}: ${result.violations[0]}`
    );
  }
}

export function maskCardReference(rawPanOrLast4: string): string {
  const digits = rawPanOrLast4.replace(/\D/g, "");
  if (digits.length < 4) return "•••• 0000";
  return `•••• ${digits.slice(-4)}`;
}

export function maskEmailAddress(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 1) return trimmed;
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex);
  return `${local[0]}***${local.slice(-1)}${domain}`;
}
