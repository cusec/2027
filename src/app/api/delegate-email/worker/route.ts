import { runDeliveryBatch } from "@/lib/delegateEmail/campaigns";
import { safeEqual } from "@/lib/delegateEmail/message";

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(authorization, `Bearer ${secret}`)) return new Response(null, { status: 401 });
  return Response.json(await runDeliveryBatch(), { headers: { "Cache-Control": "no-store" } });
}
