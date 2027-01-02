import { observable } from '@legendapp/state';
import { useCallback } from 'react';
import { use$ } from '@legendapp/state/react';
import { persisted$ } from '@/lib/observable';

// Reader preferences, persisted to AsyncStorage (single key) via a Legend State
// observable (see `lib/observable.ts`), so they survive leaving and reopening the
// reader, and an app restart. Mirrors the reference's localStorage
// `readDirection` / `pageLayout`.

export type ReaderMode = 'paged' | 'webtoon';
export type ReaderDirection = 'ltr' | 'rtl';
/** How a page is fitted. `auto` shows every page whole and fills the height with a SPREAD alone —
 *  a picture wider than it is tall, which would otherwise lie as a strip — panned sideways; it is
 *  device-independent, an ordinary page is never scrolled on any screen. The other two fit an
 *  AXIS, and the other axis is whatever the picture's shape makes it: on a phone, fit-width shows
 *  an ordinary page whole and scrolls a tall strip, while fit-height fills the screen's height
 *  with an ordinary page (panned sideways) and shows a strip whole. There is no "fit page" — on
 *  any screen that is just whichever of the two is smaller. Webtoon reads auto and fit-height as
 *  one page per screen and fit-width as the continuous strip. */
export type PageFit = 'auto' | 'fit-width' | 'fit-height';
/** What a double-tap does: magnify the page, switch `pageFit` to the other axis, or nothing (a
 *  lone tap then acts at once instead of waiting out a second one). */
export type DoubleTapMode = 'magnify' | 'switch-fit' | 'off';
/** How many pages share the paged reader's screen: one, two (a spread), or two exactly when the
 *  reading frame is landscape. See `components/reader/spreads`. */
export type PageLayout = 'single' | 'double' | 'auto';
/** How the paged reader turns a page: the list sliding sideways, or the page curling over like
 *  paper (`components/reader/page-curl`). */
export type PageTurn = 'slide' | 'curl';
/** How a page of prose turns where pictures of the pages can be taken (`components/reader/
 *  use-text-curl`): curling over like paper, the same with the paper's lighting toned down, or
 *  sliding away as a flat sheet. The image reader's own is `PageTurn`. */
export type TextPageTurn = 'curl' | 'soft' | 'slide';
/** Pages warmed ahead of the one being read — any whole number from none to PREFETCH_AHEAD_MAX. */
export type PrefetchAhead = number;
export const PREFETCH_AHEAD_MIN = 0;
export const PREFETCH_AHEAD_MAX = 10;
/** What fills a two-page spread's spare width: nothing (the pages meet at the spine, the reader's
 *  background either side), the sides (the pages still meet at the spine, each side filled from
 *  its page's outer edge), or the middle (each page against the screen's edge, the gutter between
 *  them filled from their inner edges). See `components/reader/spread-gutter`. */
export type SpreadFill = 'off' | 'sides' | 'middle';
/** The typeface a chapter of prose is set in: the system's serif or its sans. A span a source
 *  marks with a family of its own keeps it. */
export type TextFace = 'serif' | 'sans';
/** How far apart the lines of a chapter of prose are set. */
export type TextSpacing = 'tight' | 'normal' | 'loose';
/** The paper a chapter of prose is read on: the app's own light or dark (`auto`), or one of its own. */
export type TextPaper = 'auto' | 'light' | 'sepia' | 'dark';
export const TEXT_SIZE_MIN = 12;
export const TEXT_SIZE_MAX = 32;
export type ReaderSettings = {
  mode: ReaderMode;
  direction: ReaderDirection;
  pageFit: PageFit;
  doubleTap: DoubleTapMode;
  pageLayout: PageLayout;
  pageTurn: PageTurn;
  /** Hold the screen awake while a page is on screen. */
  keepAwake: boolean;
  /** Keep the page count faintly on screen after the rest of the chrome has hidden. */
  pageCountWhenHidden: boolean;
  /** Keep the pages out of the screen's cutout and system bars, instead of drawing edge to edge
   *  under them — a page fitted to the height otherwise runs under the notch. */
  respectSafeArea: boolean;
  /** Decode each page at the size it is drawn at, rather than at the size it was published at.
   *  On costs detail the moment a page is magnified past its box — see `reader-page.tsx` — and off
   *  costs memory on every page whether or not you ever zoom one. On, like every other reader. */
  downsample: boolean;
  prefetchAhead: PrefetchAhead;
  spreadFill: SpreadFill;
  /** A chapter of prose's type: its size in points, its face, its line spacing, whether its lines
   *  are set flush at both sides, and the paper it is read on. The image reader reads none of them. */
  textSize: number;
  textFace: TextFace;
  textSpacing: TextSpacing;
  textJustify: boolean;
  textPaper: TextPaper;
  textPageTurn: TextPageTurn;
};

