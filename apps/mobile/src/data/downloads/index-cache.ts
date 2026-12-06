/**
 * An in-memory index of fully-downloaded chapters → their ordered page URIs.
 *
 * This is the hot-path lookup for offline serving. `source.ts`'s `getChapterPages`/`getDirectPages`
 * consult it on every chapter open: a hit returns the page list directly (no bridge call), a miss
 * falls through to the live bridge. The manifest remains the source of truth; this cache is
 * hydrated from it at startup and kept in sync by download events (`events.ts`), and wherever the
 * cache can't vouch for a miss the manifest is asked instead (`downloadedChapterPages`).
 *
 * What a "local page" is depends on the mode:
 *  - **embedded** — a `file://` URI reconstructed from the on-device manifest's relative paths
 *    (instant, works with the network fully off).
 *  - **remote** — the server's identity-keyed `/downloads/.../pages/:i/file` URL, deterministic from
 *    `pageCount` alone (no per-chapter manifest fetch). The server serves its stored bytes, so a
 *    downloaded chapter reads without touching the source — the remote-mode meaning of "offline".
 *
 * Only **complete**, whole chapters are cached — a half-downloaded chapter, or one holding just a
 * few saved pages (`onlyPages`), must still hit the bridge.
 */
import { logDiagnostic } from '@/lib/diagnostics';
import { dlStorageUsage, getApiBase } from '../api';
import { getResolvedModeSync } from '../embedded/preference';
import { queryClient } from '../query-client';
import { downloadsStore as store } from './async-store';
import { uriFor } from './blob-store';
import { markProcessed } from '../page-process';
import { DIRECT_DOWNLOAD_CHAPTER_ID } from './constants';
import type { DownloadedPage } from '@comical/downloads';

/** `bridgeId:seriesId:chapterId`. */
function key(bridgeId: string, seriesId: string, chapterId: string): string {
  return `${bridgeId}:${seriesId}:${chapterId}`;
}

/** chapterKey → ordered page URIs (complete chapters only). */
const cache = new Map<string, string[]>();
/**
 * Whether the cache holds everything the manifest does. Only then is a miss an answer: while it is
 * being read, or after a read that failed part way, a miss asks the manifest for that one chapter.
 * A chapter that is on disk must never reach the bridge because this map hadn't heard of it.
 */
let complete = false;
let generation = 0;
let hydrating: Promise<void> | null = null;
/** Chapters that finished downloading while a mounted screen held their page list from the source. */
const awaitingSwap = new Map<string, Scope>();

type Scope = { bridgeId?: string; seriesId?: string; chapterId?: string };

function inScope(k: readonly unknown[], { bridgeId, seriesId }: Scope): boolean {
  return (bridgeId === undefined || k[2] === bridgeId) && (seriesId === undefined || k[3] === seriesId);
}

const coversDirect = ({ chapterId }: Scope) => chapterId === undefined || chapterId === DIRECT_DOWNLOAD_CHAPTER_ID;

/**
 * The reader's page lists (`queryKeys.chapterPages` / `directPages`) a download covers. Their
 * shapes are spelled out here because importing `queries` would be a cycle.
 */
function isPageList(k: readonly unknown[], scope: Scope): boolean {
  if (!inScope(k, scope)) return false;
  if (k[0] === 'chapterPages') return scope.chapterId === undefined || k[4] === scope.chapterId;
  return k[0] === 'directPages' && coversDirect(scope);
}

/**
 * A direct series' page grid is BUILT from this index (`getSeriesList` serves a downloaded one from
 * disk), so a cached grid holds these exact URIs. Matches `queryKeys.seriesList`'s shape
 * (`['seriesList', mock, bridgeId, seriesId, direct]`).
 */
function isDirectGrid(k: readonly unknown[], scope: Scope): boolean {
  return k[0] === 'seriesList' && k[4] === true && coversDirect(scope) && inScope(k, scope);
}

