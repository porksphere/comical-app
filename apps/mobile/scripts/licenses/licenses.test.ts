import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { withNotices } from './metro.js';
import { componentEntries, packageEntries, renderText, staleMessage, toDocument, uncovered } from './notices.js';
import { licenseOf, packageDirOf, packageDirsOf, urlOf } from './packages.js';
import { objection, parse } from './policy.js';
import { licenseText, tidy } from './texts.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'licenses-test-'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

let made = 0;

/** An installed package: its manifest and whatever files it ships. */
function install(manifest: Record<string, unknown>, files: Record<string, string> = {}, under = `tree-${made++}`): string {
  const dir = path.join(root, under, 'node_modules', ...String(manifest.name).split('/'));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(manifest));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
  return dir;
}

const MIT = 'MIT License\n\nCopyright (c) Someone\n\nPermission is hereby granted.';

describe('packageDirOf', () => {
  const at = (...parts: string[]) => path.join(path.sep, 'repo', ...parts);

  test('a file in a package', () => {
    expect(packageDirOf(at('node_modules', 'react', 'cjs', 'react.js'))).toBe(at('node_modules', 'react'));
  });

  test('a scoped package', () => {
    expect(packageDirOf(at('node_modules', '@noble', 'hashes', 'sha2.js'))).toBe(at('node_modules', '@noble', 'hashes'));
  });

  test('a package nested in another is the inner one', () => {
    expect(packageDirOf(at('node_modules', 'a', 'node_modules', 'b', 'index.js'))).toBe(at('node_modules', 'a', 'node_modules', 'b'));
  });

  test("the project's own code is nobody's package", () => {
    expect(packageDirOf(at('apps', 'mobile', 'src', 'app.tsx'))).toBeNull();
    expect(packageDirOf(at('external', 'comical', 'packages', 'core', 'src', 'index.ts'))).toBeNull();
  });

  test('a bundle names each package once', () => {
    const files = [at('node_modules', 'b', 'x.js'), at('node_modules', 'a', 'x.js'), at('node_modules', 'b', 'y.js'), at('src', 'x.ts')];
    expect(packageDirsOf(files)).toEqual([at('node_modules', 'a'), at('node_modules', 'b')]);
  });
});

describe('licenseOf', () => {
  test('an SPDX id', () => expect(licenseOf({ license: 'MIT' })).toBe('MIT'));
  test('a choice loses its outer brackets', () => expect(licenseOf({ license: '(MIT OR Apache-2.0)' })).toBe('MIT OR Apache-2.0'));
  test('brackets that group are kept', () => expect(licenseOf({ license: '(MIT OR ISC) AND (Zlib)' })).toBe('(MIT OR ISC) AND (Zlib)'));
  test('the old object form', () => expect(licenseOf({ license: { type: 'ISC', url: 'x' } })).toBe('ISC'));
  test('the old list form is a choice', () => expect(licenseOf({ licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }] })).toBe('MIT OR Apache-2.0'));
  test('a pointer to a file names nothing', () => expect(licenseOf({ license: 'SEE LICENSE IN LICENSE.txt' })).toBe(''));
  test('nothing stated', () => expect(licenseOf({})).toBe(''));
});

describe('urlOf', () => {
  test('the homepage first', () => expect(urlOf({ homepage: 'https://x.dev', repository: 'a/b' })).toBe('https://x.dev'));
  test('a git URL', () => expect(urlOf({ repository: { url: 'git+https://github.com/a/b.git' } })).toBe('https://github.com/a/b'));
  test('an ssh remote', () => expect(urlOf({ repository: { url: 'git+ssh://git@github.com/a/b.git' } })).toBe('https://github.com/a/b'));
  test('the short form', () => expect(urlOf({ repository: 'a/b' })).toBe('https://github.com/a/b'));
  test('none', () => expect(urlOf({})).toBeUndefined());
});

