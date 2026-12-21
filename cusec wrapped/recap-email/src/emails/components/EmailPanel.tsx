// Give the email sections the same spacing, heading and colour rules.
// The activity panels reuse this wrapper so each section feels related.

import type { CSSProperties, ReactNode } from "react";
import { Section, Text } from "@react-email/components";
import { colors } from "../../theme/tokens";
import { accentFont } from "../../theme/fonts";
import { EmailHeading } from "./EmailHeading";

// Email panels share their spacing and colors. Tables inside each panel handle
// the layout, because many inboxes do not support website grid styling.
export const panelStyle: CSSProperties = {
  backgroundColor: colors.white,
  border: `1px solid ${colors.border}`,
  borderRadius: 18,
  padding: 20,
  marginTop: 14,
  tableLayout: "fixed",
  width: "100%",
};
export const bigNumberStyle: CSSProperties = {
  fontFamily: accentFont,
  fontSize: 42,
  lineHeight: "48px",
  fontWeight: 400,
  color: colors.ink,
  margin: 0,
};

export function EmailPanel({
  title,
  index,
  children,
}: {
  title: string;
  index: string;
  children: ReactNode;
}) {
  return (
    <Section className="feature-panel" style={panelStyle}>
      <Text
        className="email-muted"
        style={{
          fontFamily: accentFont,
          fontSize: 12,
          letterSpacing: 2,
          color: colors.muted,
          fontWeight: 400,
          margin: "0 0 8px",
        }}
      >
        {index}
      </Text>
      {/*
        The calling section supplies its title so every panel can use this same
        wrapper.
      */}
      <EmailHeading title={title} />
      {/*
        Place the calling section's own content here, under the shared heading and
        spacing.
      */}
      {children}
    </Section>
  );
}
