import { normalizeSingleEmail } from "../../../../src/lib/delegateEmail/contracts";

export interface HuntAccount {
  _id: string;
  email?: string;
  linked_email?: string;
  name?: string;
  active?: boolean;
  points?: number;
  claimedItems?: string[];
  claim_attempts?: { success?: boolean }[];
  collectibles?: { collectibleId?: string }[];
  shopPrizes?: string[];
}
interface CatalogItem { _id: string; name?: string }
export interface HuntData {
  accounts: HuntAccount[];
  huntItems: CatalogItem[];
  collectibles: CatalogItem[];
  shopItems: CatalogItem[];
  redemptions: {
    targetUserEmail?: string;
    details?: { cost?: number; discountedCost?: number; previousPoints?: number; newPoints?: number };
  }[];
}
export interface AudienceData {
  previous: HuntData;
  current: HuntAccount[];
  suppressedEmails: string[];
}
export type HuntStats = ReturnType<ReturnType<typeof historicalStats>>;
export interface BroadcastContact {
  email: string;
  first_name: string;
  wrapped_membership: string;
  wrapped_claims: string;
  wrapped_scans: string;
  wrapped_spent: string;
  wrapped_balance: string;
  wrapped_pace: string;
  wrapped_collection: string;
  wrapped_collectible_one: string;
  wrapped_collectible_two: string;
  wrapped_collectible_three: string;
  wrapped_rewards: string;
}

function numberOrNull(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : null;
}

function historicalStats(data: HuntData) {
  const names = (items: CatalogItem[]) => new Map(items.map(item => [item._id, item.name ?? null]));
  const hunt = names(data.huntItems);
  const collectibles = names(data.collectibles);
  const shop = names(data.shopItems);
  const redemptionAmounts = new Map<string, (number | null)[]>();
  for (const log of data.redemptions) {
    const email = normalizeSingleEmail(log.targetUserEmail);
    if (!email) continue;
    const details = log.details ?? {};
    const before = numberOrNull(details.previousPoints);
    const after = numberOrNull(details.newPoints);
    const cost = numberOrNull(details.discountedCost ?? details.cost);
    const change = before === null || after === null ? cost : before - after;
    const amounts = redemptionAmounts.get(email) ?? [];
    amounts.push(change !== null && change >= 0 && (cost === null || change === cost) ? change : null);
    redemptionAmounts.set(email, amounts);
  }
  const label = (ids: string[], catalog: Map<string, string | null>) =>
    ids.map(id => ({ id, name: catalog.get(id) ?? null }));
  return (account: HuntAccount) => {
    const claims = label([...new Set(account.claimedItems ?? [])], hunt);
    const collected = label([...new Set((account.collectibles ?? []).flatMap(row => row.collectibleId ? [row.collectibleId] : []))], collectibles);
    const prizes = label(account.shopPrizes ?? [], shop);
    const attempts = account.claim_attempts ?? [];
    const amounts = redemptionAmounts.get(normalizeSingleEmail(account.email)) ?? [];
    return {
      claims, attempts: attempts.length, successfulAttempts: attempts.filter(row => row.success === true).length,
      balance: numberOrNull(account.points),
      historicalPointsEarned: null,
      loggedRedemptionCount: amounts.length,
      loggedPointsSpent: amounts.length && amounts.every(amount => amount !== null)
        ? amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0) : null,
      collected, collectibleCatalogSize: collectibles.size, prizes,
    };
  };
}

