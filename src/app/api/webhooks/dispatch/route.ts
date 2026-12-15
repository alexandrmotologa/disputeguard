import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertSafeOutboundUrl } from "@/lib/utils/security";

export const dynamic = "force-dynamic";

const DispatchWebhookSchema = z.object({
  url: z.string().min(8).max(500).optional(),
  eventType: z.string().min(2).max(64),
  caseRef: z.string().min(1).max(64).optional(),
  subject: z.string().min(1).max(200),
  body: z.string().min(1).max(4000),
});

export async function POST(req: NextRequest) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = DispatchWebhookSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid webhook dispatch request." },
      { status: 400 }
    );
  }

  const targetUrl =
    parsed.data.url?.trim() ||
    process.env.DISPUTEGUARD_OUTBOX_WEBHOOK_URL?.trim() ||
    "";

  if (!targetUrl) {
    return NextResponse.json({
      dispatched: false,
      simulated: true,
      detail:
        "No external webhook URL configured; message recorded in DisputeGuard Outbox.",
      dispatchedAt: new Date().toISOString(),
    });
  }

  try {
    const safeUrl = await assertSafeOutboundUrl(targetUrl);
    const res = await fetch(safeUrl.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "DisputeGuard-Outbox/1.0",
      },
      body: JSON.stringify({
        source: "disputeguard",
        eventType: parsed.data.eventType,
        caseRef: parsed.data.caseRef ?? null,
        subject: parsed.data.subject,
        text: `${parsed.data.subject}\n\n${parsed.data.body}`,
        sentAtUtc: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          dispatched: false,
          error: `Webhook target returned HTTP ${res.status}.`,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      dispatched: true,
      simulated: false,
      statusCode: res.status,
      dispatchedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        dispatched: false,
        error:
          err instanceof Error
            ? err.message
            : "Outbound webhook rejected by security policy.",
      },
      { status: 400 }
    );
  }
}
