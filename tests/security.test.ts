import { describe, expect, it } from "vitest";
import { assertSafeOutboundUrl, isDisallowedIpAddress } from "@/lib/utils/security";

describe("Outbound Anti-SSRF Guard", () => {
  it("blocks private, loopback, link-local, and cloud metadata IPs", () => {
    expect(isDisallowedIpAddress("127.0.0.1")).toBe(true);
    expect(isDisallowedIpAddress("10.0.0.5")).toBe(true);
    expect(isDisallowedIpAddress("172.16.4.2")).toBe(true);
    expect(isDisallowedIpAddress("192.168.1.10")).toBe(true);
    expect(isDisallowedIpAddress("169.254.169.254")).toBe(true);
    expect(isDisallowedIpAddress("::1")).toBe(true);
    expect(isDisallowedIpAddress("8.8.8.8")).toBe(false);
  });

  it("enforces HTTPS, no embedded credentials, and blocks internal hostnames", async () => {
    await expect(
      assertSafeOutboundUrl("http://hooks.slack.com/services/a/b/c", {
        skipDnsLookup: true,
      })
    ).rejects.toThrow(/HTTPS/);

    await expect(
      assertSafeOutboundUrl("https://user:pass@hooks.slack.com/services/a", {
        skipDnsLookup: true,
      })
    ).rejects.toThrow(/credentials/);

    await expect(
      assertSafeOutboundUrl("https://metadata.google.internal/computeMetadata", {
        skipDnsLookup: true,
      })
    ).rejects.toThrow(/Blocked/);

    await expect(
      assertSafeOutboundUrl("https://169.254.169.254/latest/meta-data", {
        skipDnsLookup: true,
      })
    ).rejects.toThrow(/Blocked/);

    const valid = await assertSafeOutboundUrl(
      "https://hooks.slack.com/services/T000/B000/XXX",
      { skipDnsLookup: true }
    );
    expect(valid.hostname).toBe("hooks.slack.com");
  });
});
