// Show the same three points answers as the website in an email table.
// Tables keep the values side by side in inboxes that do not support website grids.

import { Column, Row, Text, Section } from "@react-email/components";
import type { Points } from "../../types/recap";
import { colors } from "../../theme/tokens";
import { displayPoints, exactPointsNote } from "../../lib/recap-display";
import { accentFont } from "../../theme/fonts";
import { EmailHeading } from "./EmailHeading";

// Show the same three points values as the website. Row and Column create a
// table layout because email apps do not reliably support website grid layouts.
export function EmailPoints({ points }: { points: Points }) {
  return (
    <Section>
      <EmailHeading title="Your points" />
      {/*
        Make three equal table columns. The third total gets the lime highlight
        because it is the spendable balance.
      */}
      <Row style={{ width: "100%", tableLayout: "fixed" }}>
        {(
          [
            ["Collected", points.collected],
            ["Redeemed", points.redeemed],
            ["Remaining", points.remaining],
          ] as const
        ).map(([label, value], i) => (
          <Column
            className={i === 2 ? "email-point email-lime" : "email-point"}
            key={label}
            width="33.33%"
            style={{
              textAlign: "center",
              backgroundColor: i === 2 ? colors.lime : colors.white,
              padding: "16px 2px",
              border: `3px solid ${colors.mint}`,
              borderRadius: 14,
            }}
          >
            <Text
              className="email-point-label"
              style={{
                fontFamily: accentFont,
                fontSize: 12,
                fontWeight: 400,
                margin: "0 0 8px",
                color: colors.forest,
              }}
            >
              {label}
            </Text>
            <Text
              className="points-value"
              style={{
                fontFamily: accentFont,
                fontSize: 28,
                lineHeight: "34px",
                fontWeight: 400,
                margin: 0,
                color: colors.ink,
                whiteSpace: "nowrap",
                letterSpacing: "-1px",
              }}
            >
              {displayPoints(value).label}
            </Text>
          </Column>
        ))}
      </Row>
      {/* Keep exact large totals in text below the short card labels. */}
      {exactPointsNote(points) && (
        <Text
          className="exact-points email-muted"
          style={{
            fontSize: 12,
            lineHeight: "18px",
            color: colors.muted,
            overflowWrap: "anywhere",
            margin: "10px 0 0",
          }}
        >
          {exactPointsNote(points)}
        </Text>
      )}
    </Section>
  );
}
