import { auth0 } from "@/lib/auth0";
import connectMongoDB from "@/lib/mongodb";
import { loadWrappedData } from "@/lib/delegateEmail/wrappedData";
import { broadcastLimit } from "../../../../lib/delegateEmail/contracts";
import { buildBroadcastAudience } from "../../../../../cusec wrapped/recap-email/src/lib/broadcast-audience";
import { broadcastTemplate, contactCsv, subject } from "../../../../../cusec wrapped/recap-email/src/emails/broadcast";

const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

function download(filename: string, contents: string, type: string) {
  return new Response(contents, {
    headers: { ...privateHeaders, "Content-Type": `${type}; charset=utf-8`, "Content-Disposition": `attachment; filename="${filename}"` },
  });
}

export async function GET(request: Request) {
  const session = await auth0.getSession();
  if (!session?.user?.email || !session.user["cusec/roles"]?.includes("Admin")) {
    return Response.json({ error: "unauthorized" }, { status: 403, headers: privateHeaders });
  }
  const file = new URL(request.url).searchParams.get("file");
  if (file === "subject") return download("wrapped-subject.txt", subject + "\n", "text/plain");
  try {
    if (file === "contacts" || file === "summary") {
      const mongoose = await connectMongoDB();
      if (mongoose.connection.name !== "CUSEC2027" || process.env.VERCEL_ENV === "preview") {
        return Response.json({ error: "wrapped-production-only" }, { status: 409, headers: privateHeaders });
      }
      const { contacts, summary } = buildBroadcastAudience(await loadWrappedData(mongoose.connection.getClient()));
      if (file === "summary") return Response.json(summary, { headers: privateHeaders });
      if (!contacts.length || contacts.length > broadcastLimit) {
        return Response.json({ error: "wrapped-audience-size", count: contacts.length }, { status: 409, headers: privateHeaders });
      }
      return download("wrapped-contacts.csv", contactCsv(contacts), "text/csv");
    }
    if (file === "html" || file === "plain") {
      const senderContact = process.env.DELEGATE_EMAIL_CONTACT?.trim();
      if (!senderContact) return Response.json({ error: "sender-footer-unavailable" }, { status: 503, headers: privateHeaders });
      const template = broadcastTemplate(senderContact);
      return file === "html"
        ? download("wrapped-broadcast.html", template.html, "text/html")
        : download("wrapped-broadcast.txt", template.text, "text/plain");
    }
    return Response.json({ error: "invalid-file" }, { status: 400, headers: privateHeaders });
  } catch {
    return Response.json({ error: "wrapped-export-unavailable" }, { status: 503, headers: privateHeaders });
  }
}
