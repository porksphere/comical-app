/**
 * Pure helpers deriving a series' rolled-up download state/progress from its chapters, plus the
 * queue-then-recency ordering the Downloads screen uses. Shared by the screen and the series Download
 * button so both agree on "is this in progress, and how far."
 *
 * These read the manifest directly. The engine patches the manifest query caches page-by-page (see
 * engine.ts `patchProgressCaches`), so a chapter's `state` / `completedPages` / `bytes` advance as it
 * downloads and these derivations re-render through the reliable TanStack Query subscription — no
 * separate live-progress overlay needed.
 */
import type { DownloadedChapter, DownloadState, StorageUsage, StorageUsageSeries } from '@comical/downloads';

/** The `queryKeys.downloadsUsage()` fallback every reader of that query key must agree on — Settings'
 *  badge count, the Downloads screen, and the Storage screen all share this one cache entry (Settings
 *  reads it opportunistically, off whichever screen fetched it first), so a request failure must
 *  resolve to this same shape everywhere. A `null`/`undefined` fallback in any one of them would
 *  poison the shared cache for the others, which only guard against the query never having run yet —
 *  not against a cached "no data" written by a different consumer. */
export const EMPTY_STORAGE_USAGE: StorageUsage = {
  totalBytes: 0,
  seriesCount: 0,
  chapterCount: 0,
  pageCount: 0,
  bySeries: [],
};

/** The chapters that are downloads of a whole chapter — without the partial ones holding only a
 *  few saved pages (`onlyPages`), which say nothing about whether the chapter reads offline. */
export function wholeChapters(chapters: DownloadedChapter[]): DownloadedChapter[] {
  return chapters.some((c) => c.onlyPages) ? chapters.filter((c) => !c.onlyPages) : chapters;
}

/** The ids of the chapters that read without the network: whole, and every page on disk. */
export function keptChapterIds(chapters: DownloadedChapter[]): Set<string> {
  return new Set(chapters.filter((c) => c.state === 'complete' && !c.onlyPages).map((c) => c.chapterId));
}

/** The state to DISPLAY for a chapter — straight from the (per-page-patched) manifest. */
export function displayChapterState(c: DownloadedChapter): DownloadState {
  return c.state;
}

/**
 * A series' single rolled-up state, from its chapters' states. `paused` only when EVERY not-yet-
 * complete chapter is paused (so the row offers Resume); otherwise the most action-worthy active
 * state wins.
 */
export function deriveSeriesState(chapters: DownloadedChapter[]): DownloadState {
  const states = chapters.map((c) => c.state);
  const nonComplete = states.filter((s) => s !== 'complete');
  if (nonComplete.length === 0) return 'complete';
  if (nonComplete.every((s) => s === 'paused')) return 'paused';
  if (nonComplete.some((s) => s === 'downloading')) return 'downloading';
  if (nonComplete.some((s) => s === 'failed')) return 'failed';
  // All remaining are 'queued'. If the series has ALREADY started (any chapter complete), it's
  // mid-download between chapters — report 'downloading' so the series indicator doesn't flash to
  // 'queued' in the gap before the next chapter is picked up. A series with nothing complete yet is
  // genuinely queued.
  return states.some((s) => s === 'complete') ? 'downloading' : 'queued';
}

/**
 * One chapter's progress [0,1]. A lazily-enqueued chapter has NO page list yet (`pageCount` 0 until
 * the engine resolves it at pickup) — it counts as 0, never as absent.
 */
export function chapterFraction(c: DownloadedChapter): number {
  if (c.state === 'complete') return 1;
  return c.pageCount > 0 ? c.completedPages / c.pageCount : 0;
}

/**
 * Series progress [0,1], CHAPTER-weighted (each chapter contributes an equal share). Page-weighted
 * summing broke under lazy enqueues: unresolved chapters contribute 0 pages to the denominator, so
 * a 300-chapter queue's progress tracked whichever single chapter had resolved — jumping around as
 * counts landed. Equal shares also match how people read a series bar ("15 of 50 chapters done").
 */
export function seriesFraction(chapters: DownloadedChapter[]): number {
  if (chapters.length === 0) return 0;
  let sum = 0;
  for (const c of chapters) sum += chapterFraction(c);
  return sum / chapters.length;
}

export function isInProgress(state: DownloadState): boolean {
  return state !== 'complete';
}

/**
 * Chapter sort value: [group, tiebreak] compared ascending. Finished chapters come FIRST (group 0),
 * in sequential **chapter-number** order — so a downloaded series reads top-to-bottom like its chapter
 * list (not scrambled by download-completion time or by name text). The still-downloading/queued/
 * failed chapters follow (group 1), in queue order (earliest enqueued first). Chapters without a
 * decimal number fall to the end of their group.
 */
export function chapterSortValue(c: DownloadedChapter): [number, number] {
  if (c.state === 'complete') return [0, c.number ?? Number.MAX_SAFE_INTEGER];
  return [1, c.addedAt];
}

export function seriesSortValue(chapters: DownloadedChapter[]): [number, number] {
  const pending = chapters.filter((c) => c.state !== 'complete');
  if (pending.length > 0) return [0, Math.min(...pending.map((c) => c.addedAt))];
  const last = Math.max(0, ...chapters.map((c) => c.completedAt ?? c.addedAt));
  return [1, -last];
}

/** Ascending comparator over a `[group, tiebreak]` sort value. */
export function bySortValue(a: [number, number], b: [number, number]): number {
  return a[0] - b[0] || a[1] - b[1];
}

/**
 * Cumulative progress across EVERY downloaded series — the numerator/denominator for the big radial
 * on the Downloads page and the small one on the Settings row. `inProgress` is true while anything
 * isn't complete (the radials show only then).
 */
export function overallProgress(bySeries: StorageUsageSeries[]): { fraction: number; inProgress: boolean } {
  // Chapter-weighted for the same reason as `seriesFraction`: unresolved (lazily-enqueued) chapters
  // have no page count yet and must still weigh in as pending work.
  let sum = 0;
  let count = 0;
  let inProgress = false;
  for (const s of bySeries) {
    for (const c of s.chapters) {
      sum += chapterFraction(c);
      count += 1;
      if (c.state !== 'complete') inProgress = true;
    }
  }
  return { fraction: count > 0 ? sum / count : 0, inProgress };
}
