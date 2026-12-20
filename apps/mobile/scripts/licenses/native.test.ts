import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { claimed, condensed, danglingClaims, gradleUncovered, nativeMessage, packageAt, parseLinked, parsePodfileLock, podsUncovered, readClaims, swiftProducts } from './native.js';
import { componentEntries, embeddedEntries, readDocument, toDocument, withEmbedded } from './notices.js';
import { SEPARATOR, holds } from './texts.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'licenses-native-test-'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const project = path.join(root, 'project');

function write(file: string, text: string): string {
  const at = path.join(project, file);
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, text);
  return at;
}

function install(name: string, license = 'MIT', files: Record<string, string> = {}): string {
  write(`node_modules/${name}/package.json`, JSON.stringify({ name, license }));
  for (const [file, text] of Object.entries(files)) write(`node_modules/${name}/${file}`, text);
  return path.join(project, 'node_modules', name);
}

const LOCK = `PODS:
  - boost (1.84.0)
  - EXConstants (18.0.9):
    - ExpoModulesCore
  - ExpoImage (58.0.12):
    - ExpoModulesCore
  - ExpoModulesCore (3.0.21):
    - React-Core
  - HomeWidgets (1.0.0):
    - ExpoModulesCore
  - React-Core (0.81.4):
    - glog
    - React-Core/Default (= 0.81.4)
  - React-Core/Default (0.81.4):
    - glog
  - "RNSentry/HybridSDK (7.2.0)":
    - React-Core
  - SocketRocket (0.7.1)

DEPENDENCIES:
  - boost (from \`../node_modules/react-native/third-party-podspecs/boost.podspec\`)
  - EXConstants (from \`../node_modules/expo-constants/ios\`)

SPEC REPOS:
  trunk:
    - SocketRocket

EXTERNAL SOURCES:
  boost:
    :podspec: "../node_modules/react-native/third-party-podspecs/boost.podspec"
  EXConstants:
    :path: "../node_modules/expo-constants/ios"
  ExpoImage:
    :podspec: "../node_modules/expo-image/ios/ExpoImage.podspec"
  ExpoModulesCore:
    :path: "../node_modules/expo-modules-core"
  HomeWidgets:
    :path: "../modules/home-widgets/ios"
  React-Core:
    :path: "../node_modules/react-native/"
  "RNSentry":
    :path: "../node_modules/@sentry/react-native"

SPEC CHECKSUMS:
  boost: 7e761d76ca2ce687f7cc98e698152abd03a18f90
  SocketRocket: d4aabe649be1e368d1318fdf28a022d714d65748

PODFILE CHECKSUM: 0f6b9a3e9f5f0a8c1d2e3f4a5b6c7d8e9f0a1b2c

COCOAPODS: 1.16.2
`;

describe('parsePodfileLock', () => {
  const { pods, sources } = parsePodfileLock(LOCK);

  test('each pod once, a subspec under its pod, a dependency not counted for itself', () => {
    expect(pods).toEqual(['EXConstants', 'ExpoImage', 'ExpoModulesCore', 'HomeWidgets', 'RNSentry', 'React-Core', 'SocketRocket', 'boost']);
  });

  test('where each pod outside the spec repositories comes from', () => {
    expect(sources.get('boost')).toEqual({ kind: 'podspec', at: '../node_modules/react-native/third-party-podspecs/boost.podspec' });
    expect(sources.get('EXConstants')).toEqual({ kind: 'path', at: '../node_modules/expo-constants/ios' });
    expect(sources.get('RNSentry')).toEqual({ kind: 'path', at: '../node_modules/@sentry/react-native' });
    expect(sources.has('SocketRocket')).toBe(false);
  });

  test('Windows line ends', () => {
    expect(parsePodfileLock(LOCK.replace(/\n/g, '\r\n')).pods).toEqual(pods);
  });
});

describe('parseLinked', () => {
  const linked = parseLinked(['maven com.squareup.okio:okio-jvm:3.9.1', 'maven com.squareup.okio:okio-jvm:3.9.0', 'project /repo/node_modules/expo-image/android', 'notice Abseil', 'notice libjpeg-turbo', 'notice Abseil', ''].join('\n'));

  test('an artifact without its version, once', () => expect(linked.maven).toEqual(['com.squareup.okio:okio-jvm']));
  test('a project by its folder', () => expect(linked.projects).toEqual(['/repo/node_modules/expo-image/android']));
  test('a notice by its name, spaces kept', () => expect(linked.embedded).toEqual(['Abseil', 'libjpeg-turbo']));
});

