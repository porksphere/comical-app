import { describe, expect, test } from 'bun:test';

import { isE2eBuildChannel, scrubBreadcrumb, scrubReport, withoutAddresses } from './sentry';

describe('isE2eBuildChannel', () => {
  test('CI E2E channels (ios-e2e, android-e2e)', () => {
    expect(isE2eBuildChannel('ios-e2e')).toBe(true);
    expect(isE2eBuildChannel('android-e2e')).toBe(true);
  });

  test('every other channel, including a developer simulator run', () => {
    expect(isE2eBuildChannel('local-dev')).toBe(false);
    expect(isE2eBuildChannel('ios-devclient')).toBe(false);
    expect(isE2eBuildChannel('ios-nightly')).toBe(false);
    expect(isE2eBuildChannel('ios-pr')).toBe(false);
    expect(isE2eBuildChannel('ios-release')).toBe(false);
  });
});

describe('scrubBreadcrumb', () => {
  test('a request keeps its method and status and loses its address', () => {
    for (const category of ['xhr', 'fetch', 'http']) {
      const crumb = scrubBreadcrumb({
        category,
        type: 'http',
        data: { method: 'GET', status_code: 500, url: 'http://192.168.1.10:3100/bridges/b/search?q=secret', 'http.query': 'q=secret' },
      });
      expect(crumb).toEqual({ category, type: 'http', message: undefined, data: { method: 'GET', status_code: 500 } });
    }
  });

  test('a touch keeps its component and loses its label', () => {
    const crumb = scrubBreadcrumb({
      category: 'touch',
      message: 'Touch event within element: A Series Title',
      data: { path: [{ name: 'SeriesCard', label: 'A Series Title', element: 'Pressable', file: 'series-card.tsx' }] },
    });
    expect(crumb.message).toBe('Touch event within element: SeriesCard');
    expect(crumb.data).toEqual({ path: [{ name: 'SeriesCard', element: 'Pressable', file: 'series-card.tsx' }] });
    expect(JSON.stringify(crumb)).not.toContain('A Series Title');
  });

  test('a rage tap keeps its count and loses its node and route', () => {
    const crumb = scrubBreadcrumb({
      category: 'ui.multiClick',
      message: 'A Series Title',
      data: { clickCount: 4, metric: true, route: '/series', node: { textContent: 'A Series Title' }, path: [{ name: 'SeriesCard', label: 'A Series Title' }] },
    });
    expect(crumb.data).toEqual({ clickCount: 4, path: [{ name: 'SeriesCard', element: undefined, file: undefined }] });
    expect(JSON.stringify(crumb)).not.toContain('A Series Title');
  });

  test('a touch with no path still says nothing of what was touched', () => {
    expect(scrubBreadcrumb({ category: 'touch', message: 'Touch event within element: A Title' })).toEqual({
      category: 'touch',
      message: 'Touch event within element: unknown',
      data: { path: [] },
    });
  });

  test('a log line loses its addresses and its logged values', () => {
    const crumb = scrubBreadcrumb({
      category: 'console',
      level: 'warning',
      message: 'failed to load https://cdn.example/series/abc/001.jpg (403)',
      data: { logger: 'console', arguments: ['failed to load', 'https://cdn.example/series/abc/001.jpg'] },
    });
    expect(crumb.message).toBe('failed to load [url] (403)');
    expect(crumb.data).toEqual({ logger: 'console' });
    expect(crumb.level).toBe('warning');
  });

  test("a deep link's address goes, from the message and the data", () => {
    const crumb = scrubBreadcrumb({ category: 'deeplink', message: 'comical://series?id=abc', data: { url: 'comical://series?id=abc' } });
    expect(crumb).toEqual({ category: 'deeplink', message: '[url]', data: { url: '[url]' } });
  });

  test('a breadcrumb with nothing to hide passes as it came', () => {
    expect(scrubBreadcrumb({ category: 'navigation', message: 'Expo Router push to /series/[id]', data: { method: 'push' } })).toEqual({
      category: 'navigation',
      message: 'Expo Router push to /series/[id]',
      data: { method: 'push' },
    });
    expect(scrubBreadcrumb({})).toEqual({});
  });
});

describe('scrubReport', () => {
  test("an error's message and its exceptions' lose their addresses", () => {
    const report = scrubReport({
      message: 'GET https://example.com/a?q=1 failed',
      exception: { values: [{ value: '502 from http://10.0.0.5:3100/bridges/b/series/s' }, {}] },
      tags: { buildChannel: 'ios-release' },
    });
    expect(report).toEqual({
      message: 'GET [url] failed',
      exception: { values: [{ value: '502 from [url]' }, {}] },
      tags: { buildChannel: 'ios-release' },
    });
  });

  test('a report with neither passes', () => {
    expect(scrubReport({})).toEqual({});
  });
});

describe('withoutAddresses', () => {
  test('any scheme, up to the end of the address', () => {
    expect(withoutAddresses('at (http://a.example/x/y?z=1) and "file:///var/app/x.jpg".')).toBe('at ([url]) and "[url]".');
    expect(withoutAddresses('no address: 12:30, a/b, key: value')).toBe('no address: 12:30, a/b, key: value');
  });
});
