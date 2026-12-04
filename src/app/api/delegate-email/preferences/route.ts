import { auth0 } from "@/lib/auth0";
import connectMongoDB from "@/lib/mongodb";
import { normalizeEmail } from "@/lib/delegateEmail/contracts";
import { EmailPreference } from "@/lib/delegateEmail/models";

async function verifiedAddress() {
  const session = await auth0.getSession();
  return session?.user?.email_verified ? normalizeEmail(session.user.email) : "";
}

export async function GET() {
  const email = await verifiedAddress();
  if (!email) return new Response(null, { status: 403 });
  await connectMongoDB();
  const pref = await EmailPreference.findById(email).lean<{ subscribed?: boolean; optOutAt?: Date; blockedAt?: Date }>();
  return Response.json({ subscribed: Boolean(pref?.subscribed && !pref.optOutAt && !pref.blockedAt) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const email = await verifiedAddress();
  if (!email || request.headers.get("origin") !== new URL(request.url).origin) return new Response(null, { status: 403 });
  const body = await request.json().catch(() => null);
  if (typeof body?.subscribed !== "boolean") return new Response(null, { status: 400 });
  await connectMongoDB();
  const now = new Date();
  await EmailPreference.updateOne({ _id: email }, body.subscribed ? {
    $set: { subscribed: true, consentAt: now, consentSource: body.locale === "fr-CA" ? "ticket-email-opt-in-v1-fr" : "ticket-email-opt-in-v1-en" },
    $unset: { optOutAt: "" },
  } : { $set: { subscribed: false, optOutAt: now } }, { upsert: true });
  const pref = await EmailPreference.findById(email).select("subscribed optOutAt blockedAt").lean<{ subscribed?: boolean; optOutAt?: Date; blockedAt?: Date }>();
  return Response.json({ subscribed: Boolean(pref?.subscribed && !pref.optOutAt && !pref.blockedAt) });
}