describe('claimed', () => {
  const table = {
    'androidx.*': 'AndroidX',
    'androidx.datastore:datastore-preferences-external-protobuf': 'Protocol Buffers',
    'androidx.compose.*': 'Compose',
    'com.squareup.okio': 'Okio',
    'com.squareup.okio:okio-zstd': 'okio-zstd',
    'io.github.expo': 'expo',
  };

  test('the artifact itself ahead of its group', () => {
    expect(claimed(table, 'com.squareup.okio:okio-zstd')).toBe('okio-zstd');
    expect(claimed(table, 'com.squareup.okio:okio-jvm')).toBe('Okio');
    expect(claimed(table, 'androidx.datastore:datastore-preferences-external-protobuf')).toBe('Protocol Buffers');
  });

  test('a prefix covers the group it names and every group under it, the longest first', () => {
    expect(claimed(table, 'androidx:core')).toBe('AndroidX');
    expect(claimed(table, 'androidx.core:core-ktx')).toBe('AndroidX');
    expect(claimed(table, 'androidx.compose.ui:ui')).toBe('Compose');
  });

  test('a group that only begins with the same letters is not under it', () => {
    expect(claimed(table, 'androidxtra.core:core')).toBeUndefined();
    expect(claimed(table, 'io.github.expo.modules:thing')).toBeUndefined();
  });

  test('a pod is a name with no group', () => {
    expect(claimed({ boost: 'Boost' }, 'boost')).toBe('Boost');
    expect(claimed({ boost: 'Boost' }, 'glog')).toBeUndefined();
    expect(claimed(undefined, 'glog')).toBeUndefined();
  });
});

describe('packageAt', () => {
  test('a folder inside a package, and the package itself', () => {
    expect(packageAt(path.join(project, 'node_modules', 'expo-constants', 'ios'))).toBe(path.join(project, 'node_modules', 'expo-constants'));
    expect(packageAt(path.join(project, 'node_modules', '@sentry', 'react-native'))).toBe(path.join(project, 'node_modules', '@sentry', 'react-native'));
  });

  test("the app's own module is nobody's package", () => {
    expect(packageAt(path.join(project, 'modules', 'home-widgets', 'ios'))).toBeNull();
  });
});

describe('podsUncovered', () => {
  install('expo-constants');
  install('expo-image');
  install('expo-modules-core');
  install('react-native');
  install('@sentry/react-native');
  const lockfile = write('ios/Podfile.lock', LOCK);
  const listed = (name: string, surfaces = ['ios'], license = 'MIT') => ({ name, license, in: surfaces, text: 'T' });
  const packages = [listed('expo-constants'), listed('expo-modules-core'), listed('react-native'), listed('@sentry/react-native'), listed('expo-image')];
  const claims = { pods: { boost: 'Boost', SocketRocket: 'SocketRocket' } };

  test('every pod accounted for', () => {
    const document = toDocument([...packages, listed('Boost'), listed('SocketRocket')]);
    expect(podsUncovered(lockfile, document, claims)).toEqual([]);
  });

  test("a pod from a package's folder is that package, which has to be listed for iOS", () => {
    const document = toDocument([listed('expo-constants', ['android']), ...packages.slice(1), listed('Boost'), listed('SocketRocket')]);
    expect(podsUncovered(lockfile, document, claims)).toEqual(['expo-constants (MIT)']);
  });

  test("a pod from a podspec inside a package is that package's too", () => {
    const document = toDocument([...packages.slice(0, 4), listed('Boost'), listed('SocketRocket')]);
    expect(podsUncovered(lockfile, document, claims)).toEqual(['expo-image (MIT)']);
  });

  test('a pod from a spec repository or a third-party podspec is named, or reported', () => {
    const document = toDocument([...packages, listed('Boost'), listed('SocketRocket')]);
    expect(podsUncovered(lockfile, document, { pods: { boost: 'Boost' } })).toEqual(['SocketRocket (nothing in scripts/licenses/native.json names the entry that covers it)']);
    expect(podsUncovered(lockfile, document, {})).toHaveLength(2);
  });

  test('a name that leads to no entry for iOS is reported', () => {
    const document = toDocument([...packages, listed('Boost', ['android']), listed('SocketRocket')]);
    expect(podsUncovered(lockfile, document, claims)).toEqual(['boost (native.json names Boost, which the notices do not list for ios)']);
  });

  test('a claim on a pod from a folder is used ahead of the folder', () => {
    const document = toDocument([...packages.slice(1), listed('Boost'), listed('SocketRocket'), listed('Constants')]);
    expect(podsUncovered(lockfile, document, { pods: { ...claims.pods, EXConstants: 'Constants' } })).toEqual([]);
  });

  test('the message says where each kind of library goes', () => {
    const message = nativeMessage('ios', ['glog (nothing names it)']);
    expect(message).toContain('  glog (nothing names it)');
    expect(message).toContain('bun run licenses');
    expect(message).toContain('scripts/licenses/native.json');
  });
});

