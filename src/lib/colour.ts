/**
 * Shop colours (plan section 5). Buttons carry white text on the shop colour, so a colour
 * must keep white text readable: a contrast of at least 4.5 to 1 (WCAG 2 AA). The server
 * refuses anything lower; here a light colour is darkened, keeping its hue, before it is sent.
 */
export const MIN_CONTRAST = 4.5;
export const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

export function whiteContrast(hex: string): number {
  return 1.05 / (luminance(hex) + 0.05);
}

function toHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255) as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function fromHsl(h: number, s: number, l: number): string {
  const hue = (p: number, q: number, t: number) => {
    const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  let rgb: number[];
  if (s === 0) rgb = [l, l, l];
  else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    rgb = [hue(p, q, h + 1 / 3), hue(p, q, h), hue(p, q, h - 1 / 3)];
  }
  return `#${rgb
    .map((c) =>
      Math.round(c * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`.toUpperCase();
}

/**
 * The colour to use: unchanged when white text is readable on it, otherwise the same hue made
 * darker, just enough. `darkened` says whether it was changed, so the page can say so.
 */
export function readable(hex: string): { hex: string; darkened: boolean } {
  const start = hex.toUpperCase();
  if (whiteContrast(start) >= MIN_CONTRAST) return { hex: start, darkened: false };
  const [h, s, l] = toHsl(start);
  for (let next = l - 0.01; next > 0; next -= 0.01) {
    const c = fromHsl(h, s, next);
    if (whiteContrast(c) >= MIN_CONTRAST) return { hex: c, darkened: true };
  }
  return { hex: "#000000", darkened: true };
}

/**
 * The colour for soft backgrounds: mixed 90% with white, or in the dark look 75% with the dark
 * grey of lists (#1C1C1E), so it stays a quiet shade of the shop's colour on black.
 */
function tintRgb(hex: string, theme: "light" | "dark"): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const mix =
    theme === "dark"
      ? (c: number) => Math.round(c * 0.25 + 28 * 0.75)
      : (c: number) => Math.round(c + (255 - c) * 0.9);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(mix) as [number, number, number];
}

export function tint(hex: string, theme: "light" | "dark" = "light"): string {
  const [r, g, b] = tintRgb(hex, theme);
  return `rgb(${r}, ${g}, ${b})`;
}

/** Yene Store's own blue, and the lighter one the dark look uses so it reads on black. */
export const YENE_BLUE = "#2A78C0";
export const YENE_BLUE_DARK = "#4A9BE0";

/** The accent to use: a shop's own colour stays; Yene Store's blue is lighter in the dark look. */
export function accentFor(colour: string | null | undefined, theme: "light" | "dark"): string {
  const c = (colour ?? YENE_BLUE).toUpperCase();
  if (theme === "light") return c;
  if (c === YENE_BLUE) return YENE_BLUE_DARK;
  // A very dark shop colour (black, navy) would vanish on the black page: lift it, keeping its
  // hue, just until it stands out (3 to 1 against black, the level for buttons and large text).
  // Other shop colours stay exactly as chosen (approved design), and white text still reads.
  if (blackContrast(c) >= MIN_ON_BLACK) return c;
  const [h, s, l] = toHsl(c);
  for (let next = l + 0.002; next < 1; next += 0.002) {
    const lifted = fromHsl(h, s, next);
    if (blackContrast(lifted) >= MIN_ON_BLACK && whiteContrast(lifted) >= MIN_CONTRAST) return lifted;
    if (whiteContrast(lifted) < MIN_CONTRAST) break;
  }
  return YENE_BLUE_DARK;
}

/** How well a colour stands out on the dark look's black page. */
export const MIN_ON_BLACK = 3;
export function blackContrast(hex: string): number {
  return (luminance(hex) + 0.05) / 0.05;
}

function rgbLuminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Contrast between a colour and a surface given as red, green, blue. */
export function contrastOn(hex: string, surface: [number, number, number]): number {
  const a = luminance(hex);
  const b = rgbLuminance(surface);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** Dark grey of a raised row inside a sheet (#2C2C2E): the lightest surface text sits on. */
const RAISED: [number, number, number] = [44, 44, 46];

/**
 * The colour for words and links drawn in the accent (not buttons, which keep the accent with
 * white words). In the dark look the accent can be too dark to read on dark grey rows and on its
 * own soft background, so it is lifted, keeping its hue, until it reads on both (4.5 to 1).
 */
export function textAccent(colour: string | null | undefined, theme: "light" | "dark"): string {
  const base = accentFor(colour, theme);
  if (theme === "light") return base;
  const surfaces = [RAISED, tintRgb(base, "dark")];
  const reads = (c: string) => surfaces.every((s) => contrastOn(c, s) >= MIN_CONTRAST);
  if (reads(base)) return base;
  const [h, s, l] = toHsl(base);
  for (let next = l + 0.01; next <= 1; next += 0.01) {
    const lifted = fromHsl(h, s, Math.min(next, 1));
    if (reads(lifted)) return lifted;
  }
  return "#FFFFFF";
}
