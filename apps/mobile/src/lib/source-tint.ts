/**
 * A source card's ground: a little of the colour read off the source's picture (its cover glow's
 * foot) laid over the page, the way Music tints a category tile from its art. Pure, so it can be
 * tested.
 */

type Rgb = [number, number, number];

function parse(colour: string): Rgb | null {
  const hex = /^#([0-9a-f]{6})$/i.exec(colour.trim());
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(colour.trim());
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
}

/** `tint` over `ground` at `share` (0–1), as `rgb()`; the ground alone if either can't be read. */
export function sourceTint(tint: string | undefined, ground: string, share: number): string {
  const base = parse(ground);
  const over = tint ? parse(tint) : null;
  if (!base || !over) return ground;
  const mix = base.map((c, i) => Math.round(c + (over[i] - c) * share));
  return `rgb(${mix[0]},${mix[1]},${mix[2]})`;
}
