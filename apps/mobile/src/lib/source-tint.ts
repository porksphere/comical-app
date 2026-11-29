/**
 * A source card's ground, picked from its picture's colours the way Music tints a category tile from
 * its art (the caller hands the picture's accent first, then its band tones): the hue of whichever
 * is the most colourful, at one lightness and no more than a set
 * saturation for every card, so a bright icon and a dark one give cards of the same weight. A picture
 * with no colour to speak of (white, black, greys) gets none: its card is the plain surface. Pure, so
 * it can be tested.
 *
 * The tones are averages over a band of the picture, so mixing them with the page instead kept the
 * picture's lightness: a white-footed icon gave a washed grey card and a dark one a card lost on the
 * page.
 */

type Rgb = [number, number, number];

/** Under this much chroma (0–255, max minus min channel) a tone is grey, and names no hue. */
const MIN_CHROMA = 40;

/** Each scheme's card: its lightness, and the most saturation a tint may keep (both 0–1). */
const CARD = {
  dark: { lightness: 0.17, saturation: 0.45 },
  light: { lightness: 0.9, saturation: 0.6 },
} as const;

function parse(colour: string): Rgb | null {
  const hex = /^#([0-9a-f]{6})$/i.exec(colour.trim());
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(colour.trim());
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
}

const chroma = ([r, g, b]: Rgb) => Math.max(r, g, b) - Math.min(r, g, b);

/** Hue in degrees and HSL saturation (0–1). */
function hueAndSaturation([r, g, b]: Rgb): { hue: number; saturation: number } {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const d = max - min;
  const l = (max + min) / 2;
  const saturation = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let hue = 0;
  if (d !== 0) {
    const [rn, gn, bn] = [r / 255, g / 255, b / 255];
    if (max === rn) hue = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) hue = 60 * ((bn - rn) / d + 2);
    else hue = 60 * ((rn - gn) / d + 4);
  }
  return { hue: (hue + 360) % 360, saturation };
}

/**
 * The card's colour out of the picture's tones, as `hsl()`; undefined for a picture whose tones are
 * all grey, or none that can be read, which takes the plain card surface.
 */
export function sourceTint(tones: readonly (string | undefined)[], scheme: 'dark' | 'light'): string | undefined {
  const colourful = tones
    .map((t) => (t ? parse(t) : null))
    .filter((t): t is Rgb => t !== null && chroma(t) >= MIN_CHROMA)
    .sort((a, b) => chroma(b) - chroma(a))[0];
  if (!colourful) return undefined;
  const { hue, saturation } = hueAndSaturation(colourful);
  const card = CARD[scheme];
  const s = Math.min(saturation, card.saturation);
  return `hsl(${Math.round(hue)}, ${Math.round(s * 100)}%, ${Math.round(card.lightness * 100)}%)`;
}
