import connectMongoDB from "@/lib/mongodb";
import { DemographicInfo, EventSignup, RegisteredUser, User } from "@/lib/models";
import { DELEGATION_SCHOOLS, institutionMatchesProvince } from "@/lib/institutions";
import { normalizeEmail, type Filters, type Purpose } from "./contracts";
import { EmailNewsletterContact, EmailPreference } from "./models";

interface Account {
  _id: unknown;
  email: string;
  linked_email?: string | null;
  active?: boolean;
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
interface RegisteredTicket {
  linkedEmail: string;
  personalEmail?: string;
  studentEmail?: string;
  name?: string;
  isLinked?: boolean;
}

export function buildAudience(input: {
  accounts: Account[];
  profiles: Profile[];
  signups: Map<string, string>;
  preferences: ContactPreference[];
  registeredTickets: RegisteredTicket[];
  filters: Filters;
  purpose: Purpose;
  newsletterEmails?: string[];
}) {
  const { accounts, profiles, signups, preferences, registeredTickets, filters, purpose, newsletterEmails = [] } = input;
  const source = purpose === "logistics" ? "delegates" : filters.source ?? "delegates";
  const ticketsByEmail = new Map<string, RegisteredTicket>();
  const ticketsByAlias = new Map<string, Set<string>>();
  for (const ticket of registeredTickets) {
    const email = normalizeEmail(ticket.linkedEmail);
    if (!email) continue;
    ticketsByEmail.set(email, ticket);
    for (const value of [ticket.personalEmail, ticket.studentEmail]) {
      const alias = normalizeEmail(value);
      if (!alias || alias === email) continue;
      const owners = ticketsByAlias.get(alias) ?? new Set<string>();
      owners.add(email);
      ticketsByAlias.set(alias, owners);
    }
  }

  // Account claims take precedence over an email match on a different login.
  // Older claims can store the ticket's student or personal address.
  const claims = new Map<Account, string>();
  for (const account of accounts) {
    const linked = normalizeEmail(account.linked_email);
    if (ticketsByEmail.has(linked)) {
      claims.set(account, linked);
      continue;
    }
    const owners = ticketsByAlias.get(linked);
    if (owners?.size !== 1) continue;
    const [owner] = owners;
    if (ticketsByEmail.get(owner)?.isLinked) claims.set(account, owner);
  }
  const claimedAddresses = new Set(claims.values());
  for (const account of claims.keys()) claimedAddresses.add(normalizeEmail(account.linked_email));
  const attachedTickets = new Set<string>();
  const ticketFilter = purpose === "logistics" ? "confirmed" : filters.ticket;
  const prefByEmail = new Map(preferences.map(pref => [pref._id, pref]));
  const canPromote = (email: string) => {
    const pref = prefByEmail.get(email);
    return !pref?.optOutAt && !pref?.blockedAt && (pref?.subscribed || signups.has(email));
  };
  const profileByUser = new Map(profiles.map(profile => [String(profile.user), profile]));
  const recipients: { email: string; firstName: string }[] = [];
  const seen = new Set<string>();
  const matchedEmails = new Set<string>();
  const eligibleAddresses = new Set<string>();
  const withoutConsent = new Set<string>();
  const reasons = { unknownTicket: 0, noConsent: 0, suppressed: 0 };
  let matched = 0;
  let activeAccounts = 0;
  let confirmedAccounts = 0;

  function consider(email: string, firstName: string, profile: Profile | undefined, ticket: "confirmed" | "prospective" | "unknown", aliases: string[] = []) {
    if (source === "newsletter" || !email || seen.has(email) || aliases.some(alias => seen.has(alias))) return;
    if (filters.schools.length && !filters.schools.includes(profile?.school ?? "")) return;
    if (!institutionMatchesProvince(profile?.school ?? "", filters.province)) return;
    if (filters.headDelegate && !DELEGATION_SCHOOLS.includes(profile?.school ?? "")) return;
    if (filters.resume && !profile?.resumePublicId) return;
    if (filters.resumeRoast && !profile?.resumeRoast) return;
    if (filters.attendeeTypes.length && !filters.attendeeTypes.includes(profile?.attendeeType ?? "")) return;
    if (filters.interests.length && !filters.interests.some(area => profile?.techAreas?.includes(area))) return;
    if (ticketFilter !== "all" && ticket !== ticketFilter) {
      if (ticket === "unknown") reasons.unknownTicket++;
      return;
    }
    matched++;
    matchedEmails.add(email);
    seen.add(email);
    for (const alias of aliases) {
      if (alias) seen.add(alias);
    }
    const pref = prefByEmail.get(email);
    if (pref?.blockedAt || (purpose === "promotion" && pref?.optOutAt)) {
      reasons.suppressed++;
      return;
    }
    if (purpose === "promotion" && !pref?.subscribed && !signups.has(email)) {
      reasons.noConsent++;
      withoutConsent.add(email);
      return;
    }
    recipients.push({ email, firstName });
    for (const address of [email, ...aliases]) eligibleAddresses.add(address);
  }

  for (const account of accounts) {
    const email = normalizeEmail(account.email);
    const linked = normalizeEmail(account.linked_email);
    const purchaseEmail = claims.get(account) || (ticketsByEmail.has(email) && !claimedAddresses.has(email) ? email : "");
    if (purchaseEmail) attachedTickets.add(purchaseEmail);
    if (account.active === false) continue;
    activeAccounts++;
    if (purchaseEmail) confirmedAccounts++;
    const profile = profileByUser.get(String(account._id));
    // A saved alias alone does not identify the ticket holder.
    if (!purchaseEmail && claimedAddresses.has(email)) continue;
    const ticket = purchaseEmail ? "confirmed" : linked || ticketsByAlias.has(email) ? "unknown" : "prospective";
    const accountPreference = prefByEmail.get(email);
    let address = email;
    if (purchaseEmail && (purpose === "logistics" || (
      !canPromote(email) && !accountPreference?.optOutAt && !accountPreference?.blockedAt && canPromote(purchaseEmail)
    ))) {
      address = purchaseEmail;
    }
    const firstName = profile?.firstName ?? signups.get(email) ?? "";
    consider(address, firstName, profile, ticket, purchaseEmail ? [email, linked, purchaseEmail] : []);
  }
  for (const [email, ticket] of ticketsByEmail) {
    if (!attachedTickets.has(email)) {
      consider(email, signups.get(email) ?? ticket.name?.trim().split(/\s+/, 1)[0] ?? "", undefined, "confirmed");
    }
  }
  if (filters.ticket === "all" && purpose === "promotion") {
    for (const [email, name] of signups) consider(email, name, undefined, "unknown");
  }
  if (source !== "delegates") {
    for (const email of new Set(newsletterEmails.map(normalizeEmail))) {
      if (!email || eligibleAddresses.has(email)) continue;
      const alreadyMatched = matchedEmails.has(email);
      const pref = prefByEmail.get(email);
      if (!alreadyMatched) matched++;
      if (pref?.blockedAt || pref?.optOutAt) {
        if (!alreadyMatched) reasons.suppressed++;
        continue;
      }
      if (withoutConsent.has(email)) reasons.noConsent--;
      recipients.push({ email, firstName: "" });
    }
  }
  recipients.sort((a, b) => a.email.localeCompare(b.email));
  return {
    recipients, matched, reasons, accounts: activeAccounts, confirmedAccounts,
  };
}

export async function loadAudience(filters: Filters, purpose: Purpose) {
  await connectMongoDB();
  const meetupEvents = (process.env.DELEGATE_EMAIL_MEETUP_EVENTS ?? "").split(",").map(event => event.trim()).filter(Boolean);
  const [accounts, profiles, signups, preferences, registeredTickets, newsletter] = await Promise.all([
    User.find({}).select("email linked_email active").lean<Account[]>(),
    DemographicInfo.find({}).select("user firstName school attendeeType resumePublicId resumeRoast techAreas").lean<Profile[]>(),
    EventSignup.find({ event: { $in: meetupEvents }, consentedAt: { $ne: null } }).select("email name").lean<{ email: string; name: string }[]>(),
    EmailPreference.find({}).lean<ContactPreference[]>(),
    RegisteredUser.find({}).select("linkedEmail personalEmail studentEmail name isLinked").lean<RegisteredTicket[]>(),
    purpose === "promotion" && (filters.source === "newsletter" || filters.source === "both")
      ? EmailNewsletterContact.find({}).select("_id").lean<{ _id: string }[]>()
      : [],
  ]);
  return buildAudience({
    accounts, profiles, preferences, registeredTickets, filters, purpose,
    newsletterEmails: newsletter.map(row => row._id),
    signups: new Map(signups.map(row => [normalizeEmail(row.email), (row.name || "").trim().split(/\s+/, 1)[0]])),
  });
}
