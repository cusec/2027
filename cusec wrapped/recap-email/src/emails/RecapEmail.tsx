// Build the email from the supplied recap data.
// Use email-friendly tables and styles to show the same answers as the website.
// This component creates the content; the preparation and send files handle delivery.

import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Img,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import type { Recap } from "../types/recap";
import { colors } from "../theme/tokens";
import { EmailPoints } from "./components/EmailPoints";
import { EmailActivity } from "./components/EmailActivity";
import { nextConference } from "../lib/conference";
import { googleFontsUrl, accentFont, bodyFont, headingFont } from "../theme/fonts";
import { emailDarkRules, emailPreviewDarkRules } from "./dark-theme";
import { EmailHeading } from "./components/EmailHeading";

// Keep the original email layout. Only the official bear needs an image;
// the recap values and collectible icons remain HTML/CSS.
export default function RecapEmail({
  recap,
  characterImageUrl,
}: {
  recap: Recap;
  characterImageUrl?: string;
}) {
  // Some email apps ignore downloaded fonts. Arial keeps the body readable in
  // those apps; headings remain readable text instead of separate images.
  return (
    <Html lang="en">
      {/*
        Load shared fonts and small-screen colour rules for inboxes that support them.
      */}
      <Head>
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <style>{`@media(prefers-color-scheme:dark){${emailDarkRules}}${emailPreviewDarkRules}`}</style>
        <link rel="stylesheet" href={googleFontsUrl} />
        <style>{`
    @media only screen and (max-width: 480px) {
      .recap-container { padding: 12px !important; }
      .character-panel { padding: 16px !important; }
      .character-art, .character-copy { display: block !important; width: 100% !important; }
      .character-art { padding: 0 0 12px !important; }
      .character-image { width: 96px !important; height: auto !important; margin: 0 auto !important; }
      .character-copy { text-align: center !important; }
      .feature-panel { padding: 14px !important; }
      .points-value { font-size: 24px !important; }
      .email-title { font-size: 25px !important; line-height: 31px !important; }
      .comparison-number, .comparison-copy { display: block !important; width:100% !important; }
      .comparison-number { padding: 0 0 14px !important; }
    }
  `}</style>
      </Head>
      <Preview>Your CUSEC story, your discoveries, and your next adventure.</Preview>
      {/* Start the email wrapper with the shared colours so it matches the website. */}
      <Body
        className="email-body"
        style={{
          margin: 0,
          backgroundColor: colors.mint,
          color: colors.ink,
          fontFamily: bodyFont,
          padding: "16px 0",
        }}
      >
        <Container
          className="recap-container"
          style={{
            width: "100%",
            maxWidth: 680,
            backgroundColor: colors.mint,
            padding: 20,
            tableLayout: "fixed",
          }}
        >
          <Text
            className="email-banner"
            style={{
              textAlign: "center",
              color: colors.white,
              backgroundColor: colors.forest,
              borderRadius: 8,
              padding: "10px 12px",
              fontWeight: 400,
              fontFamily: headingFont,
              letterSpacing: 2,
            }}
          >
            CUSEC / {recap.edition ?? "2027"}
            {recap.isDemo ? " · PREVIEW" : ""}
          </Text>
          {recap.previewNotice && (
            <Text
              className="email-note"
              style={{ backgroundColor: colors.mint, padding: 12, fontSize: 13 }}
            >
              {recap.previewNotice}
            </Text>
          )}
          <Text
            className="recap-greeting"
            style={{
              fontSize: 16,
              lineHeight: "23px",
              textAlign: "center",
              overflowWrap: "anywhere",
              wordBreak: "break-word",
              margin: "18px 0 6px",
            }}
          >
            Hi {recap.displayName},
          </Text>
          {/*
            Keep the greeting and title as readable text, even when images are
            blocked.
          */}
          <EmailHeading title="Your CUSEC Recapped!" main />
          <Text
            className="email-muted"
            style={{
              textAlign: "center",
              color: colors.muted,
              fontSize: 14,
              margin: "0 0 18px",
            }}
          >
            Your conference. Your discoveries. Your story.
          </Text>
          {/* Use two table cells so the bear stays beside the text in email apps.
            On phones, center the bear above the text so the description has room.
            The points row below stays side by side at both screen sizes. */}
          <Section
            className="character-panel"
            style={{
              backgroundColor: colors.forest,
              color: colors.white,
              padding: 24,
              textAlign: "left",
              borderRadius: 18,
            }}
          >
            <table
              role="presentation"
              width="100%"
              cellPadding="0"
              cellSpacing="0"
              style={{ tableLayout: "fixed" }}
            >
              <tbody>
                <tr>
                  <td
                    className="character-art"
                    width="144"
                    valign="middle"
                    style={{ paddingRight: 24 }}
                  >
                    <Img
                      className="character-image"
                      src={characterImageUrl ?? recap.character.imagePath}
                      alt={`${recap.character.name} bear illustration`}
                      width="120"
                      style={{
                        display: "block",
                        width: 120,
                        maxWidth: "100%",
                        height: "auto",
                      }}
                    />
                  </td>
                  <td className="character-copy" valign="middle">
                    <Text
                      style={{
                        fontFamily: accentFont,
                        color: colors.lime,
                        fontSize: 12,
                        fontWeight: 400,
                        letterSpacing: "2px",
                        margin: "0 0 12px",
                      }}
                    >
                      YOUR CHARACTER
                    </Text>
                    <Heading
                      as="h2"
                      style={{
                        fontFamily: headingFont,
                        fontWeight: 400,
                        color: colors.lime,
                        fontSize: 32,
                        lineHeight: "38px",
                        margin: "0 0 10px",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {recap.character.name}
                    </Heading>
                    <Text style={{ fontSize: 15, lineHeight: "24px", margin: 0 }}>
                      {recap.character.description}
                    </Text>
                  </td>
                </tr>
              </tbody>
            </table>
          </Section>
          {/*
            Pass the same totals to the email points component; do not calculate a
            second answer here.
          */}
          <Section style={{ paddingTop: 18, tableLayout: "fixed" }}>
            <EmailPoints points={recap.points} />
          </Section>
          {recap.points.basis && (
            <Text style={{ fontSize: 12 }}>{recap.points.basis}</Text>
          )}
          {/*
            Pass the remaining summaries to the email panels. Missing sections are
            handled there.
          */}
          <EmailActivity recap={recap} />
          {/* A normal link opens the official registration flow. No registration
            data or ticket payment is collected inside the email. */}
          <Section
            className="email-signup"
            style={{
              backgroundColor: colors.forest,
              color: colors.white,
              borderRadius: 22,
              padding: 24,
              marginTop: 14,
              tableLayout: "fixed",
              width: "100%",
            }}
          >
            <Text
              style={{
                fontFamily: accentFont,
                fontSize: 12,
                fontWeight: 400,
                letterSpacing: 2,
                color: colors.lime,
                margin: "0 0 14px",
              }}
            >
              05 / SEE YOU IN 2027
            </Text>
            <Heading
              as="h2"
              style={{
                fontFamily: headingFont,
                fontWeight: 400,
                fontSize: 28,
                lineHeight: "34px",
                color: colors.white,
                margin: "0 0 12px",
                overflowWrap: "anywhere",
              }}
            >
              {nextConference.title}
            </Heading>
            <Text style={{ fontSize: 15, lineHeight: "24px", margin: "0 0 10px" }}>
              {nextConference.description}
            </Text>
            <Text
              style={{
                fontSize: 13,
                lineHeight: "20px",
                color: "#B2FEE7",
                margin: "0 0 20px",
              }}
            >
              {nextConference.details}
            </Text>
            <Button
              className="email-signup-button"
              href={nextConference.url}
              style={{
                backgroundColor: colors.lime,
                color: "#1F3B2C",
                borderRadius: 14,
                padding: "14px 18px",
                fontFamily: accentFont,
                fontSize: 14,
                fontWeight: 400,
                lineHeight: "21px",
                textAlign: "center",
              }}
            >
              {nextConference.label}
            </Button>
          </Section>
          {recap.isDemo && (
            <Text className="email-muted" style={{ color: colors.muted, fontSize: 12 }}>
              {recap.previewNotice ?? "Design preview only. All details are fictional."}
            </Text>
          )}
          <Text
            className="email-ink"
            style={{
              textAlign: "center",
              fontSize: 12,
              fontWeight: 400,
              color: colors.forest,
              margin: "24px 0 0",
            }}
          >
            See you on the next adventure.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
