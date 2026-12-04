import connectMongoDB from "@/lib/mongodb";
import { DemographicInfo, EventSignup, RegisteredUser, User } from "@/lib/models";
import { DELEGATION_SCHOOLS, institutionMatchesProvince } from "@/lib/institutions";
import { readDelegateEmailTicketSnapshot } from "@/lib/ticketTailor";
import { isTestTicket } from "@/lib/participantReport";
import { normalizeEmail, type Filters, type Purpose } from "./contracts";
import { EmailPreference, EmailTicketRoster } from "./models";

export const TICKET_MAX_AGE = 5 * 60_000;

interface Account {
  _id: unknown;
  email: string;
  linked_email?: string;
  ticketWizard?: { purchasedTicketId?: string; purchasedOrderId?: string };
}
interface Profile {
  user: unknown;
  firstName?: string;
  school?: string;
  attendeeType?: string;
  resumePublicId?: string;
  resumeRoast?: boolean;
  techAreas?: string[];
}
interface ContactPreference {
  _id: string;
  subscribed?: boolean;
  optOutAt?: Date;
  blockedAt?: Date;
}
interface Admission {
  id: string;
  orderId?: string;
  email?: string;
  buyerEmail?: string;
}
interface Roster {
  refreshedAt: Date;
  tickets: Admission[];
}

function providerAddress(value?: string | null) {
  return value?.includes("*") ? "" : normalizeEmail(value);
}

export async function refreshTicketRoster() {
  const event = process.env.TICKET_TAILOR_EVENT_ID;
  if (!event) return false;
  const started = new Date();
  const snapshot = await readDelegateEmailTicketSnapshot();
  if (!snapshot) return false;
  const tickets = snapshot.admissions.filter(ticket => !isTestTicket(ticket.description))
    .map(ticket => ({
      id: ticket.id,
      orderId: ticket.orderId,
      email: providerAddress(ticket.email),
      buyerEmail: providerAddress(snapshot.buyerByOrder.get(ticket.orderId ?? "")),
    }));
  const emailCounts = new Map<string, number>();
  for (const { email } of tickets) {
    if (email) emailCounts.set(email, (emailCounts.get(email) ?? 0) + 1);
  }
  for (const ticket of tickets) {
    // Group-order checkout can repeat the buyer's email on several tickets.
    if ((emailCounts.get(ticket.email) ?? 0) > 1) ticket.email = "";
  }
  await connectMongoDB();
  await EmailTicketRoster.updateOne(
    { _id: event },
    [{ $set: {
      refreshedAt: { $cond: [{ $gt: ["$refreshedAt", started] }, "$refreshedAt", started] },
      tickets: { $cond: [{ $gt: ["$refreshedAt", started] }, "$tickets", { $literal: tickets }] },
    } }],
    { upsert: true },
  );
  return true;
}