describe('gradleUncovered', () => {
  const image = install('expo-image');
  const list = (lines: string[]) => write(`linked-${lines.length}-${lines.join('').length}.txt`, lines.join('\n'));
  const listed = (name: string, surfaces = ['android']) => ({ name, license: 'MIT', in: surfaces, text: 'T' });
  const claims = { maven: { 'com.squareup.okio': 'Okio', 'androidx.*': 'AndroidX' } };
  const lines = ['maven com.squareup.okio:okio-jvm:3.9.1', 'maven androidx.core:core:1.16.0', `project ${path.join(image, 'android')}`, `project ${path.join(project, 'android', 'app')}`, 'notice Abseil'];

  test('every library accounted for', () => {
    const document = toDocument([listed('Okio'), listed('AndroidX'), listed('expo-image'), listed('Abseil')]);
    expect(gradleUncovered(list(lines), document, claims)).toEqual([]);
  });

  test('an artifact nothing names, a project whose package is not listed, and a notice not kept', () => {
    const document = toDocument([listed('Okio'), listed('AndroidX'), listed('expo-image', ['ios'])]);
    const missing = gradleUncovered(list([...lines, 'maven org.example:thing:1.0']), document, claims);
    expect(missing).toEqual([
      'org.example:thing (nothing in scripts/licenses/native.json names the entry that covers it)',
      'expo-image (MIT)',
      'Abseil (a notice inside a linked library; see "Notices inside Android libraries" in docs/DEVELOPMENT.md)',
    ]);
  });
});

describe('swiftProducts', () => {
  test('the packages a prebuilt module was built with, from each package that names any', () => {
    const image = install('expo-image-prebuilt', 'MIT', {
      'spm.config.json': JSON.stringify({ products: [{ name: 'ExpoImage', spmPackages: [{ productName: 'SDWebImage' }, { productName: 'libavif' }] }, { name: 'Other' }] }),
    });
    const camera = install('expo-camera-prebuilt', 'MIT', { 'spm.config.json': JSON.stringify({ products: [{ spmPackages: [{ productName: 'ZXingObjC' }, { productName: 'SDWebImage' }] }] }) });
    const plain = install('plain');
    expect(swiftProducts([image, camera, plain])).toEqual(['SDWebImage', 'ZXingObjC', 'libavif']);
  });
});

describe('danglingClaims', () => {
  const document = toDocument([
    { name: 'Boost', license: 'BSL-1.0', in: ['ios'], text: 'T' },
    { name: 'Okio', license: 'Apache-2.0', in: ['android'], text: 'T' },
  ]);

  test('every name leads to an entry on its own platform', () => {
    expect(danglingClaims({ pods: { boost: 'Boost' }, maven: { 'com.squareup.okio': 'Okio' } }, document)).toEqual([]);
  });

  test('a name with no entry, or an entry on the other platform', () => {
    const dangling = danglingClaims({ pods: { boost: 'Okio' }, swift: { libavif: 'libavif' }, maven: { 'org.x.*': 'Boost' } }, document);
    expect(dangling).toEqual([
      'boost (native.json names Okio, which the notices do not list for ios)',
      'libavif (native.json names libavif, which the notices do not list for ios)',
      'org.x.* (native.json names Boost, which the notices do not list for android)',
    ]);
  });
});

describe('holds', () => {
  const licence = 'Permission is hereby granted,\nfree of charge.\n\nTHE SOFTWARE IS PROVIDED "AS IS".';

  test('the same words wrapped and spaced another way', () => {
    expect(holds(licence, 'Permission is hereby   granted, free of charge.\n\n\nTHE SOFTWARE IS\nPROVIDED "AS IS".')).toBe(true);
  });

  test('a paragraph the other broke in two', () => {
    expect(holds('Permission is hereby granted, free of charge. THE SOFTWARE IS PROVIDED "AS IS".', licence)).toBe(true);
  });

  test('one more line is something more said', () => {
    expect(holds(licence, `Copyright (c) Someone\n\n${licence}`)).toBe(false);
    expect(holds(`Copyright (c) Someone\n\n${licence}`, licence)).toBe(true);
  });
});

