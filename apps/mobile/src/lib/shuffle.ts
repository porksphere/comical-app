/**
 * `items` in the seed's random order. Each item sorts by a hash of (seed, identity) rather than a
 * Fisher–Yates pass over the list, so the order is a property of the item, not of its neighbours:
 * a refetch, a filter, or an item joining or leaving never reshuffles the rest.
 */
export function shuffleBy<T>(items: readonly T[], seed: number, identity: (item: T) => string): T[] {
  const rank = new Map(items.map((i) => [i, hash32(identity(i), seed)]));
  return [...items].sort((a, b) => rank.get(a)! - rank.get(b)!);
}

/** FNV-1a over the string, seeded, with a final avalanche so near-identical ids scatter. */
function hash32(text: string, seed: number): number {
  let h = (0x811c9dc5 ^ seed) >>> 0;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