describe('policy', () => {
  const allowed = new Set(['MIT', 'ISC']);

  test('a permitted licence', () => expect(objection({ name: 'a', license: 'MIT' }, { allowed })).toBeUndefined());

  test('a choice passes on any one side', () => {
    expect(objection({ name: 'a', license: 'GPL-3.0-only OR MIT' }, { allowed })).toBeUndefined();
    expect(objection({ name: 'a', license: '(GPL-2.0 OR (LGPL-3.0 OR ISC))' }, { allowed })).toBeUndefined();
  });

  test('a combination needs every side', () => {
    expect(objection({ name: 'a', license: 'MIT AND GPL-3.0-only' }, { allowed })).toContain('MIT AND GPL-3.0-only');
    expect(objection({ name: 'a', license: 'MIT AND ISC' }, { allowed })).toBeUndefined();
  });

  test('AND binds tighter than OR', () => {
    expect(parse('MIT OR ISC AND GPL-3.0')).toEqual({ or: [{ id: 'MIT' }, { and: [{ id: 'ISC' }, { id: 'GPL-3.0' }] }] });
  });

  test('copyleft, source-available and unread licences are refused', () => {
    for (const license of ['GPL-3.0-only', 'LGPL-2.1', 'MPL-2.0', 'FSL-1.1-MIT', 'UNLICENSED', 'Custom']) {
      expect(objection({ name: 'a', license })).toContain(license);
    }
  });

  test('an exception clause is its own licence', () => {
    expect(objection({ name: 'a', license: 'MIT WITH Some-exception' }, { allowed })).toContain('MIT WITH Some-exception');
  });

  test('no licence named', () => expect(objection({ name: 'a', license: '' })).toBe('a names no licence'));

  test('a reviewed package passes only under the licence that was read', () => {
    const reviewed = { a: { license: 'MPL-2.0', why: 'unmodified, source linked' } };
    expect(objection({ name: 'a', license: 'MPL-2.0' }, { reviewed })).toBeUndefined();
    expect(objection({ name: 'a', license: 'GPL-3.0-only' }, { reviewed })).toContain('GPL-3.0-only');
    expect(objection({ name: 'b', license: 'MPL-2.0' }, { reviewed })).toContain('MPL-2.0');
  });
});

describe('licenseText', () => {
  const found = (dir: string, extra: Record<string, unknown> = {}) => ({ dir, name: 'pkg', license: 'MIT', ...extra });

  test('the licence file, tidied', () => {
    const dir = install({ name: 'pkg' }, { LICENSE: '\uFEFFMIT License  \r\n\r\nCopyright (c) Someone\r\n\r\nPermission is hereby granted.\r\n\r\n' });
    expect(licenseText(found(dir))).toEqual({ text: MIT });
  });

  test('other spellings and extensions', () => {
    for (const name of ['LICENCE', 'license.md', 'LICENSE.txt', 'COPYING', 'LICENSE-MIT']) {
      expect(licenseText(found(install({ name: 'pkg' }, { [name]: MIT })))).toEqual({ text: MIT });
    }
  });

  test('code named like a licence is not one', () => {
    const dir = install({ name: 'pkg', author: 'Someone' }, { 'license.js': 'module.exports = 1', 'LICENSE.json': '{}' });
    expect(licenseText(found(dir, { author: 'Someone' })).text).toContain('Copyright (c) Someone');
  });

  test('several files, and the NOTICE after them, each under its name', () => {
    const dir = install({ name: 'pkg' }, { NOTICE: 'Includes work by Others.', 'LICENSE-APACHE': 'Apache text', 'LICENSE-MIT': MIT });
    expect(licenseText(found(dir)).text).toBe(
      ['LICENSE-APACHE\n\nApache text', `LICENSE-MIT\n\n${MIT}`, 'NOTICE\n\nIncludes work by Others.'].join('\n\n----------\n\n'),
    );
  });

  test("no file: the standard text under the author's name", () => {
    const { text } = licenseText(found(install({ name: 'pkg' }), { author: 'Ada Lovelace' }));
    expect(text).toStartWith('MIT License\n\nCopyright (c) Ada Lovelace\n\nPermission is hereby granted, free of charge');
    expect(text).not.toContain('{holder}');
  });

  test('no file: a listed holder is used ahead of the author', () => {
    const { text } = licenseText(found(install({ name: 'pkg' }), { author: 'Ada' }), { pkg: '2020 The Pkg Authors' });
    expect(text).toContain('Copyright (c) 2020 The Pkg Authors');
  });

  test('no file and nobody named: a person has to say who', () => {
    expect(licenseText(found(install({ name: 'pkg' })), {}).problem).toContain('holders.json');
  });

  test('no file and no standard text for the licence', () => {
    const { text, problem } = licenseText(found(install({ name: 'pkg' }), { license: 'Zlib', author: 'Ada' }));
    expect(text).toBeUndefined();
    expect(problem).toContain('texts/Zlib.txt');
  });

  test('a licence name cannot reach outside the standard texts', () => {
    expect(licenseText(found(install({ name: 'pkg' }), { license: '../holders', author: 'Ada' })).problem).toBeDefined();
  });
});