describe('condensed', () => {
  const short = 'Copyright A\n\nPermission is granted.';
  const long = 'Copyright A\n\nPermission is granted.\n\nAnd a patent grant.';

  test('a text a longer one of the same name holds is dropped', () => {
    expect(condensed({ Abseil: [short, long, `${short}\n`] })).toEqual([{ names: ['Abseil'], text: long }]);
  });

  test('texts that differ are both kept, the longer first', () => {
    const other = 'Copyright B\n\nAnother licence altogether.';
    expect(condensed({ zlib: [other, long] })).toEqual([{ names: ['zlib'], text: [other, long].sort((a, b) => b.length - a.length).join(SEPARATOR) }]);
  });

  test('names that say the same thing share one text, however it is wrapped', () => {
    const [group, alone] = condensed({ Beta: ['Copyright A\n\nPermission\nis granted.'], Alpha: [short], Gamma: [long], Empty: ['  '] });
    expect(group.names).toEqual(['Alpha', 'Beta']);
    expect(alone.names).toEqual(['Gamma']);
  });
});

describe('withEmbedded', () => {
  const notice = (name: string, text: string) => ({ name, license: 'See its notice', via: "Google's Android libraries", in: ['android'], text });
  const zlib = { name: 'zlib', license: 'Zlib', in: ['android', 'ios'], text: 'Copyright Jean-loup Gailly\n\nThis software is provided as-is.' };

  test('a notice for a work not listed is an entry of its own', () => {
    const { entries, problems } = withEmbedded([zlib], [notice('Abseil', 'Apache')]);
    expect(problems).toEqual([]);
    expect(entries).toEqual([zlib, notice('Abseil', 'Apache')]);
  });

  test('a notice for a listed work that says nothing new changes nothing', () => {
    expect(withEmbedded([zlib], [notice('zlib', 'This software is\nprovided as-is.')]).entries).toEqual([zlib]);
  });

  test('a notice that says more joins the entry, which keeps its licence and surfaces', () => {
    const { entries } = withEmbedded([zlib], [notice('zlib', 'Copyright Google\n\nThis software is provided as-is.')]);
    expect(entries).toEqual([{ ...zlib, text: `${zlib.text}${SEPARATOR}Copyright Google\n\nThis software is provided as-is.` }]);
  });

  test('an entry that is not where the notice was found is reported', () => {
    const { entries, problems } = withEmbedded([{ ...zlib, in: ['ios'] }], [notice('zlib', 'Copyright Google')]);
    expect(entries).toEqual([{ ...zlib, in: ['ios'] }]);
    expect(problems).toEqual(['zlib is a notice inside a library on android and an entry that is not there: add the surface to the entry']);
  });
});

describe('a component whose licence comes with a NOTICE', () => {
  test('its files are held as one text, in the order given', () => {
    write('one.txt', 'The licence.\r\n');
    write('two.txt', '\nThe notice.  \n');
    const file = write('components.json', JSON.stringify([{ name: 'Both', license: 'Apache-2.0', in: ['android'], text: ['one.txt', 'two.txt'] }, { name: 'One', license: 'MIT', in: ['ios'], text: 'one.txt' }]));
    const [both, one] = componentEntries(file, project);
    expect(both.text).toBe(`The licence.${SEPARATOR}The notice.`);
    expect(one.text).toBe('The licence.');
  });
});

describe('the committed tables', () => {
  const document = readDocument();
  const claims = readClaims();

  test('every name in native.json leads to an entry on its platform', () => {
    expect(danglingClaims(claims, document)).toEqual([]);
  });

  test('every notice kept from the Android libraries is in the document, for Android', () => {
    const listed = new Map(document.packages.map((entry: { name: string; in: string[] }) => [entry.name, entry.in]));
    const embedded = embeddedEntries();
    expect(embedded.length).toBeGreaterThan(0);
    for (const notice of embedded) expect(listed.get(notice.name) ?? []).toContain('android');
  });

  test('no notice is kept under two texts', () => {
    const names = embeddedEntries().map((notice: { name: string }) => notice.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