export function buildAudience(input: {
  accounts: Account[];
  profiles: Profile[];
  signups: Map<string, string>;
  preferences: ContactPreference[];
  buyerEmails: Set<string>;
  roster: Roster | null;
  filters: Filters;
  purpose: Purpose;
  now: number;
}) {
  const { accounts, profiles, signups, preferences, buyerEmails, roster, filters, purpose, now } = input;
  const fresh = Boolean(roster && now - roster.refreshedAt.getTime() <= TICKET_MAX_AGE);
  const admissions = fresh ? roster!.tickets : [];
  const admissionsByEmail = new Set(admissions.map(ticket => ticket.email).filter(Boolean));
  const orders = new Set(admissions.map(ticket => ticket.orderId).filter(Boolean));
  const ordersByBuyer = new Set(admissions.map(ticket => ticket.buyerEmail).filter(Boolean));
  const hasCompleteContacts = fresh && admissions.length > 0 && admissions.every(ticket => ticket.email && (!ticket.orderId || ticket.buyerEmail));
  const canPromote = (email: string) => {
    const pref = prefByEmail.get(email);
    return !pref?.optOutAt && !pref?.blockedAt && (pref?.subscribed || signups.has(email));
  };
  const profileByUser = new Map(profiles.map(profile => [String(profile.user), profile]));
  const prefByEmail = new Map(preferences.map(pref => [pref._id, pref]));
  const recipients: { email: string; firstName: string }[] = [];
  const seen = new Set<string>();
  const reasons = { unknownTicket: 0, noConsent: 0, suppressed: 0 };
  let matched = 0;

  function consider(email: string, firstName: string, profile: Profile | undefined, ticket: "confirmed" | "prospective" | "unknown") {
    if (!email || seen.has(email)) return;
    if (filters.schools.length && !filters.schools.includes(profile?.school ?? "")) return;
    if (!institutionMatchesProvince(profile?.school ?? "", filters.province)) return;
    if (filters.headDelegate && !DELEGATION_SCHOOLS.includes(profile?.school ?? "")) return;
    if (filters.resume && !profile?.resumePublicId) return;
    if (filters.resumeRoast && !profile?.resumeRoast) return;
    if (filters.attendeeTypes.length && !filters.attendeeTypes.includes(profile?.attendeeType ?? "")) return;
    if (filters.interests.length && !filters.interests.some(area => profile?.techAreas?.includes(area))) return;
    const ticketFilter = purpose === "logistics" ? "confirmed" : filters.ticket;
    if (ticketFilter !== "all" && ticket !== ticketFilter) {
      if (ticket === "unknown") reasons.unknownTicket++;
      return;
    }
    matched++;
    seen.add(email);
    const pref = prefByEmail.get(email);
    if (pref?.blockedAt || (purpose === "promotion" && pref?.optOutAt)) {
      reasons.suppressed++;
      return;
    }
    if (purpose === "promotion" && !pref?.subscribed && !signups.has(email)) {
      reasons.noConsent++;
      return;
    }
    recipients.push({ email, firstName });
  }

  for (const account of accounts) {
    const email = normalizeEmail(account.email);
    const linked = normalizeEmail(account.linked_email);
    const profile = profileByUser.get(String(account._id));
    const confirmed = admissionsByEmail.has(email) || (linked && admissionsByEmail.has(linked));
    const hasPurchaseEvidence = linked || buyerEmails.has(email) || ordersByBuyer.has(email)
      || orders.has(account.ticketWizard?.purchasedOrderId) || account.ticketWizard?.purchasedTicketId;
    const ticket = confirmed ? "confirmed" : hasCompleteContacts && !hasPurchaseEvidence ? "prospective" : "unknown";
    // Logistics go to the current attendee address. Promotional consent is checked on the chosen address.
    let address = email;
    if (purpose === "logistics" && !admissionsByEmail.has(email)) address = linked;
    if (purpose === "promotion" && linked && !canPromote(email) && !prefByEmail.get(email)?.optOutAt
        && !prefByEmail.get(email)?.blockedAt && canPromote(linked)) address = linked;
    if (profile || linked || confirmed || signups.has(email) || prefByEmail.get(email)?.subscribed) {
      consider(address, profile?.firstName ?? signups.get(email) ?? "", profile, ticket);
    }
    // The ticket's alternate address and the account are one established contact.
    // Prefer the account for promotion when it matched and has consent.
    if (seen.has(address)) {
      if (email) seen.add(email);
      if (linked) seen.add(linked);
    }
  }
  for (const ticket of admissions) {
    if (ticket.email) consider(ticket.email, signups.get(ticket.email) ?? "", undefined, "confirmed");
  }
  if (filters.ticket === "all" && purpose === "promotion") {
    for (const [email, name] of signups) consider(email, name, undefined, "unknown");
  }
  recipients.sort((a, b) => a.email.localeCompare(b.email));
  return {
    recipients, matched, reasons, fresh, hasCompleteContacts, refreshedAt: roster?.refreshedAt ?? null,
    admissions: admissions.length, contacts: admissions.filter(ticket => ticket.email).length,
    accounts: accounts.length, linkedAccounts: accounts.filter(account => normalizeEmail(account.linked_email)).length,
  };
}

export async function loadAudience(filters: Filters, purpose: Purpose) {
  await connectMongoDB();
  const meetupEvents = (process.env.DELEGATE_EMAIL_MEETUP_EVENTS ?? "").split(",").map(event => event.trim()).filter(Boolean);
  const [accounts, profiles, signups, preferences, roster, buyers] = await Promise.all([
    User.find({ active: { $ne: false } }).select("email linked_email ticketWizard.purchasedTicketId ticketWizard.purchasedOrderId").lean<Account[]>(),
    DemographicInfo.find({}).select("user firstName school attendeeType resumePublicId resumeRoast techAreas").lean<Profile[]>(),
    EventSignup.find({ event: { $in: meetupEvents }, consentedAt: { $ne: null } }).select("email name").lean<{ email: string; name: string }[]>(),
    EmailPreference.find({}).lean<ContactPreference[]>(),
    EmailTicketRoster.findById(process.env.TICKET_TAILOR_EVENT_ID ?? "").lean<Roster | null>(),
    RegisteredUser.find({}).select("linkedEmail personalEmail studentEmail").lean<{ linkedEmail?: string; personalEmail?: string; studentEmail?: string }[]>(),
  ]);
  return buildAudience({
    accounts, profiles, preferences, roster, filters, purpose, now: Date.now(),
    signups: new Map(signups.map(row => [normalizeEmail(row.email), (row.name || "").trim().split(/\s+/, 1)[0]])),
    buyerEmails: new Set(buyers.flatMap(row => [row.linkedEmail, row.personalEmail, row.studentEmail].map(normalizeEmail))),
  });
}