describe('packageEntries', () => {
  test('one entry a package, on every surface that has it', () => {
    const a = install({ name: 'a', license: 'MIT', homepage: 'https://a.dev' }, { LICENSE: MIT });
    const b = install({ name: '@s/b', license: 'ISC' }, { LICENSE: 'ISC text' });
    const { entries, problems } = packageEntries({ ios: [a, b], web: [a] });
    expect(problems).toEqual([]);
    expect(entries).toEqual([
      expect.objectContaining({ name: 'a', license: 'MIT', url: 'https://a.dev', in: ['ios', 'web'], text: MIT }),
      expect.objectContaining({ name: '@s/b', license: 'ISC', in: ['ios'], text: 'ISC text' }),
    ]);
  });

  test('two copies with different texts keep both', () => {
    const one = install({ name: 'twice', license: 'MIT' }, { LICENSE: 'Copyright 2020' });
    const two = install({ name: 'twice', license: 'MIT' }, { LICENSE: 'Copyright 2024' });
    const same = install({ name: 'twice', license: 'MIT' }, { LICENSE: 'Copyright 2020' });
    const { entries } = packageEntries({ ios: [one, two, same] });
    expect(entries[0].text).toBe('Copyright 2020\n\n----------\n\nCopyright 2024');
  });

  test('a package the policy refuses, a missing text and a split licence are each reported once', () => {
    const gpl = install({ name: 'gpl', license: 'GPL-3.0-only' }, { LICENSE: 'GPL' });
    const bare = install({ name: 'bare', license: 'MIT' });
    const old = install({ name: 'split', license: 'MIT' }, { LICENSE: MIT });
    const now = install({ name: 'split', license: 'ISC' }, { LICENSE: MIT });
    const { problems } = packageEntries({ ios: [gpl, bare, old, now], android: [gpl, bare] });
    expect(problems).toHaveLength(3);
    expect(problems.join('\n')).toContain('gpl is under GPL-3.0-only');
    expect(problems.join('\n')).toContain('bare ships no licence file');
    expect(problems.join('\n')).toContain('split is installed under two licences: MIT and ISC');
  });
});

describe('the document', () => {
  const entries = [
    { name: 'zod', license: 'MIT', in: ['web', 'ios'], text: 'T1', url: 'https://zod.dev' },
    { name: '@noble/hashes', license: 'MIT', in: ['ios'], text: 'T2' },
    { name: 'Skia', license: 'BSD-3-Clause', in: ['ios'], text: 'T3', via: 'react-native-skia' },
    { name: 'abort-controller', license: 'MIT', in: ['desktop'], text: 'T1' },
  ];
  const document = toDocument(entries);

  test('sorted by name whatever the case, each text held once', () => {
    expect(document.packages.map((entry) => entry.name)).toEqual(['@noble/hashes', 'abort-controller', 'Skia', 'zod']);
    expect(document.texts).toEqual(['T2', 'T1', 'T3']);
    expect(document.packages.map((entry) => entry.text)).toEqual([0, 1, 2, 1]);
  });

  test('surfaces sorted, absent fields left out', () => {
    expect(document.packages[3]).toEqual({ name: 'zod', license: 'MIT', url: 'https://zod.dev', in: ['ios', 'web'], text: 1 });
    expect(document.packages[2]).toEqual({ name: 'Skia', license: 'BSD-3-Clause', via: 'react-native-skia', in: ['ios'], text: 2 });
  });

  test('as text: each licence once under the names it covers, for the surfaces asked', () => {
    const all = renderText(document);
    expect(all).toContain('abort-controller (MIT)\nzod (MIT) https://zod.dev\n\nT1');
    expect(all.match(/T1/g)).toHaveLength(1);
    const web = renderText(document, ['web']);
    expect(web).toContain('zod (MIT)');
    expect(web).not.toContain('Skia');
    expect(web).not.toContain('abort-controller');
  });
});

