/**
 * What the native builds link beside the bundle: CocoaPods on iOS, Gradle's release classpath on
 * Android, and the Swift packages a prebuilt module was built with. A library that is an
 * installed package's own code is covered as that package is. Any other is named in native.json
 * with the notices entry that accounts for it, or the build stops.
 */
const fs = require('node:fs');
const path = require('node:path');

const { uncovered } = require('./notices');
const { packageDirOf } = require('./packages');
const { SEPARATOR, holds, paragraphs, tidy } = require('./texts');

const NATIVE_FILE = path.join(__dirname, 'native.json');

function readClaims(file = NATIVE_FILE) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** The installed package a directory is in or is, or null for the project's own. */
const packageAt = (dir) => packageDirOf(path.join(dir, 'x'));

const unquoted = (value) => value.trim().replace(/^"(.*)"$/, '$1');

/**
 * A Podfile.lock's pods, a subspec under its pod's name, and where CocoaPods was told to find
 * each one that no spec repository holds.
 */
function parsePodfileLock(text) {
  const pods = new Set();
  const sources = new Map();
  let section = '';
  let pod = '';
  for (const line of text.split(/\r?\n/)) {
    const heading = /^([A-Z][A-Z ]+):\s*$/.exec(line);
    if (heading) {
      section = heading[1];
    } else if (section === 'PODS') {
      const item = /^ {2}- "?([^\s"(:]+)/.exec(line);
      if (item) pods.add(item[1].split('/')[0]);
    } else if (section === 'EXTERNAL SOURCES') {
      const name = /^ {2}"?([^\s":]+)"?:\s*$/.exec(line);
      const source = /^ {4}:(path|podspec): (.+)$/.exec(line);
      if (name) pod = name[1];
      else if (source) sources.set(pod, { kind: source[1], at: unquoted(source[2]) });
    }
  }
  return { pods: [...pods].sort(), sources };
}

/** The list android.gradle writes: a line for each Maven artifact, Gradle project and embedded notice. */
function parseLinked(text) {
  const found = { maven: new Set(), project: new Set(), notice: new Set() };
  for (const line of text.split(/\r?\n/)) {
    const at = line.indexOf(' ');
    const kind = line.slice(0, at);
    const rest = line.slice(at + 1).trim();
    if (kind === 'maven') found.maven.add(rest.split(':').slice(0, 2).join(':'));
    else if (found[kind] && rest) found[kind].add(rest);
  }
  return { maven: [...found.maven].sort(), projects: [...found.project].sort(), embedded: [...found.notice].sort() };
}

/** The entry a table names for a library: by its whole name, then its Maven group, then the longest `prefix.*` its group is under. */
function claimed(table = {}, library) {
  const group = library.split(':')[0];
  if (table[library]) return table[library];
  if (table[group]) return table[group];
  const under = Object.keys(table)
    .filter((key) => key.endsWith('.*') && (group === key.slice(0, -2) || group.startsWith(key.slice(0, -1))))
    .sort((a, b) => b.length - a.length)[0];
  return under ? table[under] : undefined;
}

function unclaimed(libraries, table, surface, document) {
  const listed = new Map(document.packages.map((entry) => [entry.name, entry]));
  const missing = [];
  for (const library of libraries) {
    const entry = claimed(table, library);
    if (!entry) missing.push(`${library} (nothing in scripts/licenses/native.json names the entry that covers it)`);
    else if (!listed.get(entry)?.in.includes(surface)) missing.push(`${library} (native.json names ${entry}, which the notices do not list for ${surface})`);
  }
  return missing;
}

// Where React Native keeps the podspecs of other people's libraries: each fetches its source from
// elsewhere, so a pod from one is never react-native's own.
const THIRD_PARTY = /(^|\/)third-party-podspecs\//;

/**
 * What an iOS build links that the notices do not cover. A pod installed from a package's folder,
 * or from a podspec inside one (how a prebuilt module is installed), is that package, and the
 * app's own module where no package holds it. Every other pod (a spec repository's, or one of the
 * third-party podspecs) is somebody else's work and has to be named.
 */
