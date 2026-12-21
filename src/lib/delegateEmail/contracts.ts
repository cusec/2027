export type DeliveryChannel = "direct" | "broadcast" | "gmail";
export const broadcastLimit = 1000;

export type TicketFilter = "all" | "confirmed" | "prospective";
export type Purpose = "promotion" | "logistics";
export const audienceSources = ["delegates", "newsletter", "both"] as const;
export type AudienceSource = typeof audienceSources[number];
export const newsletterImportLimit = 5_000;
export const newsletterImportMaxLength = 1_500_000;

export interface Filters {
  source?: AudienceSource;
  ticket: TicketFilter;
  schools: string[];
  province: string;
  headDelegate: boolean;
  resume: boolean;
  resumeRoast: boolean;
  attendeeTypes: string[];
  interests: string[];
}

export interface Draft {
  subject: string;
  replyTo?: string;
  html: string;
  plain: string;
  purpose: Purpose;
  filters: Filters;
}

export const defaultDraft: Draft = {
  subject: "",
  html: "",
  plain: "",
  purpose: "promotion",
  filters: {
    ticket: "all", schools: [], province: "", headDelegate: false,
    resume: false, resumeRoast: false, attendeeTypes: [], interests: [],
  },
};

export function normalizeEmail(value: unknown): string {
  if (typeof value !== "string") return "";
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

export function normalizeSingleEmail(value: unknown) {
  const email = normalizeEmail(value);
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email) ? email : "";
}
