/**
 * The download index against the manifest it is read from. What is pinned here is the rule a reader
 * in airplane mode depends on: a chapter the manifest says is on disk is served from disk, whatever
 * this map happened to know when it was asked. Each of these was a way to reach the bridge instead:
 *
 *  - asked before the startup read finished, a miss was taken as "not downloaded";
 *  - one series that couldn't be read left the whole index empty, silently;
 *  - a page list fetched from the source before the download finished stayed cached, so the reader
 *    went on asking the source for pages that were on disk.
 */
import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import type { DownloadedChapter, DownloadedPage, DownloadedSeries, StorageUsage } from '@comical/downloads';

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60 * 1000, retry: false } } });

let mode: 'embedded' | 'remote' = 'embedded';
let series: DownloadedSeries[] = [];
let chapters: Record<string, DownloadedChapter[]> = {};
let pages: Record<string, DownloadedPage[]> = {};
/** Entry keys whose chapters can't be listed. */
let unreadable = new Set<string>();
/** Held, a listing of the series waits: the index is mid-read. */
let gate: Promise<void> | undefined;
let usage: () => Promise<StorageUsage> = async () => tree([]);
const logged: string[] = [];

mock.module('../query-client', () => ({ queryClient }));
mock.module('../embedded/preference', () => ({ getResolvedModeSync: () => mode }));
mock.module('../api', () => ({ dlStorageUsage: () => usage(), getApiBase: () => 'http://test.local' }));
mock.module('@/lib/diagnostics', () => ({
  logDiagnostic: (category: string, message: string) => {
    logged.push(`${category}: ${message}`);
  },
}));
mock.module('./blob-store', () => ({ uriFor: (file: string) => `file:///dl/${file}` }));
mock.module('./async-store', () => ({
  downloadsStore: {
    listSeries: async () => {
      await gate;
      return series;
    },
    listChapters: async (key: string) => {
      if (unreadable.has(key)) throw new Error(`corrupt ${key}`);
      return chapters[key] ?? [];
    },
    getChapter: async (key: string, chapterId: string) => {
      if (unreadable.has(key)) throw new Error(`corrupt ${key}`);
      return (chapters[key] ?? []).find((c) => c.chapterId === chapterId);
    },
    listPages: async (key: string, chapterId: string) => pages[`${key}:${chapterId}`] ?? [],
  },
}));

const {
  clearDownloadIndex,
  downloadedChapterPages,
  forgetChapter,
  forgetSeries,
  hydrateDownloadIndex,
  manifestChapterPages,
  refreshChapterIndex,
  swapToDownloadedPages,
} = await import('./index-cache');

function tree(rows: Partial<DownloadedChapter>[]): StorageUsage {
  return {
    totalBytes: 0,
    seriesCount: 1,
    chapterCount: rows.length,
    pageCount: 0,
    bySeries: [
      {
        bridgeId: 'b',
        seriesId: 's',
        title: 'T',
        chapterCount: rows.length,
        bytes: 0,
        addedAt: 1,
        chapters: rows.map((c) => ({ ...chapter('c1', 2), ...c })),
      },
    ],
  };
}

function chapter(chapterId: string, pageCount: number, over: Partial<DownloadedChapter> = {}): DownloadedChapter {
  return { bridgeId: 'b', seriesId: 's', chapterId, pageCount, completedPages: pageCount, bytes: 0, state: 'complete', addedAt: 1, ...over };
}

/** Put a series' chapters in the manifest, every page on disk unless `missing` names an index. */
function keep(seriesId: string, rows: DownloadedChapter[], missing?: number): void {
  const key = `b:${seriesId}`;
  if (!series.some((s) => s.seriesId === seriesId)) series.push({ bridgeId: 'b', seriesId, title: seriesId, addedAt: 1 } as DownloadedSeries);
  chapters[key] = rows.map((c) => ({ ...c, seriesId }));
  for (const c of rows) {
    pages[`${key}:${c.chapterId}`] = Array.from({ length: c.pageCount }, (_, index) => ({
      index,
      state: index === missing ? 'queued' : 'complete',
      file: index === missing ? undefined : `${seriesId}/${c.chapterId}/${index}.jpg`,
    })) as DownloadedPage[];
  }
}

