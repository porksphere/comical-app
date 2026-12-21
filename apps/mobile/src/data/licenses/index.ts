/**
 * The licence notices the app carries for the work of others it ships: what the Licenses screen
 * shows. `notices.json` is generated (`bun run licenses`, `scripts/licenses/`) and every production
 * bundle is checked against it as it is built, so the list is what the build holds.
 *
 * Free of react-native imports, so it can be tested: which surfaces this copy is, is an argument.
 */

/** Where a copy of the app can be. A desktop install is `web` and `desktop`: the page, and the shell's own process. */
export type Surface = 'android' | 'desktop' | 'ios' | 'web';

export type LicenseEntry = {
  name: string;
  /** An SPDX expression, or the licence's own name where it has no id. */
  license: string;
  url?: string;
  /** What it comes inside, for code no package list names: a library in another's prebuilt binary. */
  via?: string;
  in: readonly Surface[];
  /** Index into `texts`: many packages share one text. */
  text: number;
};

export type Notices = { packages: readonly LicenseEntry[]; texts: readonly string[] };

let loading: Promise<Notices> | undefined;

/** The notices, read when the screen first opens: a chunk of its own on the web. */
export function loadNotices(): Promise<Notices> {
  return (loading ??= import('./notices.json').then((module) => module.default as Notices));
}

/** The entries a copy on these surfaces holds, in the document's order. */
export function entriesOn(notices: Notices, surfaces: readonly Surface[]): LicenseEntry[] {
  return notices.packages.filter((entry) => entry.in.some((surface) => surfaces.includes(surface)));
}

const ITEM = /^\s*(?:[-*•]|\d{1,2}[.)]|\(?[a-z]\)|\(?[ivx]{1,4}\))\s/i;
const OWN_LINE = /^\s*(?:copyright\b|\(c\)|©|https?:\/\/)/i;
/** Indented this far, a line was centred by hand: a title. */
const CENTRED = /^\s{16}/;

/**
 * A licence text with its paragraphs rejoined. The files are wrapped at about 80 columns, and a
 * phone wraps each of those lines again part way through. A break is kept after a line that ends
 * short of the margin (a heading, a name), and around a list item, a copyright line, an address
 * or a centred title.
 */
export function unwrapped(text: string): string {
  const lines = text.split('\n');
  const margin = Math.min(100, Math.max(60, ...lines.map((line) => line.trimEnd().length)));
  const out: string[] = [];
  let joining = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (out.length && out[out.length - 1] !== '') out.push('');
      joining = false;
      continue;
    }
    const alone = OWN_LINE.test(raw) || CENTRED.test(raw);
    if (joining && !alone && !ITEM.test(raw)) out[out.length - 1] += ` ${line}`;
    else out.push(line);
    joining = !alone && raw.trimEnd().length >= margin * 0.7;
  }
  return out.join('\n').trim();
}