/** What was served from these files is wrong now (deleted, or the whole index reread): ask again. */
function refetchLists(scope: Scope): void {
  void queryClient.invalidateQueries({
    predicate: ({ queryKey: k }) => isPageList(k, scope) || isDirectGrid(k, scope),
  });
}

/**
 * A chapter is on disk now. A page list fetched from the source before that would keep the reader
 * on the network for as long as it stays cached, so one nobody is looking at is dropped. One on
 * screen is left alone: swapping it reloads every mounted page, for nothing while they load fine.
 * It is swapped when that stops being true (`swapToDownloadedPages`).
 */
function chapterKept(scope: Required<Scope>): void {
  void queryClient.invalidateQueries({ predicate: ({ queryKey: k }) => isDirectGrid(k, scope) });
  const lists = ({ queryKey: k }: { queryKey: readonly unknown[] }) => isPageList(k, scope);
  queryClient.removeQueries({ predicate: lists, type: 'inactive' });
  if (queryClient.getQueryCache().findAll({ predicate: lists }).length > 0) {
    awaitingSwap.set(key(scope.bridgeId, scope.seriesId, scope.chapterId), scope);
  }
}

/**
 * Move the page lists still on screen to the copies downloaded since they were fetched. Called when
 * the network goes and when a reader page fails to load: the two moments the source's copy has
 * stopped being as good as the one on disk.
 */
export function swapToDownloadedPages(): void {
  if (awaitingSwap.size === 0) return;
  const scopes = [...awaitingSwap.values()];
  awaitingSwap.clear();
  void queryClient.invalidateQueries({
    predicate: ({ queryKey: k }) => scopes.some((scope) => isPageList(k, scope)),
  });
}

/** The server's downloaded-page URL for one page (remote mode). */
function remotePageUrl(bridgeId: string, seriesId: string, chapterId: string, index: number): string {
  return `${getApiBase()}/downloads/entries/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}/pages/${index}/file`;
}

function remotePageUrls(bridgeId: string, seriesId: string, chapterId: string, pageCount: number, processed?: boolean): string[] {
  const urls = Array.from({ length: pageCount }, (_, i) => remotePageUrl(bridgeId, seriesId, chapterId, i));
  // The server stored these pages decoded but not drawn, and serves each with its layout.
  return processed ? urls.map(markProcessed) : urls;
}

/** The files of a chapter whose every page is on disk, in order; `undefined` if any is missing. */
function fileUris(pages: DownloadedPage[]): string[] | undefined {
  if (pages.length === 0 || !pages.every((p) => p.state === 'complete' && p.file)) return undefined;
  return [...pages].sort((a, b) => a.index - b.index).map((p) => uriFor(p.file));
}

/**
 * Load every complete chapter's page URIs. Call at startup AND after a mode toggle / server change
 * (both change what a "local page" is), and when a bridge's downloads moved to new ids. Embedded
 * reads the on-device manifest; remote reads the server's storage tree.
 */
export function hydrateDownloadIndex(): Promise<void> {
  const gen = (generation += 1);
  complete = false;
  cache.clear();
  awaitingSwap.clear();
  const run = hydrate(gen).then((all) => {
    if (gen !== generation) return;
    complete = all;
    hydrating = null;
    refetchLists({});
  });
  hydrating = run;
  return run;
}

/** True when every series was read. A series that can't be read is skipped, not the rest with it. */
async function hydrate(gen: number): Promise<boolean> {
  const put = (k: string, uris: string[]) => {
    if (gen === generation) cache.set(k, uris);
  };
  try {
    if (getResolvedModeSync() === 'embedded') {
      let all = true;
      for (const series of await store.listSeries()) {
        const entryKey = `${series.bridgeId}:${series.seriesId}`;
        try {
          for (const chapter of await store.listChapters(entryKey)) {
            if (chapter.state !== 'complete' || chapter.onlyPages) continue;
            const uris = fileUris(await store.listPages(entryKey, chapter.chapterId));
            if (uris) put(key(series.bridgeId, series.seriesId, chapter.chapterId), uris);
          }
        } catch (e) {
          all = false;
          logDiagnostic('download-index', (e as Error)?.message || String(e), { context: `series=${entryKey}` });
        }
      }
      return all;
    }
    const usage = await dlStorageUsage();
    for (const series of usage.bySeries) {
      for (const chapter of series.chapters) {
        if (chapter.state !== 'complete' || chapter.onlyPages || chapter.pageCount === 0) continue;
        put(
          key(series.bridgeId, series.seriesId, chapter.chapterId),
          remotePageUrls(series.bridgeId, series.seriesId, chapter.chapterId, chapter.pageCount, chapter.processed),
        );
      }
    }
    return true;
  } catch (e) {
    logDiagnostic('download-index', (e as Error)?.message || String(e));
    return false;
  }
}