const filesOf = (seriesId: string, chapterId: string, count: number) =>
  Array.from({ length: count }, (_, i) => `file:///dl/${seriesId}/${chapterId}/${i}.jpg`);

const pagesKey = (seriesId: string, chapterId: string) => ['chapterPages', false, 'b', seriesId, chapterId] as const;
const directKey = (seriesId: string) => ['directPages', false, 'b', seriesId] as const;
const gridKey = (seriesId: string, direct: boolean) => ['seriesList', false, 'b', seriesId, direct] as const;
const stale = (key: readonly unknown[]) => queryClient.getQueryCache().find({ queryKey: key })?.state.isInvalidated;
const cached = (key: readonly unknown[]) => queryClient.getQueryData(key) !== undefined;
/** A mounted screen holding this query: `asked` counts the times it went back for the list. */
function watch(key: readonly unknown[]) {
  const held = { asked: 0, unwatch: () => {} };
  const queryFn = async () => {
    held.asked += 1;
    return ['file:///dl/again'];
  };
  held.unwatch = new QueryObserver(queryClient, { queryKey: key, queryFn }).subscribe(() => {});
  return held;
}

beforeEach(async () => {
  mode = 'embedded';
  series = [];
  chapters = {};
  pages = {};
  unreadable = new Set();
  gate = undefined;
  usage = async () => tree([]);
  logged.length = 0;
  queryClient.clear();
  await hydrateDownloadIndex();
});

describe('a chapter on disk is found', () => {
  test('after the index is read', async () => {
    keep('s', [chapter('c1', 3)]);
    await hydrateDownloadIndex();
    expect(await downloadedChapterPages('b', 's', 'c1')).toEqual(filesOf('s', 'c1', 3));
    expect(await downloadedChapterPages('b', 's', 'never')).toBeUndefined();
  });

  test('while the index is still being read', async () => {
    keep('s', [chapter('c1', 2)]);
    let open!: () => void;
    gate = new Promise((resolve) => (open = resolve));
    const reading = hydrateDownloadIndex();

    expect(await downloadedChapterPages('b', 's', 'c1')).toEqual(filesOf('s', 'c1', 2));
    expect(await downloadedChapterPages('b', 's', 'never')).toBeUndefined();

    open();
    await reading;
  });

  test("when another series' manifest can't be read", async () => {
    keep('broken', [chapter('c1', 2)]);
    keep('s', [chapter('c1', 2)]);
    unreadable.add('b:broken');
    await hydrateDownloadIndex();

    expect(await downloadedChapterPages('b', 's', 'c1')).toEqual(filesOf('s', 'c1', 2));
    expect(logged.some((l) => l.startsWith('download-index: corrupt b:broken'))).toBe(true);
  });

  test('after a read that failed part way, by asking the manifest', async () => {
    keep('flaky', [chapter('c1', 2)]);
    unreadable.add('b:flaky');
    await hydrateDownloadIndex();
    unreadable.clear();

    expect(await downloadedChapterPages('b', 'flaky', 'c1')).toEqual(filesOf('flaky', 'c1', 2));
  });

  test('in page order, whatever order the manifest lists them in', async () => {
    keep('s', [chapter('c1', 3)]);
    pages['b:s:c1']!.reverse();
    await hydrateDownloadIndex();
    expect(await downloadedChapterPages('b', 's', 'c1')).toEqual(filesOf('s', 'c1', 3));
  });
});

describe('what does not count as downloaded', () => {
  test('a chapter still downloading, one missing a page, and a few saved pages', async () => {
    keep('s', [chapter('half', 2, { state: 'downloading' }), chapter('saved', 2, { onlyPages: [0] as never })]);
    keep('gap', [chapter('c1', 3)], 1);
    await hydrateDownloadIndex();

    for (const [s, c] of [['s', 'half'], ['s', 'saved'], ['gap', 'c1']] as const) {
      expect(await downloadedChapterPages('b', s, c)).toBeUndefined();
      expect(await manifestChapterPages('b', s, c)).toBeUndefined();
    }
  });

  test('a manifest that throws is a miss, logged', async () => {
    keep('s', [chapter('c1', 2)]);
    unreadable.add('b:s');
    expect(await manifestChapterPages('b', 's', 'c1')).toBeUndefined();
    expect(logged).toContain('download-index: corrupt b:s');
  });
});

