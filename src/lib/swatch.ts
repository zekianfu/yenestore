/**
 * Colour dots on the product page (picture 1): the colour for a colour's name, as shops write
 * them. A name we don't know returns null, and the page shows the choices as words instead.
 */
const SWATCHES: Record<string, string> = {
  black: "#2b2b2d",
  midnight: "#232a35",
  "space black": "#2f2f31",
  "space grey": "#5b5c61",
  "space gray": "#5b5c61",
  graphite: "#4c4b49",
  grey: "#8e8e93",
  gray: "#8e8e93",
  silver: "#e3e4e6",
  white: "#f5f5f0",
  starlight: "#f1ebe1",
  cream: "#f3ecdc",
  natural: "#f1ebe0",
  "natural titanium": "#c8c0b4",
  titanium: "#c8c0b4",
  beige: "#d8c3a0",
  sand: "#d8c3a0",
  gold: "#e6cfa2",
  brown: "#7b5a43",
  red: "#d33b3b",
  pink: "#f1c4cf",
  purple: "#7d6b9d",
  violet: "#7d6b9d",
  blue: "#3f6f9f",
  navy: "#2d3a55",
  "sierra blue": "#a7c1d9",
  green: "#5f8a6b",
  sage: "#9cb09a",
  olive: "#7d7f4f",
  yellow: "#f2d15c",
  orange: "#f08a3c",
};

export function swatch(name: string): string | null {
  return SWATCHES[name.trim().toLowerCase().replace(/\s+/g, " ")] ?? null;
}

/** Dots only when every choice has a known colour; one unknown name and words are clearer. */
export function swatches(values: string[]): string[] | null {
  const colours = values.map(swatch);
  return colours.every((c): c is string => c !== null) ? colours : null;
}