describe('uncovered', () => {
  const zod = install({ name: 'zod', license: 'MIT' }, { LICENSE: MIT });
  const hono = install({ name: 'hono', license: 'MIT' }, { LICENSE: MIT });
  const document = toDocument([
    { name: 'zod', license: 'MIT', in: ['ios', 'web'], text: MIT },
    { name: 'hono', license: 'MIT', in: ['ios'], text: MIT },
  ]);

  test('a bundle the document covers', () => expect(uncovered([zod, hono], 'ios', document)).toEqual([]));

  test('a package listed for another surface only', () => expect(uncovered([zod, hono], 'web', document)).toEqual(['hono (MIT)']));

  test('a package not listed at all', () => {
    const extra = install({ name: 'left-pad', license: 'WTFPL' }, { LICENSE: 'x' });
    expect(uncovered([zod, extra], 'ios', document)).toEqual(['left-pad (WTFPL)']);
  });

  test('a package whose licence changed under the same name', () => {
    const relicensed = install({ name: 'zod', license: 'BUSL-1.1' }, { LICENSE: 'x' });
    expect(uncovered([relicensed], 'ios', document)).toEqual(['zod (listed as MIT, installed as BUSL-1.1)']);
  });

  test('the message says what to run', () => {
    expect(staleMessage('ios', ['left-pad (WTFPL)'])).toContain('bun run licenses');
  });
});

describe('withNotices', () => {
  const zod = install({ name: 'zod', license: 'MIT' }, { LICENSE: MIT });
  const extra = install({ name: 'extra', license: 'MIT' }, { LICENSE: MIT });
  const document = () => toDocument([{ name: 'zod', license: 'MIT', in: ['ios'], text: MIT }]);
  const graph = (files: string[], transformOptions: Record<string, unknown> = { platform: 'ios' }) => ({
    dependencies: new Map(files.map((file) => [file, {}])),
    transformOptions,
  });
  const wrapped = (env: Record<string, string> = {}) =>
    withNotices({ serializer: { customSerializer: () => 'bundle' } }, { env, document }).serializer.customSerializer;

  test('a production bundle the document covers is serialized', () => {
    expect(wrapped()('entry', [], graph([path.join(zod, 'index.js')]), { dev: false })).toBe('bundle');
  });

  test('a production bundle with an unlisted package stops, naming it', () => {
    const run = () => wrapped()('entry', [{ path: path.join(extra, 'polyfill.js') }], graph([path.join(zod, 'index.js')]), { dev: false });
    expect(run).toThrow('extra (MIT)');
  });

  test('a development bundle is not checked', () => {
    expect(wrapped()('entry', [], graph([path.join(extra, 'index.js')]), { dev: true })).toBe('bundle');
  });

  test('the build-time render of a static page is not shipped, so not checked', () => {
    const server = graph([path.join(extra, 'index.js')], { platform: 'web', customTransformOptions: { environment: 'node' } });
    expect(wrapped()('entry', [], server, { dev: false })).toBe('bundle');
  });

  test('recording writes what the bundle held and checks nothing', () => {
    const record = path.join(root, 'record.jsonl');
    const serialize = wrapped({ COMICAL_NOTICES_RECORD: record });
    expect(serialize('entry', [], graph([path.join(extra, 'a.js'), path.join(extra, 'b.js')]), { dev: false })).toBe('bundle');
    expect(serialize('entry', [], graph([path.join(zod, 'a.js')], { platform: 'android' }), { dev: false })).toBe('bundle');
    const lines = fs.readFileSync(record, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    expect(lines).toEqual([
      { surface: 'ios', dirs: [extra] },
      { surface: 'android', dirs: [zod] },
    ]);
  });

  test('a config with no serializer to wrap is a mistake in the config', () => {
    expect(() => withNotices({ serializer: {} })).toThrow('withNotices');
  });
});

describe('the hand-kept components', () => {
  const components = componentEntries();

  test('each has a name, a licence, a surface and its text', () => {
    for (const component of components) {
      expect(component.name).toBeTruthy();
      expect(component.license).toBeTruthy();
      expect(component.in.length).toBeGreaterThan(0);
      expect(component.text.length).toBeGreaterThan(200);
      expect(component.text).toBe(tidy(component.text));
    }
  });

  test('none is listed twice', () => {
    const names = components.map((component) => component.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
