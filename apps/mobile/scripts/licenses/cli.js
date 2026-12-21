/**
 * Licence notices, from the command line.
 *
 *   update            Build every surface's bundle, read what each holds, and write the document.
 *   check             The committed document is well formed, within policy, holds the hand-kept
 *                     components as they are now, and covers the native harness.
 *   bundle <surface>  A bundle's files on stdin, one a line: recorded for `update`, or checked
 *                     against the document. For the builds Metro does not make (the desktop shell).
 *   linked ios <Podfile.lock> | linked android <list>
 *                     What a native build links, checked against the document: the pods CocoaPods
 *                     resolved, or the list android.gradle writes.
 *   embedded <file>   Keep the notices android.gradle read out of the linked libraries.
 *   render <file> [surface…]  The document as plain text, for the copies beside a build.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { condensed, danglingClaims, gradleUncovered, nativeMessage, packageAt, parseLinked, parsePodfileLock, podsUncovered, readClaims, swiftProducts } = require('./native');
const {
  EMBEDDED_FILE,
  MOBILE,
  NOTICES_FILE,
  SURFACES,
  componentEntries,
  embeddedEntries,
  packageEntries,
  readDocument,
  renderText,
  staleMessage,
  toDocument,
  uncovered,
  withEmbedded,
} = require('./notices');
const { packageDirsOf } = require('./packages');
const { objection } = require('./policy');

const DESKTOP = path.resolve(MOBILE, '../desktop');

// The core's own bundle, which each native host evaluates beside the app's. Metro never sees it,
// and it is built in the submodule, so it is read here rather than checked as it is built.
const HARNESS_SOURCE = path.resolve(MOBILE, '../../external/comical/packages/host-native/src');
const HARNESS = { ios: 'entry-jsc.ts', android: 'entry-quickjs.ts' };

function fail(lines) {
  console.error([].concat(lines).join('\n'));
  process.exit(1);
}

function run(command, args, options) {
  const { status } = spawnSync(command, args, { stdio: ['ignore', 'inherit', 'inherit'], shell: process.platform === 'win32', ...options });
  if (status !== 0) fail(`${command} ${args.join(' ')} failed`);
}

function harnessDirs(surface) {
  const entry = path.join(HARNESS_SOURCE, HARNESS[surface]);
  const { status, stdout } = spawnSync('bun', [path.join(__dirname, 'inputs.mjs'), 'browser', entry], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  if (status !== 0) fail(`The native harness (${entry}) did not bundle: check out the comical submodule and install its dependencies.`);
  return packageDirsOf(stdout.split('\n').filter(Boolean));
}

function autolinked(...args) {
  const { status, stdout } = spawnSync('npx', ['expo-modules-autolinking', ...args, '--json'], { cwd: MOBILE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], shell: process.platform === 'win32' });
  if (status !== 0) fail(`expo-modules-autolinking ${args.join(' ')} failed`);
  return JSON.parse(stdout);
}

/**
 * The installed packages whose native code a platform's build links, as the two autolinkers
 * resolve them: their JavaScript need not be in the bundle for their binary to be in the app.
 */
function linkedDirs(surface) {
  const modules = autolinked('resolve', '--platform', surface === 'ios' ? 'apple' : surface);
  const libraries = autolinked('react-native-config', '--platform', surface).dependencies ?? {};
  const dirs = [
    ...(modules.modules ?? modules).flatMap((module) => [...(module.pods ?? []).map((pod) => pod.podspecDir), ...(module.projects ?? []).map((project) => project.sourceDir)]),
    ...Object.values(libraries).filter((library) => library.platforms?.[surface]).map((library) => library.root),
  ];
  return [...new Set(dirs.map(packageAt).filter(Boolean))].sort();
}

/** What the native side of the document gets wrong that no native build is needed to see. */
function nativeProblems(document, linked) {
  const claims = readClaims();
  return [
    ...danglingClaims(claims, document),
    ...swiftProducts(linked.ios)
      .filter((product) => !claims.swift?.[product])
      .map((product) => `${product}, a Swift package a prebuilt module was built with (nothing in scripts/licenses/native.json names the entry that covers it)`),
  ];
}