const STORAGE_KEY = 'comical:readerSettings';
const DEFAULT_SETTINGS: ReaderSettings = {
  mode: 'paged',
  direction: 'ltr',
  pageFit: 'auto',
  doubleTap: 'magnify',
  // Like other readers: a phone held upright reads one page, turned sideways (or a tablet, or a
  // desktop window) two.
  pageLayout: 'auto',
  // The page curling over, like paper; Reduce Motion, the web build and the standby strip slide.
  pageTurn: 'curl',
  keepAwake: true,
  pageCountWhenHidden: true,
  respectSafeArea: false,
  downsample: true,
  prefetchAhead: 4,
  spreadFill: 'off',
  textSize: 17,
  textFace: 'serif',
  textSpacing: 'normal',
  textJustify: true,
  textPaper: 'auto',
  textPageTurn: 'curl',
};

// Starts at DEFAULT_SETTINGS (also the pre-hydration value the web static export
// renders) and rehydrates from the same `comical:readerSettings` key the old
// hand-rolled store wrote, so existing persisted preferences carry over.
const settings$ = persisted$<ReaderSettings>(STORAGE_KEY, DEFAULT_SETTINGS);

/** `patch` merges into the stored settings; the observable persists and notifies readers. */
export function setReaderSettings(patch: Partial<ReaderSettings>): void {
  if (patch.pageFit !== undefined) fitOverride$.set(null);
  // Whole, never `assign`: that mutates the stored object in place, so `use$(settings$)` re-renders
  // with the SAME reference and the compiler-memoized merge in `useReaderSettings` stays stale —
  // the open sheet showed the old value until it was closed and reopened.
  settings$.set({ ...settings$.peek(), ...patch });
}

/** Values a blob may still hold from before: `fit-page` was the contain fit with the spread
 *  rule, which is `auto`, and `fill-height` was fit-height under another name. Mapped on read;
 *  the next write stores the current value. */
const LEGACY_PAGE_FIT: Record<string, PageFit> = { 'fit-page': 'auto', 'fill-height': 'fit-height' };

/** The fit a `switch-fit` double-tap has put in place of the setting — the other axis of the page
 *  it was tapped on — or null. In memory only: it carries across page turns, which is the point,
 *  and is cleared by the next double-tap, by leaving the reader, and by choosing a fit in the
 *  sheet, so the sheet never shows a value the pages aren't drawn to for long. */
export const fitOverride$ = observable<PageFit | null>(null);
export function useFitOverride(): PageFit | null {
  return use$(fitOverride$);
}
export function setFitOverride(fit: PageFit | null): void {
  fitOverride$.set(fit);
}
const LEGACY_DOUBLE_TAP: Record<string, DoubleTapMode> = { 'fill-height': 'switch-fit' };

/** Just the downsample flag. Read this rather than `useReaderSettings` in a PAGE: every page image
 *  on screen subscribes to it, and none of them has any business re-rendering because the preload
 *  count or the reading direction changed. Falls back to the default for a blob persisted before
 *  the field existed, the same way the merge below does. */
export function useDownsampleImages(): boolean {
  return use$(settings$.downsample) ?? DEFAULT_SETTINGS.downsample;
}

/** True when pages run right to left. Only the paged reader has a direction: webtoon is vertical
 *  whatever `direction` still holds from before it was chosen. */
export function useReadsRightToLeft(): boolean {
  return use$(() => {
    const { mode, direction } = { ...DEFAULT_SETTINGS, ...settings$.get() };
    return mode === 'paged' && direction === 'rtl';
  });
}

/** The reader's own mode (without any series' override) and its direction, which is global: nothing
 *  stores a direction per series or per bridge. Tracked when read inside `use$` or `computed`. */
export function readerDefaults(): { mode: ReaderMode; direction: ReaderDirection } {
  return {
    mode: settings$.mode.get() ?? DEFAULT_SETTINGS.mode,
    direction: settings$.direction.get() ?? DEFAULT_SETTINGS.direction,
  };
}

