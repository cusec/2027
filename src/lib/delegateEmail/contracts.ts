export type DeliveryChannel = "direct" | "broadcast" | "gmail";

export type TicketFilter = "all" | "confirmed" | "prospective";
export type Purpose = "promotion" | "logistics";

export interface Filters {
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