/**
 * The page URIs of a chapter the device's manifest says is fully downloaded, read from the manifest
 * itself. The last word on whether a chapter can be read without the network: `source.ts` asks it
 * whenever the bridge fails, whatever the cache said. Embedded only: in remote mode the manifest is
 * the server's.
 */
export async function manifestChapterPages(bridgeId: string, seriesId: string, chapterId: string): Promise<string[] | undefined> {
  if (getResolvedModeSync() !== 'embedded') return undefined;
  try {
    const entryKey = `${bridgeId}:${seriesId}`;
    const chapter = await store.getChapter(entryKey, chapterId);
    if (!chapter || chapter.state !== 'complete' || chapter.onlyPages) return undefined;
    const uris = fileUris(await store.listPages(entryKey, chapterId));
    if (uris) cache.set(key(bridgeId, seriesId, chapterId), uris);
    return uris;
  } catch (e) {
    logDiagnostic('download-index', (e as Error)?.message || String(e), { context: `chapter=${key(bridgeId, seriesId, chapterId)}` });
    return undefined;
  }
}

/** The ordered local page URIs for a fully-downloaded chapter, or `undefined` if not downloaded. */
export async function downloadedChapterPages(bridgeId: string, seriesId: string, chapterId: string): Promise<string[] | undefined> {
  const k = key(bridgeId, seriesId, chapterId);
  const hit = cache.get(k);
  if (hit || complete) return hit;
  if (getResolvedModeSync() === 'embedded') return manifestChapterPages(bridgeId, seriesId, chapterId);
  await hydrating;
  return cache.get(k);
}

/** Refresh one chapter's entry after it completes (called by `events.ts`; mode-aware). */
export async function refreshChapterIndex(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  pageCount: number,
  processed?: boolean,
): Promise<void> {
  const k = key(bridgeId, seriesId, chapterId);
  try {
    if (getResolvedModeSync() !== 'embedded') {
      if (pageCount > 0) cache.set(k, remotePageUrls(bridgeId, seriesId, chapterId, pageCount, processed));
    } else {
      const uris = fileUris(await store.listPages(`${bridgeId}:${seriesId}`, chapterId));
      if (uris) cache.set(k, uris);
    }
  } catch (e) {
    // The manifest still has it: `downloadedChapterPages` stops trusting a miss.
    complete = false;
    logDiagnostic('download-index', (e as Error)?.message || String(e), { context: `chapter=${k}` });
  }
  if (cache.has(k)) chapterKept({ bridgeId, seriesId, chapterId });
}

/** Forget one chapter (on delete). */
export function forgetChapter(bridgeId: string, seriesId: string, chapterId: string): void {
  const k = key(bridgeId, seriesId, chapterId);
  awaitingSwap.delete(k);
  if (cache.delete(k)) refetchLists({ bridgeId, seriesId, chapterId });
}

/** Forget every chapter of a series (on series delete). */
export function forgetSeries(bridgeId: string, seriesId: string): void {
  const prefix = `${bridgeId}:${seriesId}:`;
  for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k);
  for (const k of awaitingSwap.keys()) if (k.startsWith(prefix)) awaitingSwap.delete(k);
  refetchLists({ bridgeId, seriesId });
}

/** Forget everything (on "Delete all"). */
export function clearDownloadIndex(): void {
  cache.clear();
  awaitingSwap.clear();
  refetchLists({});
}
