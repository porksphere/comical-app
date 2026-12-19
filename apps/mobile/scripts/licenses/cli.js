/**
 * Licence notices, from the command line.
 *
 *   update            Build every surface's bundle, read what each holds, and write the document.
 *   check             The committed document is well formed, within policy, holds the hand-kept
 *                     components as they are now, and covers the native harness.
 *   bundle <surface>  A bundle's files on stdin, one a line: recorded for `update`, or checked
 *                     against the document. For the builds Metro does not make (the desktop shell).
 *   render <file> [surface…]  The document as plain text, for the copies beside a build.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  MOBILE,
  NOTICES_FILE,
  SURFACES,
  componentEntries,
  packageEntries,
  readDocument,
  renderText,
  staleMessage,
  toDocument,
  uncovered,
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
    for (const surface of Object.keys(HARNESS)) dirsBySurface[surface] = [...new Set([...(dirsBySurface[surface] ?? []), ...harnessDirs(surface)])];
    const { entries, problems } = packageEntries(dirsBySurface);
    const components = componentEntries();
    const bundled = new Set(entries.map((entry) => entry.name));
    for (const { name } of components) if (bundled.has(name)) problems.push(`${name} is in components.json and also a bundled package: drop it from components.json`);
    if (problems.length) fail(['The licence notices were not written:', ...problems.map((line) => `  ${line}`)]);

    const document = toDocument([...entries, ...components]);
    fs.mkdirSync(path.dirname(NOTICES_FILE), { recursive: true });
    fs.writeFileSync(NOTICES_FILE, `${JSON.stringify(document, null, 1)}\n`);
    console.log(`${document.packages.length} entries, ${document.texts.length} texts → ${path.relative(process.cwd(), NOTICES_FILE)}`);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

function check() {
  const document = readDocument();
  const components = new Map(componentEntries().map((entry) => [entry.name, entry]));
  const problems = [];
  const names = document.packages.map((entry) => entry.name);
  if (new Set(names).size !== names.length) problems.push('an entry is listed twice');
  for (const entry of document.packages) {
    const text = document.texts[entry.text];
    if (!text) problems.push(`${entry.name} has no licence text`);
    if (!entry.in.length || entry.in.some((surface) => !SURFACES.includes(surface))) problems.push(`${entry.name} names a surface that is not one of ${SURFACES.join(', ')}`);
    const component = components.get(entry.name);
    if (component) {
      const same = component.license === entry.license && component.text === text && [...component.in].sort().join() === entry.in.join();
      if (!same) problems.push(`${entry.name} differs from components.json`);
      components.delete(entry.name);
    } else {
      const refused = objection(entry);
      if (refused) problems.push(refused);
    }
  }
  for (const name of components.keys()) problems.push(`${name} is in components.json and not in the document`);
  for (const surface of Object.keys(HARNESS)) {
    for (const missing of uncovered(harnessDirs(surface), surface, document)) problems.push(`the ${surface} harness holds ${missing}, which the document does not cover`);
  }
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

function render(file, surfaces) {
  if (!file) fail('render: name the file to write');
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, renderText(readDocument(), surfaces.length ? surfaces : SURFACES));
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'update') update();
else if (command === 'check') check();
else if (command === 'bundle') bundle(rest[0]);
else if (command === 'render') render(rest[0], rest.slice(1));
else fail('Usage: cli.js update | check | bundle <surface> | render <file> [surface…]');
