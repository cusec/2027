// Check that important text has enough contrast against both colour themes.
// Use made-up values with expected answers, so failures are easy to trace.
// These tests do not send email or prove that a real inbox has the right layout.

import { test } from "node:test";
import assert from "node:assert/strict";
import { colors, darkColors } from "../src/theme/tokens";

function luminance(hex: string) {
  const channels = hex
    .slice(1)
    .match(/../g)!
    .map((v) => parseInt(v, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
function contrast(a: string, b: string) {
  const l = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l[0] + 0.05) / (l[1] + 0.05);
}

test("light and dark palettes keep body, muted text, and bright badges readable", () => {
  // Check important text and background pairs in both colour modes.

  for (const palette of [colors, darkColors]) {
    for (const background of [palette.mint, palette.white]) {
      // Every tested pair must meet the required contrast, so the text stays readable.
      assert.ok(contrast(palette.ink, background) >= 4.5);
      assert.ok(contrast(palette.muted, background) >= 4.5);
    }
    assert.ok(contrast("#14251A", palette.lime) >= 4.5);
    assert.ok(contrast("#F4FFFC", palette.forest) >= 4.5);
  }
});