/** `[settings, patch]`. Reads spread over the defaults so a blob persisted before a
 *  field existed still surfaces every key. Given a series, `mode` is that series' own where it has
 *  one (see `seriesMode$`), and a patch to `mode` then stays with the series — as the reader's
 *  choice, which detection never overrides again. Everything else is global either way. */
// `use$` is not a hook by name, so once `useReaderSettings` had a real hook beside it the React
// Compiler cached this call after the first render and the subscription's own hooks vanished from
// the order. A hook-named wrapper keeps it in every render.
function useSettingsValue(): ReaderSettings {
  return use$(settings$);
}

export function useReaderSettings(
  seriesKey: string | null = null,
): [ReaderSettings, (patch: Partial<ReaderSettings>) => void] {
  const value = useSettingsValue();
  const seriesMode = useSeriesReaderMode(seriesKey);
  const merged = { ...DEFAULT_SETTINGS, ...value };
  merged.pageFit = LEGACY_PAGE_FIT[merged.pageFit] ?? merged.pageFit;
  merged.doubleTap = LEGACY_DOUBLE_TAP[merged.doubleTap] ?? merged.doubleTap;
  // A stored count outside the stepper's range (an older build's fixed choices went to 8, and a
  // blob can hold anything) is brought inside it rather than trusted.
  merged.prefetchAhead = Math.min(
    PREFETCH_AHEAD_MAX,
    Math.max(PREFETCH_AHEAD_MIN, Math.round(Number(merged.prefetchAhead) || 0)),
  );
  merged.textSize = Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, Math.round(Number(merged.textSize) || DEFAULT_SETTINGS.textSize)));
  if (seriesMode) merged.mode = seriesMode.mode;
  const set = useCallback(
    (patch: Partial<ReaderSettings>) => {
      if (seriesKey && seriesMode && patch.mode !== undefined) {
        const { mode, ...rest } = patch;
        setSeriesReaderMode(seriesKey, { mode, by: 'user' });
        if (Object.keys(rest).length) setReaderSettings(rest);
      } else setReaderSettings(patch);
    },
    [seriesKey, seriesMode],
  );
  return [merged, set];
}

/** A series' own reader mode, in place of the global one: `auto` when the reader's own detection
 *  put it there (a series whose pages are strips reads vertically — see
 *  `components/reader/webtoon-detection`), `user` once it has been chosen in the sheet for this
 *  series, which detection then leaves alone for good. Keyed `bridgeId:seriesId`; only series that
 *  differ from the global setting are stored, so the global one stays the default everywhere else. */
export type SeriesReaderMode = { mode: ReaderMode; by: 'auto' | 'user' };
const seriesMode$ = persisted$<Record<string, SeriesReaderMode>>('comical:seriesReaderMode', {});

export function useSeriesReaderMode(seriesKey: string | null): SeriesReaderMode | undefined {
  return use$(() => (seriesKey ? seriesMode$.get()?.[seriesKey] : undefined));
}
export function peekSeriesReaderMode(seriesKey: string): SeriesReaderMode | undefined {
  return seriesMode$.peek()?.[seriesKey];
}
export function setSeriesReaderMode(seriesKey: string, entry: SeriesReaderMode | null): void {
  // Replaces the whole record, so the root's identity changes for every `use$` reader — a nested
  // set can leave it as it was.
  const next: Record<string, SeriesReaderMode> = { ...seriesMode$.peek() };
  if (entry) next[seriesKey] = entry;
  else delete next[seriesKey];
  seriesMode$.set(next);
}

// Per-series "pair from the first page", for releases without a cover page — whose spreads
// otherwise land one page off for the whole series. Keyed `bridgeId:seriesId`; only the series it is
// turned on for are stored.
const spreadShift$ = persisted$<Record<string, true>>('comical:spreadShift', {});

export function useSpreadShift(seriesKey: string | null): boolean {
  return use$(() => (seriesKey ? !!spreadShift$.get()?.[seriesKey] : false));
}
export function setSpreadShift(seriesKey: string, on: boolean): void {
  // Replaces the whole record, so the root's identity changes for every `use$` reader — a nested
  // set can leave it as it was.
  const next: Record<string, true> = { ...spreadShift$.peek() };
  if (on) next[seriesKey] = true;
  else delete next[seriesKey];
  spreadShift$.set(next);
}
