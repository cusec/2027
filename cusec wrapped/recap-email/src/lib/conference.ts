// Store the registration link and its wording for both outputs.
// The website and email read this object so they do not drift apart.

// Use the official public ticket page as the stable entry to account sign-up.
// Keep this shared so the website and email always send people to the same place.
export const nextConference = {
  title: "Your next adventure awaits.",
  description: "Keep your CUSEC story going. Join us for CUSEC 2027.",
  details: "January 7–9, 2027 · Montréal",
  label: "Sign up for CUSEC 2027",
  url: "https://2027.cusec.net/tickets",
} as const;
