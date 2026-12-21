// Show readable text headings in the email using the shared font choice.
// A heading stays readable even if the inbox cannot load the custom font.

import { Heading } from "@react-email/components";
import { headingFont } from "../../theme/fonts";

// Headings stay selectable text. Supported clients use the Google Font;
// other inboxes use a readable fallback instead of a downloaded image.
export function EmailHeading({
  title,
  main = false,
}: {
  title: string;
  main?: boolean;
}) {
  // main selects the page title size; other callers get the smaller section size.
  // Both use the same font so headings stay consistent throughout the email.
  return (
    <Heading
      className="email-ink"
      as={main ? "h1" : "h2"}
      style={{
        fontFamily: headingFont,
        fontWeight: 400,
        fontSize: main ? 36 : 28,
        lineHeight: "1.2",
        letterSpacing: ".02em",
        color: "#1F3B2C",
        margin: main ? "0 0 14px" : "0 0 20px",
        overflowWrap: "anywhere",
        textAlign: main ? "center" : "left",
      }}
    >
      {title}
    </Heading>
  );
}
