import connectMongoDB from "@/lib/mongodb";
import { safeEqual, unsubscribeSignature } from "@/lib/delegateEmail/message";
import { EmailCampaign, EmailPreference } from "@/lib/delegateEmail/models";

async function recipient(request: Request) {
  const { searchParams } = new URL(request.url);
  const reference = searchParams.get("ref") ?? "";
  const signature = searchParams.get("sig") ?? "";
  const match = /^([a-f0-9]{24})\.(\d{1,4})$/.exec(reference);
  if (!match || !/^[\w-]{43}$/.test(signature)) return "";
  await connectMongoDB();
  const campaign = await EmailCampaign.findById(match[1]).select("purpose snapshot").lean<{ purpose: string; snapshot: { email: string }[] }>();
  const email = campaign?.purpose === "promotion" ? campaign.snapshot[Number(match[2])]?.email : "";
  if (!email || !safeEqual(signature, unsubscribeSignature(reference, email))) return "";
  return email;
}

function html(body: string, status = 200) {
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>CUSEC Email</title><main>${body}</main>`, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; form-action 'self'; frame-ancestors 'none'" },
  });
}

export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("test") === "1") return html("<p>This is a test link. / Ce lien est un lien de test.</p>");
  if (!await recipient(request)) return html("<p>Invalid link. / Lien invalide.</p>", 400);
  return html('<h1>CUSEC 2027</h1><form method="post"><button>Unsubscribe / Se désabonner</button></form>');
}

export async function POST(request: Request) {
  const email = await recipient(request);
  if (!email) return html("<p>Invalid link. / Lien invalide.</p>", 400);
  await EmailPreference.updateOne({ _id: email }, { $set: { subscribed: false, optOutAt: new Date() } }, { upsert: true });
  return html("<p>You have unsubscribed from CUSEC promotional email. / Vous êtes désabonné(e) des courriels promotionnels de la CUSEC.</p>");
}