function podsUncovered(lockfile, document, claims) {
  const { pods, sources } = parsePodfileLock(fs.readFileSync(lockfile, 'utf8'));
  const named = [];
  const dirs = [];
  for (const pod of pods) {
    const source = sources.get(pod);
    const local = source && !claimed(claims.pods, pod) && !(source.kind === 'podspec' && THIRD_PARTY.test(source.at));
    if (!local) named.push(pod);
    else dirs.push(packageAt(path.resolve(path.dirname(lockfile), source.at)));
  }
  return [...unclaimed(named, claims.pods, 'ios', document), ...uncovered(dirs.filter(Boolean), 'ios', document)];
}

/** What an Android release build links that the notices do not cover, from the list android.gradle wrote. */
function gradleUncovered(file, document, claims) {
  const { maven, projects, embedded } = parseLinked(fs.readFileSync(file, 'utf8'));
  const listed = new Map(document.packages.map((entry) => [entry.name, entry]));
  return [
    ...unclaimed(maven, claims.maven, 'android', document),
    ...uncovered(projects.map(packageAt).filter(Boolean), 'android', document),
    ...embedded.filter((name) => !listed.get(name)?.in.includes('android')).map((name) => `${name} (a notice inside a linked library; see "Notices inside Android libraries" in docs/DEVELOPMENT.md)`),
  ];
}

/** The Swift packages the given packages' prebuilt modules were built with, by product. */
function swiftProducts(dirs) {
  const products = new Set();
  for (const dir of dirs) {
    const file = path.join(dir, 'spm.config.json');
    if (!fs.existsSync(file)) continue;
    for (const product of JSON.parse(fs.readFileSync(file, 'utf8')).products ?? []) {
      for (const dependency of product.spmPackages ?? []) products.add(dependency.productName);
    }
  }
  return [...products].sort();
}

/** What the tables in native.json name that the document does not list on that table's surface. */
function danglingClaims(claims, document) {
  const surfaces = { pods: 'ios', swift: 'ios', maven: 'android' };
  return Object.entries(surfaces).flatMap(([kind, surface]) => unclaimed(Object.keys(claims[kind] ?? {}), claims[kind], surface, document));
}

/**
 * The notices found inside linked libraries, as they are kept: each name's texts, less any that
 * a longer one of the same name already holds whole, and names whose texts say the same thing
 * sharing one. Google's libraries describe one work several times over, a release apart.
 */
function condensed(raw) {
  const groups = new Map();
  for (const name of Object.keys(raw).sort((a, b) => a.localeCompare(b, 'en'))) {
    const kept = [];
    for (const text of [...new Set(raw[name].map(tidy))].filter(Boolean).sort((a, b) => b.length - a.length || a.localeCompare(b, 'en'))) {
      if (!kept.some((other) => holds(other, text))) kept.push(text);
    }
    if (!kept.length) continue;
    const key = kept.map((text) => [...paragraphs(text)].join('\n')).join(SEPARATOR);
    const group = groups.get(key) ?? { names: [], text: kept.join(SEPARATOR) };
    groups.set(key, group);
    group.names.push(name);
  }
  return [...groups.values()];
}

function nativeMessage(surface, missing) {
  return [
    `The ${surface} build links libraries the licence notices do not cover:`,
    ...missing.map((line) => `  ${line}`),
    'For a package, run `bun run licenses` in apps/mobile and commit src/data/licenses/notices.json.',
    'For any other library, add its entry to scripts/licenses/components.json, name it in scripts/licenses/native.json, then do the same.',
  ].join('\n');
}

module.exports = {
  NATIVE_FILE,
  readClaims,
  packageAt,
  parsePodfileLock,
  parseLinked,
  claimed,
  podsUncovered,
  gradleUncovered,
  swiftProducts,
  danglingClaims,
  condensed,
  nativeMessage,
};
