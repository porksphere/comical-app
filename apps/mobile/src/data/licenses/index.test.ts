import { describe, expect, test } from 'bun:test';

import { entriesOn, loadNotices, unwrapped, type Notices } from './index';

describe('unwrapped', () => {
  test('a wrapped paragraph is one line again', () => {
    const text = [
      'Permission is hereby granted, free of charge, to any person obtaining a copy',
      'of this software and associated documentation files (the "Software"), to deal',
      'in the Software without restriction.',
      '',
      'The above copyright notice and this permission notice shall be included in all',
      'copies or substantial portions of the Software.',
    ].join('\n');
    expect(unwrapped(text)).toBe(
      [
        'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction.',
        '',
        'The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.',
      ].join('\n'),
    );
  });

  test('a heading and the names under it keep their lines', () => {
    const text = [
      'QuickJS Javascript Engine',
      '',
      'Copyright (c) 2017-2021 Fabrice Bellard',
      'Copyright (c) 2017-2021 Charlie Gordon',
      '',
      'Permission is hereby granted, free of charge, to any person obtaining a copy',
      'of this software.',
    ].join('\n');
    expect(unwrapped(text).split('\n').slice(0, 4)).toEqual([
      'QuickJS Javascript Engine',
      '',
      'Copyright (c) 2017-2021 Fabrice Bellard',
      'Copyright (c) 2017-2021 Charlie Gordon',
    ]);
  });

  test('a long copyright line is not run into the next', () => {
    const text = [
      'Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) and its many contributors',
      'Copyright (c) 2013-present The Other Project Authors and everyone who ever sent a patch',
      'All rights reserved.',
    ].join('\n');
    expect(unwrapped(text).split('\n')).toHaveLength(3);
  });

  test('list items stay apart, each rejoined', () => {
    const text = [
      'Redistribution and use in source and binary forms, with or without modification,',
      'are permitted provided that the following conditions are met:',
      '',
      '   * Redistributions of source code must retain the above copyright notice,',
      '     this list of conditions and the following disclaimer.',
      '   * Redistributions in binary form must reproduce the above copyright notice,',
      '     this list of conditions and the following disclaimer in the documentation.',
      '   1. Neither the name of the copyright holder nor the names of its contributors',
      '      may be used to endorse or promote products derived from this software.',
    ].join('\n');
    expect(unwrapped(text).split('\n')).toEqual([
      'Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:',
      '',
      '* Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.',
      '* Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation.',
      '1. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software.',
    ]);
  });

  test('indentation and runs of blank lines go', () => {
    const text = ['                                 Apache License', '                           Version 2.0, January 2004', '', '', '   1. Definitions.'].join('\n');
    expect(unwrapped(text)).toBe('Apache License\nVersion 2.0, January 2004\n\n1. Definitions.');
  });

  test('text that was never wrapped is left as it is', () => {
    const long = 'Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.';
    expect(unwrapped(`ISC License\n\n${long}\n\nTHE SOFTWARE IS PROVIDED "AS IS".`)).toBe(`ISC License\n\n${long}\n\nTHE SOFTWARE IS PROVIDED "AS IS".`);
  });
});

describe('entriesOn', () => {
  const notices: Notices = {
    packages: [
      { name: 'electron-updater', license: 'MIT', in: ['desktop'], text: 0 },
      { name: 'QuickJS', license: 'MIT', in: ['android'], text: 0 },
      { name: 'zod', license: 'MIT', in: ['android', 'desktop', 'ios', 'web'], text: 0 },
    ],
    texts: ['MIT'],
  };
  const names = (surfaces: Parameters<typeof entriesOn>[1]) => entriesOn(notices, surfaces).map((entry) => entry.name);

  test('a phone holds its own platform', () => {
    expect(names(['ios'])).toEqual(['zod']);
    expect(names(['android'])).toEqual(['QuickJS', 'zod']);
  });

  test('a desktop install holds the page and the shell', () => {
    expect(names(['web', 'desktop'])).toEqual(['electron-updater', 'zod']);
  });
});

describe('the notices the app carries', () => {
  test('load once, and every entry has its text', async () => {
    const notices = await loadNotices();
    expect(loadNotices()).toBe(loadNotices());
    expect(notices.packages.length).toBeGreaterThan(100);
    for (const entry of notices.packages) {
      expect(notices.texts[entry.text]?.length).toBeGreaterThan(100);
      expect(entry.in.length).toBeGreaterThan(0);
    }
  });

  test('each platform lists what its runtime is built on', async () => {
    const notices = await loadNotices();
    const names = (surface: Parameters<typeof entriesOn>[1]) => new Set(entriesOn(notices, surface).map((entry) => entry.name));
    expect(names(['ios'])).toContain('react-native');
    expect(names(['android'])).toContain('QuickJS');
    expect(names(['web'])).toContain('react-native-web');
    expect(names(['web'])).not.toContain('react-native');
    expect(names(['web', 'desktop'])).toContain('Electron');
  });
});
