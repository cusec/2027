// Build the email's activity, comparison and collectible sections.
// Read the supplied recap values instead of calculating a second answer here.
// The shared panel and display helpers keep its wording and style consistent.

import { Text } from "@react-email/components";
import { EmailCollectibleIcon } from "./EmailArt";
import type { Recap } from "../../types/recap";
import { colors } from "../../theme/tokens";
import { EmailPanel, bigNumberStyle } from "./EmailPanel";
import { collectibleTitle } from "../../lib/recap-display";

// Each panel receives existing calculations; changing the layout never changes
// the answers. Unknown comparisons stay unknown, and the catalogue stays dynamic.
export function EmailActivity({ recap }: { recap: Recap }) {
  const e = recap.exploration,
    c = recap.comparison,
    collection = recap.collectibles;
  return (
    <>
      {/* Show the activity section only when these totals are available. */}
      {e && (
        <EmailPanel title="How you explored" index="02 / EXPLORE">
          <table role="presentation" width="100%" cellPadding="0" cellSpacing="0">
            <tbody>
              <tr>
                <td width="50%" align="center">
                  <Text className="email-ink" style={bigNumberStyle}>
                    {e.activities}
                  </Text>
                  <Text style={{ fontSize: 12, margin: "4px 0 16px" }}>
                    activities claimed
                  </Text>
                </td>
                <td
                  width="50%"
                  align="center"
                  style={{ borderLeft: `1px solid ${colors.border}` }}
                >
                  <Text className="email-ink" style={bigNumberStyle}>
                    {e.categories}
                  </Text>
                  <Text style={{ fontSize: 12, margin: "4px 0 16px" }}>
                    categories explored
                  </Text>
                </td>
              </tr>
            </tbody>
          </table>
          <Text
            style={{
              backgroundColor: "#1F3B2C",
              color: colors.white,
              borderRadius: 9,
              padding: "9px 12px",
              textAlign: "center",
              fontSize: 12,
              fontWeight: 400,
              margin: "10px 0 0",
            }}
          >
            Most explored: {e.mostExplored.join(" & ") || "No activity yet"}
          </Text>
          {!recap.isDemo && (
            <Text
              className="email-muted"
              style={{ fontSize: 12, color: colors.muted, margin: "10px 0 0" }}
            >
              Category mapping is provisional.
            </Text>
          )}
        </EmailPanel>
      )}
      {/*
        Use the supplied comparison and explain when there are not enough other
        hunters.
      */}
      {c && (
        <EmailPanel title="How you compared" index="03 / YOUR PACE">
          <table role="presentation" width="100%" cellPadding="0" cellSpacing="0">
            <tbody>
              <tr>
                <td
                  className="comparison-number"
                  width="33%"
                  valign="top"
                  style={{ paddingRight: 16 }}
                >
                  <Text
                    className="email-ink"
                    style={{
                      ...bigNumberStyle,
                      fontSize: 46,
                      borderBottom: `5px solid ${colors.lime}`,
                      display: "inline-block",
                    }}
                  >
                    {c.percentFewerClaims === null ? "—" : `${c.percentFewerClaims}%`}
                  </Text>
                </td>
                <td className="comparison-copy" valign="middle">
                  <Text style={{ fontSize: 14, lineHeight: "21px", margin: 0 }}>
                    {c.percentFewerClaims === null
                      ? "Not enough participating peers for a comparison."
                      : `More activities claimed than ${c.percentFewerClaims}% of other participating hunters.`}
                  </Text>
                </td>
              </tr>
            </tbody>
          </table>
          {c.percentFewerClaims !== null && (
            <table
              role="presentation"
              width="100%"
              cellPadding="0"
              cellSpacing="0"
              style={{ marginTop: 16, backgroundColor: "#B2FEE7", borderRadius: 6 }}
            >
              <tbody>
                <tr>
                  <td
                    style={{
                      height: 12,
                      backgroundColor: colors.lime,
                      width: `${c.percentFewerClaims}%`,
                      borderRadius: 6,
                    }}
                  />
                  <td style={{ width: `${100 - c.percentFewerClaims}%` }} />
                </tr>
              </tbody>
            </table>
          )}
          <Text
            className="email-muted"
            style={{
              fontSize: 12,
              lineHeight: "18px",
              color: colors.muted,
              margin: "10px 0 0",
            }}
          >
            Compared with {c.peerCount} participating hunters; ties share a result.
          </Text>
        </EmailPanel>
      )}
      {/*
        Show collected and missing types from the same catalogue used by the website.
      */}
      {collection && (
        <EmailPanel title="Your collectibles" index="04 / LITTLE TREASURES">
          <Text
            style={{
              fontSize: 12,
              fontWeight: 400,
              lineHeight: "32px",
              margin: "0 0 16px",
            }}
          >
            <span
              className="email-lime"
              style={{
                backgroundColor: colors.lime,
                borderRadius: 16,
                padding: "7px 10px",
              }}
            >
              {collection.collected} collected
            </span>{" "}
            <span
              className="email-teal"
              style={{
                backgroundColor: "#B2FEE7",
                borderRadius: 16,
                padding: "7px 10px",
              }}
            >
              {collection.missing} left to discover
            </span>
          </Text>
          <table
            role="presentation"
            width="100%"
            cellPadding="0"
            cellSpacing="0"
            style={{ tableLayout: "fixed" }}
          >
            <tbody>
              {Array.from(
                { length: Math.ceil(collection.items.length / 3) },
                (_, row) => (
                  <tr key={row}>
                    {collection.items.slice(row * 3, row * 3 + 3).map((item, index) => (
                      <td
                        key={item.id}
                        width="33.33%"
                        valign="top"
                        style={{ padding: 3 }}
                      >
                        <table
                          className={`collectible-email-tile email-collectible ${!item.collected ? "is-missing" : index % 2 ? "is-teal" : ""}`}
                          role="presentation"
                          width="100%"
                          cellPadding="0"
                          cellSpacing="0"
                          style={{
                            tableLayout: "fixed",
                            backgroundColor: item.collected
                              ? index % 2
                                ? "#B2FEE7"
                                : "#C3E956"
                              : "#F4FFFC",
                            borderRadius: 13,
                            border: `1px solid ${item.collected ? "#4D7111" : "#4D7111"}`,
                          }}
                        >
                          <tbody>
                            <tr>
                              <td align="center" height="90">
                                <EmailCollectibleIcon
                                  kind={
                                    !item.collected
                                      ? "missing"
                                      : index % 3 === 1
                                        ? "coffee"
                                        : "career"
                                  }
                                />
                              </td>
                            </tr>
                            <tr>
                              <td
                                align="center"
                                height="48"
                                valign="top"
                                style={{ padding: "0 4px" }}
                              >
                                <Text
                                  title={item.name}
                                  style={{
                                    fontSize: 12,
                                    lineHeight: "17px",
                                    fontWeight: 400,
                                    margin: 0,
                                    overflowWrap: "anywhere",
                                    wordBreak: "break-word",
                                  }}
                                >
                                  {collectibleTitle(item.name)}
                                </Text>
                              </td>
                            </tr>
                            <tr>
                              <td align="center" height="34">
                                <Text
                                  className="email-muted"
                                  style={{
                                    fontSize: 12,
                                    lineHeight: "17px",
                                    color: colors.muted,
                                    margin: "0 0 10px",
                                  }}
                                >
                                  {item.collected ? "Collected" : "Missing"}
                                </Text>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    ))}
                  </tr>
                ),
              )}
            </tbody>
          </table>
          <Text
            className="email-muted"
            style={{
              fontSize: 12,
              lineHeight: "18px",
              color: colors.muted,
              margin: "10px 0 0",
            }}
          >
            Unique types; repeat entries count once. Missing types may be unavailable.
          </Text>
        </EmailPanel>
      )}
    </>
  );
}