function update() {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'comical-notices-'));
  const record = path.join(scratch, 'record.jsonl');
  const env = { ...process.env, COMICAL_NOTICES_RECORD: record };
  try {
    run('npx', ['expo', 'export', '--platform', 'all', '--no-minify', '--no-bytecode', '--output-dir', path.join(scratch, 'export')], { cwd: MOBILE, env });
    run('bun', ['run', 'build:main'], { cwd: DESKTOP, env });

    const dirsBySurface = {};
    for (const line of fs.readFileSync(record, 'utf8').split('\n').filter(Boolean)) {
      const { surface, dirs } = JSON.parse(line);
      dirsBySurface[surface] = [...new Set([...(dirsBySurface[surface] ?? []), ...dirs])];
    }
    const linked = { ios: linkedDirs('ios'), android: linkedDirs('android') };
    for (const surface of Object.keys(HARNESS)) dirsBySurface[surface] = [...new Set([...(dirsBySurface[surface] ?? []), ...harnessDirs(surface), ...linked[surface]])];
    const { entries, problems } = packageEntries(dirsBySurface);
    const components = componentEntries();
    const bundled = new Set(entries.map((entry) => entry.name));
    for (const { name } of components) if (bundled.has(name)) problems.push(`${name} is in components.json and also a bundled package: drop it from components.json`);
    const all = withEmbedded([...entries, ...components], embeddedEntries());
    const document = toDocument(all.entries);
    problems.push(...all.problems, ...nativeProblems(document, linked));
    if (problems.length) fail(['The licence notices were not written:', ...problems.map((line) => `  ${line}`)]);

    fs.mkdirSync(path.dirname(NOTICES_FILE), { recursive: true });
    fs.writeFileSync(NOTICES_FILE, `${JSON.stringify(document, null, 1)}\n`);
    console.log(`${document.packages.length} entries, ${document.texts.length} texts → ${path.relative(process.cwd(), NOTICES_FILE)}`);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

function check() {
  const document = readDocument();
  const components = componentEntries();
  const embedded = embeddedEntries();
  const byHand = new Set(components.map((entry) => entry.name));
  const isNotice = (entry) => entry.via === embedded[0]?.via && entry.license === embedded[0]?.license;
  const packages = document.packages.filter((entry) => !byHand.has(entry.name) && !isNotice(entry));
  const expected = withEmbedded([...packages.map((entry) => ({ ...entry, text: document.texts[entry.text] })), ...components], embedded);
  const kept = new Map(expected.entries.map((entry) => [entry.name, entry]));
  const problems = [...expected.problems];
  const names = document.packages.map((entry) => entry.name);
  if (new Set(names).size !== names.length) problems.push('an entry is listed twice');
  for (const entry of document.packages) {
    const text = document.texts[entry.text];
    const source = byHand.has(entry.name) ? 'components.json' : 'embedded.json';
    const now = kept.get(entry.name);
    if (!text) problems.push(`${entry.name} has no licence text`);
    if (!entry.in.length || entry.in.some((surface) => !SURFACES.includes(surface))) problems.push(`${entry.name} names a surface that is not one of ${SURFACES.join(', ')}`);
    if (!now) problems.push(`${entry.name} is a notice the document holds and embedded.json does not`);
    else if (now.license !== entry.license || now.text !== text || [...now.in].sort().join() !== entry.in.join()) problems.push(`${entry.name} differs from ${source}`);
    kept.delete(entry.name);
    const refused = packages.includes(entry) && objection(entry);
    if (refused) problems.push(refused);
  }
  for (const name of kept.keys()) problems.push(`${name} is in ${byHand.has(name) ? 'components.json' : 'embedded.json'} and not in the document`);
  for (const surface of Object.keys(HARNESS)) {
    for (const missing of uncovered(harnessDirs(surface), surface, document)) problems.push(`the ${surface} harness holds ${missing}, which the document does not cover`);
  }
  const linked = { ios: linkedDirs('ios'), android: linkedDirs('android') };
  for (const [surface, dirs] of Object.entries(linked)) {
    for (const missing of uncovered(dirs, surface, document)) problems.push(`the ${surface} build links ${missing}, which the document does not cover`);
  }
  problems.push(...nativeProblems(document, linked));
  if (problems.length) fail(['The licence notices need another `bun run licenses`:', ...problems.map((line) => `  ${line}`)]);
  console.log(`${document.packages.length} entries, ${document.texts.length} texts: in order.`);
}

function bundle(surface) {
  if (!SURFACES.includes(surface)) fail(`bundle: name one of ${SURFACES.join(', ')}`);
  const dirs = packageDirsOf(fs.readFileSync(0, 'utf8').split('\n').filter(Boolean));
  if (process.env.COMICAL_NOTICES_RECORD) {
    fs.appendFileSync(process.env.COMICAL_NOTICES_RECORD, `${JSON.stringify({ surface, dirs })}\n`);
    return;
  }
  const missing = uncovered(dirs, surface, readDocument());
  if (missing.length) fail(staleMessage(surface, missing));
}

function linked(surface, file) {
  const missing = surface === 'ios' ? podsUncovered : surface === 'android' ? gradleUncovered : undefined;
  if (!missing || !file) fail('linked: name ios and a Podfile.lock, or android and the list android.gradle wrote');
  const found = missing(file, readDocument(), readClaims());
  if (found.length) fail(nativeMessage(surface, found));
  const text = fs.readFileSync(file, 'utf8');
  const { pods } = parsePodfileLock(text);
  const { maven, projects, embedded: notices } = parseLinked(text);
  console.log(surface === 'ios' ? `${pods.length} pods: covered.` : `${maven.length} Maven artifacts, ${projects.length} projects, ${notices.length} notices inside them: covered.`);
}

function embedded(file) {
  if (!file) fail('embedded: name the embedded.json a Gradle build wrote (android/app/build/licence-notices)');
  const { notices: _replaced, ...head } = JSON.parse(fs.readFileSync(EMBEDDED_FILE, 'utf8'));
  const notices = condensed(JSON.parse(fs.readFileSync(file, 'utf8')));
  fs.writeFileSync(EMBEDDED_FILE, `${JSON.stringify({ ...head, notices }, null, 1)}\n`);
  console.log(`${notices.reduce((count, notice) => count + notice.names.length, 0)} names, ${notices.length} texts → ${path.relative(process.cwd(), EMBEDDED_FILE)}. Now run \`bun run licenses\`.`);
}

function render(file, surfaces) {
  if (!file) fail('render: name the file to write');
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, renderText(readDocument(), surfaces.length ? surfaces : SURFACES));
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'update') update();
else if (command === 'check') check();
else if (command === 'bundle') bundle(rest[0]);
else if (command === 'linked') linked(rest[0], rest[1]);
else if (command === 'embedded') embedded(rest[0]);
else if (command === 'render') render(rest[0], rest.slice(1));
else fail('Usage: cli.js update | check | bundle <surface> | linked <ios|android> <file> | embedded <file> | render <file> [surface…]');
