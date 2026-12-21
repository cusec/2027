// Keep the chosen font names in one place for website and email.
// Use the Figma brand fonts, with Arial if a browser or inbox cannot load them.
// The Google Fonts link is public and does not need an API key.

// Google returns the font stylesheet from this public URL. Loading fonts does
// not need an API key. Only request the families and weights we actually use.
export const googleFontsUrl =
  "https://fonts.googleapis.com/css2?family=ABeeZee&display=swap";

// The Figma heading font is supplied locally with its attribution licence.
// Email clients may ignore custom fonts, so each role has a readable fallback.
export const bodyFont = "ABeeZee, Arial, sans-serif";
export const headingFont = "RetroPix, Arial, sans-serif";

// Labels and numbers follow the brand guide's body font.
export const accentFont = bodyFont;
