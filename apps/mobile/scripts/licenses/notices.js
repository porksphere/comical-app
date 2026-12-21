/**
 * The notices document: every package and component a build ships, with its licence and the text
 * that licence asks to be kept with a copy. One file (`src/data/licenses/notices.json`), read by
 * the app's Licenses screen, by the builds that check themselves against it, and by the plain-text
 * copies beside the desktop app and the web image.
 */
const fs = require('node:fs');
const path = require('node:path');

const { readPackage } = require('./packages');
const { objection } = require('./policy');
const { SEPARATOR, holds, licenseText, tidy } = require('./texts');

const MOBILE = path.resolve(__dirname, '../..');
const NOTICES_FILE = path.join(MOBILE, 'src/data/licenses/notices.json');
const COMPONENTS_FILE = path.join(__dirname, 'components.json');
const EMBEDDED_FILE = path.join(__dirname, 'embedded.json');

/** Where a copy of the app can be: the three the bundler builds, and the desktop shell's own process. */
const SURFACES = ['android', 'desktop', 'ios', 'web'];

const byName = (a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase(), 'en') || a.name.localeCompare(b.name, 'en');

/**
 * The packages behind each surface's bundle, as entries: one a name, on every surface that has
 * it. Two installed copies of a package whose texts differ keep both texts.
 */
function packageEntries(dirsBySurface) {
  const entries = new Map();
  const problems = new Set();
  for (const [surface, dirs] of Object.entries(dirsBySurface)) {
    for (const dir of dirs) {
      const found = readPackage(dir);
      const entry = entries.get(found.name) ?? { name: found.name, license: found.license, url: found.url, in: new Set(), texts: new Set() };
      entries.set(found.name, entry);
      entry.in.add(surface);
      if (entry.license !== found.license) problems.add(`${found.name} is installed under two licences: ${entry.license} and ${found.license}`);
      const { text, problem } = licenseText(found);
      if (text) entry.texts.add(text);
      else problems.add(problem);
    }
  }
  for (const entry of entries.values()) {
    const refused = objection(entry);
    if (refused) problems.add(refused);
  }
  return {
    entries: [...entries.values()].map((entry) => ({ ...entry, in: [...entry.in], text: [...entry.texts].join(SEPARATOR) })),
    problems: [...problems],
  };
}

/**
 * The hand-kept entries: what no bundler sees. Code inside a package's prebuilt binary, the font,
 * icons and adapted source in this repository, and the libraries the native builds link. `text`
 * is a file relative to the mobile app, or several where a licence comes with a NOTICE.
 */
function componentEntries(file = COMPONENTS_FILE, root = MOBILE) {
  const read = (text) => tidy(fs.readFileSync(path.join(root, text), 'utf8'));
  return JSON.parse(fs.readFileSync(file, 'utf8')).map(({ text, ...entry }) => ({ ...entry, text: [].concat(text).map(read).join(SEPARATOR) }));
}

/**
 * The notices read out of linked libraries (`cli.js embedded`): Google's Android libraries each
 * carry the notices of the open-source work inside them. One entry a name, under the file's own
 * `via` and `license`, which is how the document's copy of one is told from any other entry.
 */
function embeddedEntries(file = EMBEDDED_FILE) {
  const { via, license, in: surfaces, notices } = JSON.parse(fs.readFileSync(file, 'utf8'));
  return notices.flatMap(({ names, text }) => names.map((name) => ({ name, license, via, in: surfaces, text })));
}

/**
 * Entries with the embedded notices added. A notice for a work the entries already list is the
 * same work's, found again inside a binary: it joins that entry, where it says anything the entry
 * does not. The entry has to be on the notice's surfaces for that.
 */
function withEmbedded(entries, embedded) {
  const merged = new Map(entries.map((entry) => [entry.name, entry]));
  const problems = [];
  for (const notice of embedded) {
    const entry = merged.get(notice.name);
    if (!entry) merged.set(notice.name, notice);
    else if (!notice.in.every((surface) => [...entry.in].includes(surface))) problems.push(`${notice.name} is a notice inside a library on ${notice.in.join(', ')} and an entry that is not there: add the surface to the entry`);
    else if (!holds(entry.text, notice.text)) merged.set(notice.name, { ...entry, text: `${entry.text}${SEPARATOR}${notice.text}` });
  }
  return { entries: [...merged.values()], problems };
}

/** Entries as the stored document: sorted, each text held once. */
function toDocument(entries) {
  const texts = [];
  const indexOf = new Map();
  const packages = [...entries].sort(byName).map(({ name, license, url, via, in: surfaces, text }) => {
    if (!indexOf.has(text)) indexOf.set(text, texts.push(text) - 1);
    return { name, license, ...(url ? { url } : {}), ...(via ? { via } : {}), in: [...surfaces].sort(), text: indexOf.get(text) };
  });
  return { packages, texts };
}

function readDocument(file = NOTICES_FILE) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/**
 * What a bundle holds that the document does not cover for that surface: a package it does not
 * list there, or lists under another licence than the installed copy names.
 */
function uncovered(dirs, surface, document) {
  const listed = new Map(document.packages.map((entry) => [entry.name, entry]));
  const missing = [];
  for (const dir of dirs) {
    const { name, license } = readPackage(dir);
    const entry = listed.get(name);
    if (!entry || !entry.in.includes(surface)) missing.push(`${name} (${license || 'no licence named'})`);
    else if (entry.license !== license) missing.push(`${name} (listed as ${entry.license}, installed as ${license || 'no licence named'})`);
  }
  return [...new Set(missing)].sort();
}

function staleMessage(surface, missing) {
  return [
    `The ${surface} bundle holds packages the licence notices do not cover:`,
    ...missing.map((line) => `  ${line}`),
    'Run `bun run licenses` in apps/mobile and commit src/data/licenses/notices.json.',
  ].join('\n');
}

/** The document as plain text for one or more surfaces: each licence text once, under the names it covers. */
function renderText(document, surfaces = SURFACES) {
  const shown = document.packages.filter((entry) => entry.in.some((surface) => surfaces.includes(surface)));
  const groups = new Map();
  for (const entry of shown) groups.set(entry.text, [...(groups.get(entry.text) ?? []), entry]);
  const rule = '='.repeat(78);
  const blocks = [...groups].map(([text, entries]) =>
    [...entries.map((entry) => `${entry.name} (${entry.license})${entry.url ? ` ${entry.url}` : ''}`), '', document.texts[text]].join('\n'),
  );
  return [
    'Comical includes the work of others. Each is listed here with its license, and the',
    'text that license asks to be kept with every copy.',
    '',
    ...blocks.flatMap((block) => [rule, block, '']),
  ].join('\n');
}

module.exports = {
  MOBILE,
  NOTICES_FILE,
  EMBEDDED_FILE,
  SURFACES,
  packageEntries,
  componentEntries,
  embeddedEntries,
  withEmbedded,
  toDocument,
  readDocument,
  uncovered,
  staleMessage,
  renderText,
};
