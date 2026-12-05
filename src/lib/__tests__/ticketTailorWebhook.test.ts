import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ linkPurchase: vi.fn(), connect: vi.fn() }));
vi.mock("@/lib/ticketTailor", () => import("../ticketTailor"));
vi.mock("@/lib/vipVerification", () => import("../vipVerification"));
vi.mock("@/lib/vipService", () => ({ reconcileVip: vi.fn() }));
vi.mock("@/lib/ticketLinking", () => ({ linkTicketPurchase: mocks.linkPurchase }));
vi.mock("@/lib/mongodb", () => ({ default: mocks.connect }));
vi.mock("@/lib/models", () => ({
  User: { findOne: () => ({ select: async () => null }) },
}));

import { POST } from "../../app/api/ticket-tailor/webhook/route";

const secret = "test-webhook-secret";

describe("Ticket Tailor order webhooks", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it.each(["ORDER.CREATED", "ORDER.UPDATED", "order.created", "order.updated"])(
    "links a completed purchase when the signed event is %s",
    async (event) => {
      vi.stubEnv("TICKET_TAILOR_WEBHOOK_SECRET", secret);
      vi.stubEnv("TICKET_TAILOR_EVENT_ID", "2415502");
      const body = JSON.stringify({
        event,
        payload: {
          status: "completed",
          event_summary: { event_series_id: "es_2415502" },
          buyer_details: { email: "delegate@example.test", name: "Test Delegate" },
          line_items: [{ item_id: "tt_123", description: "Student Admission" }],
        },
      });
      const timestamp = String(Math.floor(Date.now() / 1000));
      const signature = createHmac("sha256", secret).update(timestamp + body).digest("hex");
      const response = await POST(new NextRequest("https://example.test/api/ticket-tailor/webhook", {
        method: "POST",
        body,
        headers: { "tickettailor-webhook-signature": `t=${timestamp},v1=${signature}` },
      }));

      expect(await response.json()).toEqual({ ok: true });
      expect(mocks.linkPurchase).toHaveBeenCalledExactlyOnceWith(
        "delegate@example.test", "Test Delegate",
        expect.objectContaining({ ticketTypeId: "tt_123" }),
        "delegate@example.test", "webhook",
      );
    },
  );
});
