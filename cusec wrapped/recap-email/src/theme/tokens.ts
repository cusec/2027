// Keep the Figma colours in one place for website and email.
// Names such as ink and border describe how a colour is used.
// The website uses CSS variables; the email reads these same values directly.

// These are the five colours from the Figma brand guide.
export const brandColors = {
  everglade: "#1F3B2C",
  vividLime: "#C3E956",
  whiteLime: "#F4FFFC",
  aeroBlue: "#B2FEE7",
  oliveGreen: "#4D7111",
} as const;

// Give each use a name so components do not need their own colour codes.
export const colors = {
  mint: brandColors.whiteLime,
  white: brandColors.whiteLime,
  ink: brandColors.everglade,
  forest: brandColors.everglade,
  lime: brandColors.vividLime,
  teal: brandColors.aeroBlue,
  border: brandColors.aeroBlue,
  muted: brandColors.everglade,
} as const;

// Swap the page and text colours for dark mode. Bright badges still use dark
// text so their labels stay readable against lime and blue backgrounds.
export const darkColors = {
  ...colors,
  mint: brandColors.everglade,
  white: brandColors.everglade,
  ink: brandColors.whiteLime,
  muted: brandColors.whiteLime,
  border: brandColors.aeroBlue,
} as const;

// Turn the colour object into CSS variables for the website stylesheet.
const variables = (palette: Record<string, string>) =>
  Object.entries(palette)
    .map(([key, value]) => `--cu-${key}:${value}`)
    .join(";");

// Reuse these dark-mode values for both the system setting and manual choice.
export const darkWebsiteRules = `
  color-scheme:dark;${variables(darkColors)};
  --cu-panel-end:${brandColors.everglade};--cu-reward-row:${brandColors.everglade};
  --cu-collectible:${brandColors.everglade};--cu-collectible-teal:${brandColors.everglade};--cu-missing:${brandColors.everglade};
`;

// Start in light mode. Follow the system unless the viewer chooses a mode.
export const websiteThemeCss = `
:root{color-scheme:light;${variables(colors)};--cu-panel-end:${colors.white};--cu-reward-row:${colors.white};--cu-collectible:${colors.lime};--cu-collectible-teal:${colors.teal};--cu-missing:${colors.white}}
@media(prefers-color-scheme:dark){:root:not([data-theme="light"]){${darkWebsiteRules}}}
:root[data-theme="dark"]{${darkWebsiteRules}}
`;