function firstName(name?: string) {
  const first = name?.trim().split(/\s+/, 1)[0] ?? "";
  return /^[\p{L}][\p{L}\p{M}'’-]{0,39}$/u.test(first) && !/^(display|unknown|undefined|null)$/i.test(first)
    ? first : "there";
}

export function buildBroadcastAudience(data: AudienceData) {
  const suppressed = new Set(data.suppressedEmails.map(normalizeSingleEmail).filter(Boolean));
  const linkedSuppressions = new Set(
    [...data.previous.accounts, ...data.current]
      .filter(account => suppressed.has(normalizeSingleEmail(account.linked_email)))
      .map(account => normalizeSingleEmail(account.email)).filter(Boolean),
  );
  const rows = new Map<string, { previous?: HuntAccount; current?: HuntAccount }>();
  const exclusions = { inactive: 0, invalid: 0, suppressed: 0, duplicateWithinEdition: 0 };
  for (const edition of ["previous", "current"] as const) {
    const accounts = edition === "previous" ? data.previous.accounts : data.current;
    for (const account of accounts) {
      const email = normalizeSingleEmail(account.email);
      if (account.active === false) { exclusions.inactive++; continue; }
      if (!email) { exclusions.invalid++; continue; }
      if (suppressed.has(email) || linkedSuppressions.has(email)) {
        exclusions.suppressed++;
        continue;
      }
      const row = rows.get(email) ?? {};
      if (row[edition]) {
        // Keep the address in the audience, but omit ambiguous 2026 stats below.
        exclusions.duplicateWithinEdition++;
      }
      rows.set(email, { ...row, [edition]: row[edition] ?? account });
    }
  }
  const previousFrequency = new Map<string, number>();
  for (const account of data.previous.accounts) {
    const email = normalizeSingleEmail(account.email);
    if (email) previousFrequency.set(email, (previousFrequency.get(email) ?? 0) + 1);
  }
  const getStats = historicalStats(data.previous);
  const catalog = [...data.previous.collectibles].sort((a, b) => a._id.localeCompare(b._id)).slice(0, 3);
  const claimTotals = data.previous.accounts
    .filter(account => account.active !== false && previousFrequency.get(normalizeSingleEmail(account.email)) === 1)
    .map(account => new Set(account.claimedItems ?? []).size)
    .filter(total => total > 0);
  const format = (value: number | null | undefined) => value == null ? "—" : value.toLocaleString("en-CA");
  const summary = {
    source2026: data.previous.accounts.length, source2027: data.current.length,
    uniqueRecipients: rows.size, only2026: 0, only2027: 0, both: 0,
    with2026Stats: 0, with2026Activity: 0, withAmbiguous2026Stats: 0, withLoggedSpend: 0, ...exclusions,
  };
  const details: { email: string; editions: number[]; stats2026: HuntStats | null }[] = [];
  const contacts: BroadcastContact[] = [];
  for (const [email, row] of [...rows.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const editions = [...(row.previous ? [2026] : []), ...(row.current ? [2027] : [])];
    summary[row.previous && row.current ? "both" : row.previous ? "only2026" : "only2027"]++;
    const stats = row.previous && previousFrequency.get(email) === 1 ? getStats(row.previous) : null;
    if (stats) {
      summary.with2026Stats++;
      if (stats.claims.length || stats.attempts || stats.collected.length || stats.prizes.length || stats.balance) summary.with2026Activity++;
      if (stats.loggedPointsSpent !== null) summary.withLoggedSpend++;
    } else if (row.previous) {
      summary.withAmbiguous2026Stats++;
    }
    details.push({ email, editions, stats2026: stats });
    const collectible = (index: number) => {
      const item = catalog[index];
      if (!item) return "—";
      const name = item.name?.replace(/[<>&{}]|[\r\n]/g, " ").trim() || "Collectible";
      const status = stats ? (stats.collected.some(row => row.id === item._id) ? "Collected" : "Missing") : "—";
      return `${name.slice(0, 80)} · ${status}`;
    };
    contacts.push({
      email,
      first_name: firstName(row.current?.name ?? row.previous?.name),
      wrapped_membership: row.previous && row.current ? "CUSEC 2026 and 2027"
        : row.previous ? "CUSEC 2026" : "CUSEC 2027",
      wrapped_claims: format(stats?.claims.length),
      wrapped_scans: format(stats?.attempts),
      wrapped_spent: format(stats?.loggedPointsSpent),
      wrapped_balance: format(stats?.balance),
      wrapped_pace: stats?.claims.length && claimTotals.length > 1
        ? `You had more saved claims than ${Math.floor(100 * claimTotals.filter(total => total < stats.claims.length).length / (claimTotals.length - 1))}% of ${format(claimTotals.length - 1)} other 2026 hunters with at least one claim.`
        : "A 2026 comparison is unavailable for this address.",
      wrapped_collection: stats ? `${format(stats.collected.length)} unique collectibles recorded.`
        : "No 2026 collectible summary available.",
      wrapped_collectible_one: collectible(0),
      wrapped_collectible_two: collectible(1),
      wrapped_collectible_three: collectible(2),
      wrapped_rewards: stats ? `${format(stats.prizes.length)} saved prizes. ${format(stats.loggedRedemptionCount)} recorded redemptions.`
        : "No 2026 reward summary available.",
    });
  }
  return { contacts, details, summary };
}