describe('the manifest is the last word', () => {
  test('a chapter the index never heard of is read from it, and remembered', async () => {
    await hydrateDownloadIndex();
    keep('s', [chapter('late', 2)]);
    expect(await downloadedChapterPages('b', 's', 'late')).toBeUndefined();

    expect(await manifestChapterPages('b', 's', 'late')).toEqual(filesOf('s', 'late', 2));
    expect(await downloadedChapterPages('b', 's', 'late')).toEqual(filesOf('s', 'late', 2));
  });

  test("not in remote mode, where the manifest is the server's", async () => {
    keep('s', [chapter('c1', 2)]);
    mode = 'remote';
    expect(await manifestChapterPages('b', 's', 'c1')).toBeUndefined();
  });
});

describe('remote mode', () => {
  test("serves a downloaded chapter from the server's files, marked where they need drawing", async () => {
    mode = 'remote';
    usage = async () => tree([{ chapterId: 'c1', pageCount: 2 }, { chapterId: 'drawn', pageCount: 1, processed: true }, { chapterId: 'half', state: 'downloading' }]);
    await hydrateDownloadIndex();

    expect(await downloadedChapterPages('b', 's', 'c1')).toEqual([
      'http://test.local/downloads/entries/b/s/chapters/c1/pages/0/file',
      'http://test.local/downloads/entries/b/s/chapters/c1/pages/1/file',
    ]);
    expect(await downloadedChapterPages('b', 's', 'drawn')).toEqual(['http://test.local/downloads/entries/b/s/chapters/drawn/pages/0/file#comical-process']);
    expect(await downloadedChapterPages('b', 's', 'half')).toBeUndefined();
  });

  test('a chapter asked for mid-read waits for the read', async () => {
    mode = 'remote';
    let answer!: (u: StorageUsage) => void;
    usage = () => new Promise((resolve) => (answer = resolve));
    const reading = hydrateDownloadIndex();
    const asked = downloadedChapterPages('b', 's', 'c1');
    answer(tree([{ chapterId: 'c1', pageCount: 1 }]));
    await reading;

    expect(await asked).toEqual(['http://test.local/downloads/entries/b/s/chapters/c1/pages/0/file']);
  });

  test("a server that can't be reached leaves a miss, logged", async () => {
    mode = 'remote';
    usage = async () => Promise.reject(new Error('unreachable'));
    await hydrateDownloadIndex();

    expect(await downloadedChapterPages('b', 's', 'c1')).toBeUndefined();
    expect(logged).toContain('download-index: unreachable');
  });
});

describe('a chapter that finishes downloading', () => {
  test('is served from disk from then on', async () => {
    keep('s', [chapter('c1', 2)]);
    await refreshChapterIndex('b', 's', 'c1', 2);
    expect(await downloadedChapterPages('b', 's', 'c1')).toEqual(filesOf('s', 'c1', 2));
  });

  test("drops the source's page list nobody is looking at, and leaves other chapters'", async () => {
    queryClient.setQueryData(pagesKey('s', 'c1'), ['https://source/1']);
    queryClient.setQueryData(pagesKey('s', 'c2'), ['https://source/2']);
    queryClient.setQueryData(pagesKey('other', 'c1'), ['https://source/3']);
    keep('s', [chapter('c1', 2)]);
    await refreshChapterIndex('b', 's', 'c1', 2);

    expect(cached(pagesKey('s', 'c1'))).toBe(false);
    expect(cached(pagesKey('s', 'c2'))).toBe(true);
    expect(cached(pagesKey('other', 'c1'))).toBe(true);
  });

  test('leaves a page list on screen alone until the source stops being as good', async () => {
    queryClient.setQueryData(pagesKey('s', 'c1'), ['https://source/1']);
    const screen = watch(pagesKey('s', 'c1'));
    keep('s', [chapter('c1', 2)]);
    await refreshChapterIndex('b', 's', 'c1', 2);

    expect(queryClient.getQueryData<string[]>(pagesKey('s', 'c1'))).toEqual(['https://source/1']);
    expect(screen.asked).toBe(0);

    swapToDownloadedPages();
    expect(screen.asked).toBe(1);
    swapToDownloadedPages();
    expect(screen.asked).toBe(1);
    screen.unwatch();
  });

  test('a swap with nothing waiting touches nothing', async () => {
    queryClient.setQueryData(pagesKey('s', 'c1'), ['https://source/1']);
    swapToDownloadedPages();
    expect(stale(pagesKey('s', 'c1'))).toBe(false);
  });

  test("a direct series' download drops its page list and refreshes its grid", async () => {
    queryClient.setQueryData(directKey('s'), ['https://source/1']);
    queryClient.setQueryData(gridKey('s', true), { pages: [] });
    queryClient.setQueryData(gridKey('s', false), { chapters: [] });
    keep('s', [chapter('__direct__', 2)]);
    await refreshChapterIndex('b', 's', '__direct__', 2);

    expect(cached(directKey('s'))).toBe(false);
    expect(stale(gridKey('s', true))).toBe(true);
    expect(stale(gridKey('s', false))).toBe(false);
  });

  test('a completion whose pages are not all there changes nothing', async () => {
    queryClient.setQueryData(pagesKey('gap', 'c1'), ['https://source/1']);
    keep('gap', [chapter('c1', 3)], 0);
    await refreshChapterIndex('b', 'gap', 'c1', 3);

    expect(cached(pagesKey('gap', 'c1'))).toBe(true);
    expect(await downloadedChapterPages('b', 'gap', 'c1')).toBeUndefined();
  });
});

