/**
 * The colours of a book's dark-mode glow. Apple Books doesn't put a shadow under a cover on a dark
 * page — a shadow on black is no shadow — but a glow in the cover's own colours: under the foot about
 * a quarter of its bottom colour, along the rim about a tenth of a paler top colour (measured off its
 * screenshots). So the glow is two white pictures tinted per cover (`BookShadow`), and these are the
 * tints, worked out from a copy of the cover a few pixels wide.
 *
 * Pure, so it can be tested; the platform readers (`cover-glow-reader`) do the decoding.
 */

export type Rgb = readonly [number, number, number];

/** What a cover's glow is tinted with: the rim from its top, the foot from its bottom. On the web,
 *  also the glow already drawn in those tints (an object URL): tinting there is an SVG filter per
 *  picture, which a fast scroll of a grid can't afford, so each cover's glow is drawn once instead. */
export type CoverGlow = {
  rim: string;
  foot: string;
  /** The top colour as read, before the rim lifts it. */
  top?: string;
  /** The picture's commonest strong colour (`accentFromPixels`), where it has one: what a source
   *  card is tinted from (`lib/source-tint`). The tones are band averages, and a small mark on a
   *  plain ground averages away to grey. */
  accent?: string;
  picture?: string;
};

/** How far the rim's tint is lifted toward white. Apple's rim reads half neutral: a pink cover's is a
 *  greyish pink, not the pink. */
const RIM_PALE = 0.55;

const css = ([r, g, b]: Rgb) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;

export function glowFromTones(top: Rgb, bottom: Rgb, accent?: Rgb | null): CoverGlow {
  const pale = top.map((c) => c + (255 - c) * RIM_PALE) as unknown as Rgb;
  return { rim: css(pale), foot: css(bottom), top: css(top), ...(accent ? { accent: css(accent) } : null) };
}

/** The glow pictures' alpha, which a live shadow carries in its colour instead. */
const GLOW_ALPHA = 0.3;
const translucent = (rgb: string) => rgb.replace(/^rgb\((.*)\)$/, `rgba($1,${GLOW_ALPHA})`);

/** A cover's glow as the colours of a thumbnail's live lift (`liftShadows` in lib/book-cover). */
export function liftGlow({ rim, foot }: CoverGlow): { rim: string; foot: string } {
  return { rim: translucent(rim), foot: translucent(foot) };
}

/** The share of the cover's height each tone is averaged over, from its top and from its bottom. */
const BAND = 0.16;

/**
 * A cover's top and bottom colour out of a small RGBA copy of it, each the average of a band across
 * its full width. `null` for an empty picture.
 */
export function tonesFromPixels(px: ArrayLike<number>, width: number, height: number): { top: Rgb; bottom: Rgb } | null {
  if (width < 1 || height < 1 || px.length < width * height * 4) return null;
  const rows = Math.max(1, Math.round(height * BAND));
  const average = (from: number): Rgb => {
    const sum = [0, 0, 0];
    for (let y = from; y < from + rows; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        sum[0] += px[i];
        sum[1] += px[i + 1];
        sum[2] += px[i + 2];
      }
    }
    const n = rows * width;
    return [sum[0] / n, sum[1] / n, sum[2] / n];
  };
  return { top: average(0), bottom: average(height - rows) };
}

/** Under this chroma (0–255, max minus min channel) a pixel is grey and votes for no colour. */
const ACCENT_MIN_CHROMA = 48;
/** The hue wheel cut into this many arcs, each a colour a picture can be counted as. */
const ACCENT_ARCS = 12;
/** The least share of the picture's pixels its winning colour must hold, or it is a fleck. */
const ACCENT_MIN_SHARE = 0.06;

function hueOf(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/**
 * A small RGBA copy's commonest strong colour: its colourful pixels counted by arc of hue, each
 * weighted by how colourful it is, and the winning arc's pixels averaged. `null` for a picture with
 * no colour worth the name (greys, white, black, or a fleck of colour on them).
 */
export function accentFromPixels(px: ArrayLike<number>, width: number, height: number): Rgb | null {
  if (width < 1 || height < 1 || px.length < width * height * 4) return null;
  const arcs = Array.from({ length: ACCENT_ARCS }, () => ({ weight: 0, n: 0, r: 0, g: 0, b: 0 }));
  let seen = 0;
  for (let i = 0; i < width * height * 4; i += 4) {
    if (px[i + 3] < 128) continue;
    seen++;
    const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (chroma < ACCENT_MIN_CHROMA) continue;
    const arc = arcs[Math.floor(hueOf(r, g, b) / (360 / ACCENT_ARCS)) % ACCENT_ARCS];
    arc.weight += chroma;
    arc.n++;
    arc.r += r;
    arc.g += g;
    arc.b += b;
  }
  const best = arcs.reduce((a, b) => (b.weight > a.weight ? b : a));
  if (best.n === 0 || best.n < seen * ACCENT_MIN_SHARE) return null;
  return [best.r / best.n, best.g / best.n, best.b / best.n];
}

/** At most a few covers decoded at once: a fast scroll mounts dozens of cards, and each one's glow
 *  waits its turn rather than all of them decoding together. */
const MAX_AT_ONCE = 3;
let running = 0;
const waiting: (() => void)[] = [];

export async function oneOfAFew<T>(task: () => Promise<T>): Promise<T> {
  if (running >= MAX_AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  running++;
  try {
    return await task();
  } finally {
    running--;
    waiting.shift()?.();
  }
}