describe('a download that is deleted', () => {
  beforeEach(async () => {
    keep('s', [chapter('c1', 2), chapter('c2', 2)]);
    keep('other', [chapter('c1', 2)]);
    await hydrateDownloadIndex();
    for (const key of [pagesKey('s', 'c1'), pagesKey('s', 'c2'), pagesKey('other', 'c1')]) queryClient.setQueryData(key, ['file:///dl/x']);
  });

  test('one chapter: forgotten, and its page list asked for again', async () => {
    forgetChapter('b', 's', 'c1');
    chapters['b:s'] = chapters['b:s']!.filter((c) => c.chapterId !== 'c1');

    expect(await downloadedChapterPages('b', 's', 'c1')).toBeUndefined();
    expect(await downloadedChapterPages('b', 's', 'c2')).toEqual(filesOf('s', 'c2', 2));
    expect(stale(pagesKey('s', 'c1'))).toBe(true);
    expect(stale(pagesKey('s', 'c2'))).toBe(false);
  });

  test('a series: every chapter of it, and no other series', async () => {
    forgetSeries('b', 's');

    expect(await downloadedChapterPages('b', 's', 'c1')).toBeUndefined();
    expect(await downloadedChapterPages('b', 's', 'c2')).toBeUndefined();
    expect(await downloadedChapterPages('b', 'other', 'c1')).toEqual(filesOf('other', 'c1', 2));
    expect(stale(pagesKey('s', 'c2'))).toBe(true);
    expect(stale(pagesKey('other', 'c1'))).toBe(false);
  });

  test('everything', async () => {
    clearDownloadIndex();

    expect(await downloadedChapterPages('b', 's', 'c1')).toBeUndefined();
    expect(await downloadedChapterPages('b', 'other', 'c1')).toBeUndefined();
    expect(stale(pagesKey('other', 'c1'))).toBe(true);
  });
});

describe('reading the index again', () => {
  test('picks up downloads filed under new ids, and asks for every page list again', async () => {
    keep('s', [chapter('c1', 2)]);
    await hydrateDownloadIndex();
    queryClient.setQueryData(pagesKey('s', 'c1'), filesOf('s', 'c1', 2));

    series = [];
    chapters = {};
    pages = {};
    keep('renamed', [chapter('c1', 2)]);
    await hydrateDownloadIndex();

    expect(await downloadedChapterPages('b', 's', 'c1')).toBeUndefined();
    expect(await downloadedChapterPages('b', 'renamed', 'c1')).toEqual(filesOf('renamed', 'c1', 2));
    expect(stale(pagesKey('s', 'c1'))).toBe(true);
  });

  test('a read overtaken by a newer one writes nothing', async () => {
    keep('s', [chapter('c1', 2)]);
    let open!: () => void;
    gate = new Promise((resolve) => (open = resolve));
    const overtaken = hydrateDownloadIndex();

    gate = undefined;
    series = [];
    chapters = {};
    await hydrateDownloadIndex();
    open();
    await overtaken;

    expect(await downloadedChapterPages('b', 's', 'c1')).toBeUndefined();
  });
});
