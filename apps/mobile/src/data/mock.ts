/**
 * Mock data for the Browse and Series screens — a dev-only / GH-Pages-demo-only
 * stand-in for the real bridge API (see `source.ts` for where this is switched
 * in). Types live in `types.ts` and are shared with the real API adapter in
 * `api.ts`, so wiring real bridge data means replacing the generators below,
 * not the components that read them.
 */

import type {
  Bridge,
  BridgeList,
  Chapter,
  ChapterProgress,
  GridPage,
  HomeGridSection,
  MetaCell,
  PageThumbSource,
  RailSection,
  ReadState,
  SeriesDetail,
  SeriesEntry,
  SeriesListResult,
  TagGroup,
  TrackerLink,
  TrackerSearchResult,
  TrackerService,
} from './types';
import type { ChapterText } from '@comical/contract';

import { firstChapterInReadingOrder } from '@/lib/chapter-order';
import type {
  ApiBridgeInfo,
  ApiFilter,
  ApiSortOption,
  BridgePrefs,
  BridgeSummary,
  BridgeSettingsInfo,
  ContentRating,
  FavoritesImportItem,
  FavoritesImportPreview,
  FavoritesImportResult,
  TrackerImportCandidate,
  TrackerImportItem,
  TrackerImportPreview,
  TrackerImportResolveEntry,
  TrackerImportResolveResult,
  TrackerImportResult,
  TrackerStatus,
  TrackerSummary,
  TrackerSettingsInfo,
  TrackerLinkSyncResult,
  SavedRegistry,
  AvailableBridge,
  AvailableTracker,
  SettingValue,
} from './api';
import { MOCK_FIXTURE_COVER, MOCK_FIXTURE_PAGES, MOCK_THUMBS, mockBridgeIcon } from './mock-assets';
import {
  EPISODE_WORKS,
  NAMED_WORKS,
  PROSE_WORKS,
  VARIED_WORKS,
  WORKS,
  chapterPages,
  markedId,
  markedWork,
  work,
  workTitled,
  type Work,
  type WorkChapter,
} from './mock-works';

export type {
  BadgePosition,
  BadgeTone,
  CardBadge,
  Chapter,
  GridPage,
  MetaCell,
  RailKind,
  RailSection,
  SeriesDetail,
  SeriesEntry,
  TagGroup,
  TrackerLink,
  TrackerSearchResult,
  TrackerService,
} from './types';

/**
 * An intentionally very long title — used to exercise the card's clamp +
 * full-title peek (the title truncates with "…" and reveals on hover/hold).
 * Length is in the spirit of real bridge titles (e.g. light-novel adaptations).
 */
/** Deliberately absurd length, to exercise truncation and wrapping. Invented: it is the fixture
 *  series' title (see `fixtureCard`), the one series in the catalog that isn't a real work. */
export const LONG_TITLE =
  'I Was Reincarnated as the Villain\'s Cartographer and Now Everyone Wants My Maps: A Chronicle of the Seventh Continent';

/** Every title in the catalog: the works' (`mock-works.ts`) and the fixture's. A tracker's search
 *  and its import list draw from these, as a real tracker lists the series the sources carry. */
export const TITLES = [...WORKS.map((w) => w.title), LONG_TITLE];

const AGES = [
  '2h ago', '5h ago', '9h ago', '14h ago', '1d ago', '2d ago',
  '3d ago', '5d ago', '1w ago', '2w ago', '3w ago', '1mo ago',
];

/** Only ONE mock bridge captions its cards. Sources genuinely differ on whether they expose a
 *  latest-chapter line, and a catalog where every card carries one never exercises the card
 *  without it — nor shows what a mixed shelf looks like, which is what a real multi-source browse
 *  actually is. See `SUBTITLE_BRIDGE`. */
function subFor(seed: string, w?: Work): string {
  const h = hash(seed);
  // A work's latest chapter is its own; the fixture's is spread over a wide range. The age reads a
  // different slice of the word so the two don't correlate, and a shelf's cards differ.
  const latest = w ? w.chapters[w.chapters.length - 1]!.number : 3 + (h % 320);
  return `Ch. ${latest} · ${AGES[(h >>> 7) % AGES.length]}`;
}

/** Matches `slugify('Komga')` in `MOCK_BRIDGE_NAMES`. */
const SUBTITLE_BRIDGE = 'komga';

/** Slug of the one mock bridge whose covers AREN'T a uniform 2:3, so ONE mock bridge stands in for
 *  a real one whose thumbnails aren't all cropped to the same shape. That exercises
 *  `SeriesCard`/`PageThumb`'s aspect-ratio-lands shrink animation, which a uniform catalog never
 *  triggers. Its shelf is every episode, a third of them the ones cut to other shapes
 *  (`VARIED_WORKS`; `scripts/build-mock-art.py` cuts them). Matches `slugify('OPDS')` in
 *  `MOCK_BRIDGE_NAMES`. */
const VARIED_ASPECT_BRIDGE = 'opds';
/** Matches `slugify('LANraragi')`: the direct bridge, a gallery whose CG sets are marked per series. */
const GALLERY_BRIDGE = 'lanraragi';
/** The bridge that shelves the novels (`PROSE_WORKS`) and declares it serves text. */
const NOVELS_BRIDGE = 'kavita';

/** How many palette families `scripts/build-mock-art.py` orders the episode covers into. It
 *  assigns them by POSITION, so episode `k` of `EPISODE_WORKS` is of family `k % COVER_FAMILIES`
 *  and this side can tell what a cover looks like from its index alone. */
const COVER_FAMILIES = 6;

const dealInto = (works: Work[], n: number): Work[][] => {
  const groups: Work[][] = [];
  works.forEach((w, k) => (groups[k % n] ??= []).push(w));
  return groups;
};

const EPISODE_FAMILIES = dealInto(EPISODE_WORKS, COVER_FAMILIES);
/** What a source carries, in the groups a shelf is dealt across (`walkShelf`): the episodes by
 *  palette, and the named works as a group of their own, so a shelf has one in every seven. */
const SHELF: Work[][] = [...EPISODE_FAMILIES, NAMED_WORKS];
const SHELVES: Record<string, Work[][]> = {
  [VARIED_ASPECT_BRIDGE]: [...EPISODE_FAMILIES, ...dealInto(VARIED_WORKS, 3)],
  // A series there is a run of pages, not chapters, which an episode is and the named works aren't.
  [GALLERY_BRIDGE]: EPISODE_FAMILIES,
};
const shelfOf = (bridgeId?: string): Work[][] => (bridgeId !== undefined && SHELVES[bridgeId]) || SHELF;

/** A shelf walked group-first: one work from each group in turn. Drawing distinct works turned out
 *  not to be the same thing as drawing distinct PICTURES -- three of the first four cards on Browse
 *  once came back in the same colours. Cycling the groups makes neighbours differ by construction,
 *  and no work repeats until its group is through. Both the group order and each group's own works
 *  are shuffled per rail, so two shelves starting on the same group still diverge. */
function walkShelf(shelf: Work[][], salt: string, i: number): Work {
  const groups = shelf.map((g) => [...g]);
  let h = hash(salt);
  const next = () => (h = (Math.imul(h, 1664525) + 1013904223) >>> 0);
  const shuffle = <T,>(a: T[]): T[] => {
    for (let k = a.length - 1; k > 0; k--) {
      const j = next() % (k + 1);
      [a[k], a[j]] = [a[j]!, a[k]!];
    }
    return a;
  };
  shuffle(groups);
  for (const g of groups) shuffle(g);
  const group = groups[i % groups.length]!;
  return group[Math.floor(i / groups.length) % group.length]!;
}

/** Deterministic pseudo-random so a given id always yields the same entry. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Avalanche, and it is load-bearing. Raw FNV-1a correlates hard across the seeds this module
  // actually generates — `${bridge}-hero-${i}` and friends, differing in a prefix or a trailing
  // index — so a plain `% n` at a call site returned a near-arithmetic sequence: the three
  // bridges on Browse drew titles [11,13,11,13] each, the same four series three times over.
  // Mixing here rather than folding at each use, so every call site can just take a modulo.
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return Math.abs(h);
}

// Whether mock mode is active — mirrored from `data/source`'s mock toggle via `setMockActive` (called
// wherever that toggle changes). Every bit of simulated latency in this module gates on it, so a
// caller in a REAL screen can never inject fake delay even if it forgets to check mock mode itself.
// Default false = real; production (real mode) leaves it false forever.
let mockActive = false;

// CI-speed override: zeroes every simulated mock latency below (see `delay` and `coverDelayMs`).
// A sibling flag to `source.ts`'s IS_DEMO_MODE, not piggybacked onto the mockActive toggle above,
// since local dev demo mode should keep its realistic feel — only e2e.yml sets this.
const IS_DEMO_FAST = process.env.EXPO_PUBLIC_COMICAL_DEMO_FAST === '1';

// The capture workflow's flag (`IS_CAPTURE_MODE` in `data/source`, which imports this module, so it
// is read from the environment here too).
const IS_CAPTURE = process.env.EXPO_PUBLIC_COMICAL_CAPTURE_MODE === '1';

/** Set by `data/source` whenever the mock toggle / demo flag changes. */
export function setMockActive(active: boolean): void {
  mockActive = active;
}

/** Non-React read for background work (auto-check, chapter-check task) that must skip real API
 *  calls while the demo/mock source is active. */
export function isMockActive(): boolean {
  return mockActive;
}

/**
 * Simulated network latency for a cover, in ms. Deterministic per id so a card
 * always behaves the same. Most covers are instant; ~40% load "slowly" (so the
 * skeleton is visible) — a stand-in for real bridge image latency.
 *
 * **Mock-mode only.** In real mode this always returns 0: real images carry real network latency, so
 * simulating more just slows them (and, worse, a changing delay key could strand a tile on its
 * skeleton). This is the single choke point — no caller needs to gate on mock mode itself.
 */
export function coverDelayMs(id: string): number {
  if (!mockActive || IS_DEMO_FAST) return 0;
  const h = hash(`cover:${id}`);
  if (h % 5 < 2) return 500 + (h % 2000); // ~0.5s–2.5s on ~40% of covers
  return 0;
}

/** A page of the fixture series, which has no real comic's to read. */
export const readerPage = (seed: string | number) => MOCK_FIXTURE_PAGES[hash(String(seed)) % MOCK_FIXTURE_PAGES.length]!;

/**
 * Flat page list for a DIRECT series. Uses the same `${seed}-p${i}` seeds as
 * `mockSeries`' `pageThumbs`, so a page-thumbnail tap opens a matching image and
 * each page carries the same deterministic `coverDelayMs` latency as its thumb.
 */
export function readerPagesForDirect(seed: string, count = 60): string[] {
  return Array.from({ length: count }, (_, i) => readerPage(`${seed}-p${i}`));
}

/**
 * Per-chapter page list for a CHAPTERED series. Chapters carry no images in the
 * mock, so synthesize a deterministic page count + URLs from the chapter id.
 */
export function readerPagesForChapter(chapterId: string): string[] {
  const count = 8 + (hash(chapterId) % 25); // ~8–32 pages
  return Array.from({ length: count }, (_, i) => readerPage(`${chapterId}-p${i}`));
}

/** Simulated latency (ms) for opening a series detail (the fast info payload). */
export const SERIES_OPEN_DELAY_MS = 900;
/** Simulated latency (ms) for the deferred chapter list / page-thumbnail grid —
 *  the ~200ms part real bridges stream in after the detail (see `getSeriesList`),
 *  modelled here so the mock exercises the same skeleton-then-list flow. */
export const SERIES_LIST_DELAY_MS = 900;
/** Simulated latency (ms) for loading the next infinite-scroll grid page. */
export const PAGE_LOAD_DELAY_MS = 900;
/** Simulated latency (ms) for a tracker link / unlink / sync action. */
export const TRACKER_ACTION_DELAY_MS = 500;
/** Page count for a mock direct (chapterless) series' preview grid. */
const MOCK_DIRECT_PAGE_COUNT = 60;

/** Available tracker services a series can be linked to. Mirrors the
 *  reference's `/trackers` registry (each bridge-agnostic, configured once in
 *  Settings and reused across every series). */
export const TRACKER_SERVICES: TrackerService[] = [
  { id: 'anilist', name: 'AniList' },
  { id: 'mal', name: 'MyAnimeList' },
  { id: 'kitsu', name: 'Kitsu' },
];

type CardOpts = { badges?: boolean; unread?: boolean; sub?: boolean; bridgeId?: string };

/** The library's series (`seedLibrary`), which History and Activity are built from: fixed, so the
 *  shelf Home opens on and the rows the flows look for are the same books every run. */
const LIBRARY_WORKS: Record<string, string> = {
  'lib-0': 'pepper-and-carrot-7',
  'lib-1': 'black-jack',
  'lib-2': 'pepper-and-carrot',
  'lib-3': 'pepper-and-carrot-34',
  'lib-4': 'pepper-and-carrot-11',
  'lib-5': 'pepper-and-carrot-6',
  'lib-6': 'pepper-and-carrot-37',
  'lib-7': 'pepper-and-carrot-24',
};
/** A series held under a second id on another bridge: the cross-bridge duplicate (`seedLibrary`). */
const SAME_SERIES: Record<string, string> = { 'ns-771': 'fav-2' };

/** Seeds that ask for the fixture series instead of a work: `long` its title and its many tags,
 *  `bare` a bridge that sends nothing optional, `direct` a series of pages with no chapters. */
const FIXTURE_SEED = /long|bare|direct/;

const UNMARKED: Work[] = [...EPISODE_WORKS, ...NAMED_WORKS];

/** The work a series is, from its id alone, since the id is all the detail, the chapter list and
 *  the pages are asked by. A shelf's card says which (`markedId`); the library's are fixed; any
 *  other id is dealt one by its hash, so it is the same work every time it is asked. `undefined`
 *  is the fixture series. */
function workOf(seriesId: string): Work | undefined {
  const marked = markedWork(seriesId);
  if (marked) return marked;
  if (FIXTURE_SEED.test(seriesId)) return undefined;
  const same = SAME_SERIES[seriesId];
  if (same !== undefined) return workOf(same);
  const fixed = LIBRARY_WORKS[seriesId];
  return fixed !== undefined ? work(fixed) : UNMARKED[hash(seriesId) % UNMARKED.length];
}

const coverOf = (seriesId: string): string => workOf(seriesId)?.cover ?? MOCK_FIXTURE_COVER;
/** A cover for a title alone, as a tracker's own listing has one. */
const titleCover = (title: string): string => workTitled(title)?.cover ?? MOCK_FIXTURE_COVER;

function card(w: Work | undefined, id: string, i: number, opts: CardOpts = {}): SeriesEntry {
  const h = hash(id);
  const e: SeriesEntry = { id, title: w?.title ?? LONG_TITLE, cover: w?.cover ?? MOCK_FIXTURE_COVER };
  if (w?.coverForm) e.coverForm = w.coverForm;
  if (w?.readingDirection) e.readingDirection = w.readingDirection;
  // No bridge means a single-source context (the plain home page), where the caption is all there
  // is to distinguish cards; with a bridge, only the designated one captions.
  if (opts.sub && (opts.bridgeId === undefined || opts.bridgeId === SUBTITLE_BRIDGE)) {
    e.sub = subFor(id, w);
  }
  if (opts.badges && i % 3 === 0)
    e.badges = [{ text: 'NEW', position: 'top-left', tone: 'info' }];
  if (opts.badges && i % 4 === 1)
    e.badges = [{ text: 'HOT', position: 'top-left', tone: 'warn' }];
  if (opts.unread && i % 3 === 1) e.unread = Math.min(1 + (h % 9), w?.chapters.length ?? 9);
  if (opts.bridgeId === GALLERY_BRIDGE && i % 3 === 0 && !e.coverForm) e.coverForm = 'sheets';
  return e;
}

/** The card of a series known only by its id (a favorite, an import). */
const entry = (seed: string, i: number, opts: CardOpts = {}): SeriesEntry => card(workOf(seed), seed, i, opts);

function items(prefix: string, n: number, opts?: CardOpts): SeriesEntry[] {
  const shelf = shelfOf(opts?.bridgeId);
  return Array.from({ length: n }, (_, i) => {
    const w = walkShelf(shelf, prefix, i);
    return card(w, markedId(`${prefix}-${i}`, w), i, opts);
  });
}


/**
 * A page's stack of rails (hero / ranked / regular). Every top-level page
 * (home, popular, favorites, …) is its own full page, so the seed is salted
 * with the page name to give each one distinct cards while sharing the layout.
 * `bridgeId` picks the shelf the cards are dealt from (see `shelfOf`).
 */
export function mockHomeSections(page = 'home', bridgeId?: string): RailSection[] {
  // Salted with the bridge as well as the page. Without it every bridge generated the identical
  // seeds, so a browse screen stacking three bridges' shelves showed the same four series three
  // times over and made the mock catalog look far thinner than it is.
  const p = `${bridgeId ? `${bridgeId}-` : ''}${page === 'home' ? '' : `${page}-`}`;
  const featured = items(`${p}hero`, 6, { sub: true, bridgeId });
  // On home, force the lead featured card to carry the very long title (and a
  // stable id whose detail page also gets the "ton of tags" treatment) so the
  // clamp/peek and tag-wrapping can be checked from a known card.
  if (page === 'home') {
    featured[0] = card(undefined, 'featured-long', 0, { sub: true, bridgeId });
  }
  const novels: RailSection[] =
    bridgeId === NOVELS_BRIDGE
      ? [{ id: `${p}novels`, title: 'Novels', kind: 'regular', items: PROSE_WORKS.map((w, i) => card(w, markedId(`${p}novel-${i}`, w), i, { bridgeId })) }]
      : [];
  return [
    { id: `${p}featured`, title: 'Featured', kind: 'hero', items: featured },
    ...novels,
    { id: `${p}trending`, title: 'Trending now', kind: 'ranked', items: items(`${p}rank`, 10, { sub: true, bridgeId }) },
    { id: `${p}updates`, title: 'Latest updates', kind: 'regular', items: items(`${p}upd`, 14, { badges: true, unread: true, sub: true, bridgeId }) },
    { id: `${p}popular`, title: 'Popular this season', kind: 'regular', items: items(`${p}pop`, 14, { badges: true, bridgeId }) },
    { id: `${p}newish`, title: 'Newly added', kind: 'regular', items: items(`${p}new`, 14, { badges: true, bridgeId }) },
  ];

}

/** Flat grid of results (search / "See all" / non-home page). */
export function mockGrid(prefix = 'grid', n = 30, bridgeId?: string): SeriesEntry[] {
  // Salted with the bridge HERE rather than at each call site. Every caller already passes a
  // bridge and none of them put it in the prefix, so each bridge's featured rail was seeded
  // `featured-p1` — the cross-bridge Home stacked several bridges' shelves and every one of them
  // listed the same series in the same order. `mockHomeSections` salts its own prefix before
  // calling `items` directly, so it doesn't come through here and isn't double-salted.
  const salted = `${bridgeId ? `${bridgeId}-` : ''}${prefix}`;
  const opts: CardOpts = { badges: true, unread: true, sub: true, bridgeId };
  const cards = items(salted, n, opts);
  const lead = prefix === 'featured-p1' && bridgeId !== undefined ? FEATURED_LEADS[bridgeId] : undefined;
  if (lead !== undefined) {
    const w = work(lead);
    const at = cards.findIndex((c) => markedWork(c.id) === w);
    if (at >= 0) [cards[0], cards[at]] = [cards[at]!, cards[0]!];
    else cards[0] = card(w, markedId(`${salted}-0`, w), 0, opts);
  }
  return cards;
}

/** The series a source's Featured shelf opens with: its longest-running. The first Featured shelf
 *  is the first thing on Home, and its first card is the series every flow opens, which has to
 *  have chapters enough to sort, filter and collapse. */
const FEATURED_LEADS: Record<string, string> = { komga: 'pepper-and-carrot', suwayomi: 'black-jack' };

const GENRES = ['Fantasy', 'Action', 'Adventure', 'Drama'];
const TAG_GROUPS: TagGroup[] = [
  { label: 'Themes', tags: ['Magic', 'Coming of Age', 'Nobility'] },
  { label: 'Demographic', tags: ['Shounen'] },
];
/** A deliberately large tag list, attached to one series, to test chip wrapping. */
const MANY_TAGS = [
  'Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Harem', 'Isekai',
  'Magic', 'Martial Arts', 'Romance', 'School Life', 'Sci-Fi', 'Slice of Life',
  'Supernatural', 'Tragedy', 'Mystery', 'Horror', 'Psychological', 'Mecha',
  'Historical', 'Sports', 'Music', 'Seinen', 'Shounen', 'Demons',
  'Reincarnation', 'Time Travel', 'Game', 'Virtual Reality', 'Survival',
  'Revenge', 'Anti-Hero', 'Cultivation', 'Demon Lord', 'Dungeon', 'Monsters',
];
// The FIXTURE series' credits, and they need to stay invented: an earlier version carried the real
// credits and synopsis of a published series it had no licence to show, which is someone else's
// work being used to advertise this one. The real works carry their own (`mock-works.ts`), under
// licences that allow it and ask to be named. The SHAPES are what the layout is testing — two
// comma-separated authors so the cell wraps, a single artist so it doesn't — so keep those and
// change the words if this ever needs to look different.
const META: MetaCell[] = [
  { label: 'STATUS', value: 'Ongoing' },
  { label: 'TYPE', value: 'Manhwa' },
  { label: 'AUTHOR', value: 'Halden Reyes, coldpress', credits: [{ name: 'Halden Reyes' }, { name: 'coldpress' }] },
  { label: 'ARTIST', value: 'Junia Marlow' },
];
// Enough extra cells that the meta grid wraps onto a second, part-filled row.
const ALT_TITLES = ["The Keeper's Ledger", 'Le Registre du gardien', '灯台守の帳簿'];
const RATING = { score: 0.82, votes: 1284 };
const INFO_CELLS = [
  { label: 'Year', value: '2021' },
  { label: 'Views', value: '48.2K' },
];
// Long enough to exercise the clamp-and-expand control on the series page.
const DESCRIPTION =
  'Tamsin has walked the coast road for nine winters, trading errands for meals and sleeping ' +
  'wherever the tide allows. She keeps a ledger of every town that turned her away, and a ' +
  'second one, unwritten, of the few that did not. When a lighthouse keeper offers her a season ' +
  'of steady work she takes it gladly, and only later learns the light has not been lit in ' +
  'years and that something past the rocks has been waiting for it. Staying means answering for ' +
  'the ledger she has kept; leaving means the whole coast goes dark behind her.';

const DAY = 86_400_000;

function mockChapters(seed: string, count: number): Chapter[] {
  const h = hash(seed);
  const now = Date.now();
  const chapters: Chapter[] = [];
  // Newest first; the first ~40% are unread. Each chapter carries a numeric `number`
  // (the source of truth for ordering) so the grouping logic is exercised without a
  // live bridge. Every 3rd chapter also gets a second scanlation-group version of the
  // same number — the case multi-scanlator grouping must collapse — deliberately
  // inserted OUT of reading order so index-based ordering would get it wrong.
  const readCut = Math.floor(count * 0.4);
  for (let i = 0; i < count; i++) {
    const num = count - i;
    const read = i >= readCut;
    chapters.push({
      id: `${seed}-ch-${num}`,
      name: `Chapter ${num}`,
      number: num,
      languageCode: 'en',
      group: 'Scanline',
      date: now - i * DAY * (1 + (h % 3)),
      pageCount: 12 + (num % 8),
      read,
    });
    if (num % 3 === 0) {
      chapters.push({
        id: `${seed}-ch-${num}-alt`,
        name: `Chapter ${num}`,
        number: num,
        languageCode: 'en',
        group: 'MangaDweebs',
        // A day fresher than the primary version, so it becomes the group's default.
        date: now - i * DAY * (1 + (h % 3)) + DAY,
        pageCount: 11 + (num % 8),
        read,
      });
    }
  }
  // A decimal bonus chapter (10.5) to prove numeric ordering slots it between 10 and 11,
  // and a numberless "extra" that must sort last and stay its own row.
  if (count >= 11) {
    chapters.push({
      id: `${seed}-ch-10-5`,
      name: 'Chapter 10.5 — Omake',
      number: 10.5,
      languageCode: 'en',
      group: 'Scanline',
      date: now - 5 * DAY,
      pageCount: 6,
      read: false,
    });
    chapters.push({
      id: `${seed}-ch-extra`,
      name: 'Extra — Character Guide',
      languageCode: 'en',
      group: 'Scanline',
      date: now - 2 * DAY,
      pageCount: 4,
      read: false,
    });
  }
  return chapters;
}

/** Deterministic 0–2 tracker links for a series, seeded off its id so a given
 *  series always opens with the same linked trackers / progress / sync time. */
function mockTrackerLinks(seed: string, chapterCount: number): TrackerLink[] {
  const h = hash(`trackers:${seed}`);
  const count = h % 3;
  return TRACKER_SERVICES.slice(0, count).map((s, i) => ({
    trackerId: s.id,
    externalId: String(10000 + ((h + i * 97) % 90000)),
    externalTitle: workOf(seed)?.title ?? LONG_TITLE,
    chaptersRead: chapterCount > 0 ? (h + i * 13) % chapterCount : 0,
    lastSyncAt: Date.now() - ((h + i * 53) % 14) * DAY,
  }));
}

/** Mock catalog search for the "+ Link tracker" form: substring-matches the
 *  shared title pool, standing in for a tracker's real search API. */
export function mockTrackerSearch(trackerId: string, query: string): TrackerSearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return TITLES.filter((t) => t.toLowerCase().includes(q))
    .slice(0, 6)
    .map((title) => {
      const h = hash(`${trackerId}:${title}`);
      return { externalId: String(10000 + (h % 90000)), title, thumbnailUrl: titleCover(title) };
    });
}

// ─── Sprite-thumbnail fixtures ────────────────────────────────────────────────
// A direct series' `pageThumbs` mixes all three shapes a real bridge can hand back, so the page
// grid exercises every renderer without a live sprite-capable bridge: pages 0–19 are cut from one
// shared uniform-grid sheet, 20–39 from one shared variable-aspect strip, and 40+ are plain
// per-page images. The two sheets are generated as inline numbered-cell SVGs (a data URI — no
// network round trip), the same technique the `comical` repo's `test-sprites` bridge + host-server
// route use to make sprite-crop rendering independently verifiable: 40 distinct numbered tiles
// prove each one is cut from the right spot, and the 20–39 range should each keep its own shape.
const SPRITE_UNIFORM_COLS = 5;
const SPRITE_UNIFORM_ROWS = 4;
const SPRITE_TILE_W = 150;
const SPRITE_TILE_H = 225;
const SPRITE_VAR_COUNT = 20;
const SPRITE_VAR_SHEET_H = 225;
const spriteVarTileW = (i: number) => 90 + (i % 5) * 30;
const spriteVarTileH = (i: number) => SPRITE_VAR_SHEET_H - (i % 4) * 40;

const svgDataUri = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
const spriteCell = (x: number, y: number, w: number, h: number, n: number) => {
  const hue = (n * 47) % 360;
  const fontSize = Math.round(Math.min(w, h) * 0.4);
  return (
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="hsl(${hue},70%,55%)"/>` +
    `<text x="${x + w / 2}" y="${y + h / 2 + fontSize * 0.35}" font-size="${fontSize}" ` +
    `text-anchor="middle" fill="white" font-family="sans-serif" font-weight="bold">${n}</text>`
  );
};

function mockPageThumbs(seed: string, count: number): PageThumbSource[] {
  const uniformSheetW = SPRITE_UNIFORM_COLS * SPRITE_TILE_W;
  const uniformSheetH = SPRITE_UNIFORM_ROWS * SPRITE_TILE_H;
  const uniformCount = SPRITE_UNIFORM_COLS * SPRITE_UNIFORM_ROWS;
  const uniformCells = Array.from({ length: uniformCount }, (_, i) =>
    spriteCell((i % SPRITE_UNIFORM_COLS) * SPRITE_TILE_W, Math.floor(i / SPRITE_UNIFORM_COLS) * SPRITE_TILE_H, SPRITE_TILE_W, SPRITE_TILE_H, i + 1),
  ).join('');
  const uniformSheet = svgDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${uniformSheetW}" height="${uniformSheetH}">${uniformCells}</svg>`,
  );

  let varX = 0;
  const varTiles = Array.from({ length: SPRITE_VAR_COUNT }, (_, i) => {
    const tile = { x: varX, w: spriteVarTileW(i), h: spriteVarTileH(i) };
    varX += tile.w;
    return tile;
  });
  const varCells = varTiles.map((t, i) => spriteCell(t.x, 0, t.w, t.h, uniformCount + i + 1)).join('');
  const varSheet = svgDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="${varX}" height="${SPRITE_VAR_SHEET_H}">${varCells}</svg>`);

  return Array.from({ length: count }, (_, i): PageThumbSource => {
    if (i < uniformCount) {
      const col = i % SPRITE_UNIFORM_COLS;
      const row = Math.floor(i / SPRITE_UNIFORM_COLS);
      return {
        kind: 'sprite',
        sheetUrl: uniformSheet,
        x: col * SPRITE_TILE_W,
        y: row * SPRITE_TILE_H,
        w: SPRITE_TILE_W,
        h: SPRITE_TILE_H,
        sheetWidth: uniformSheetW,
        sheetHeight: uniformSheetH,
      };
    }
    const vi = i - uniformCount;
    if (vi < SPRITE_VAR_COUNT) {
      const t = varTiles[vi];
      return { kind: 'sprite', sheetUrl: varSheet, x: t.x, y: 0, w: t.w, h: t.h, sheetWidth: varX, sheetHeight: SPRITE_VAR_SHEET_H };
    }
    const art = workOf(seed)?.art ?? MOCK_FIXTURE_PAGES;
    return { kind: 'image', url: art[i % art.length]! };
  });
}

/**
 * Build a series detail. `id` seeds deterministic content; a couple of seeds
 * exercise the per-bridge-dynamic branches so the UI can be checked with and
 * without optional sections:
 *  - id containing "direct" → direct series (page thumbnails, no chapters)
 *  - id containing "bare"   → minimal bridge (no genres/tags/stats/related)
 */
export function mockSeries(
  id: string,
  title?: string,
  bridge = 'Library',
  opts: { direct?: boolean } = {},
): SeriesDetail {
  const seed = id || title || 'series';
  // Direct series carry page thumbnails and no chapter list. Driven by the
  // bridge (opts.direct, from its capabilities) or a "direct" seed for testing.
  const w = workOf(seed);
  const direct = opts.direct || (!w && seed.includes('direct'));
  const bare = !w && seed.includes('bare');
  const h = hash(seed);

  const base: SeriesDetail = {
    id: seed,
    title: w?.title ?? (title || LONG_TITLE),
    cover: w?.cover ?? MOCK_FIXTURE_COVER,
    bridge,
    description: w?.description ?? DESCRIPTION,
    meta: w?.meta ?? META,
    ...(w ? w.altTitles && { altTitles: w.altTitles } : { altTitles: ALT_TITLES }),
    ...(w?.coverForm && { coverForm: w.coverForm }),
    ...(w?.readingDirection && { readingDirection: w.readingDirection }),
    rating: RATING,
    // The fixture's cells; a work has none the fixtures can vouch for.
    ...(!w && { infoCells: INFO_CELLS }),
    // Mirror real bridges (source.ts `getSeriesDetail`): the detail is the fast info
    // payload; the chapter list / page-thumbnail grid — the slow part — streams in via
    // `getSeriesList` (see `mockGetSeriesList`), so both data sources share one shape.
    listDeferred: true,
  };

  if (direct) {
    // Static/known-from-info parts render right away; the grid streams in later
    // (matches real, which sets these inline for a direct series and defers pageThumbs).
    base.readLabel = 'Read';
    base.chapterCount = w ? w.chapters[0]!.pages : MOCK_DIRECT_PAGE_COUNT;
  }
  // Chaptered: readLabel/chapterCount aren't known until the list loads — getSeriesList fills them.

  if (!bare) {
    // Genres are the leading `kind: "genre"` group; `tagIds` mirror the mock genre filter's option
    // values (the genre names) so a tapped genre chip drives that filter — see mockGetFilters.
    const genres = w?.genres ?? GENRES;
    const genreGroup: TagGroup = { kind: 'genre', label: 'Genres', tags: genres, tagIds: genres };
    // The long-title series doubles as the "ton of tags" case.
    base.tagGroups = w
      ? [genreGroup, ...(w.tagGroups ?? [])]
      : seed.includes('long')
        ? [genreGroup, ...TAG_GROUPS, { label: 'Tags', tags: MANY_TAGS }]
        : [genreGroup, ...TAG_GROUPS];
    base.hasSources = h % 2 === 0;
    base.newCount = h % 5 === 0 ? Math.min(3, w?.chapters.length ?? 3) : undefined;
    // Two groups, so multi-group related rendering is exercisable in mock mode too.
    base.relatedGroups = [
      { label: 'Related', items: items(`${seed}-rel`, 12, { sub: true }) },
      { label: 'Similar', items: items(`${seed}-sim`, 8, { sub: true }) },
    ];
  }

  return base;
}

/** "2h ago" / "3d ago" / "Jan 5" relative time for chapter rows. */
export function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 60) return `${Math.max(1, min)}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d ago`;
  const wk = Math.floor(day / 7);
  if (wk < 5) return `${wk}w ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// ─── DataSource-shaped wrappers ──────────────────────────────────────────────
// The functions below give the mock generators above the same async shape as
// the real API (`api.ts`), so `source.ts` can switch between them uniformly.
// Only reachable via the dev-only mock toggle or the GH Pages demo build — see
// `source.ts`.

// Named for the official registry's server bridges (comical-opds-bridges), the sources a
// screenshot can name: each is somebody's own server, and wears that server's logo. The name and
// the logo are all they share with those bridges; what each one serves here, and how, is this
// module's.
const MOCK_BRIDGE_NAMES = ['Komga', 'Suwayomi', 'Kavita', 'OPDS', 'LANraragi'];
const MOCK_DIRECT_BRIDGES = new Set(['LANraragi']);
// Bridges whose backend supports account "favorites" (the capability real bridges advertise). A subset,
// so the app exercises both favorites-capable and non-capable bridges.
const MOCK_FAVORITES_BRIDGES = new Set(['Komga', 'Suwayomi', 'LANraragi']);
// Favorites-capable bridges the user hasn't logged into (a required secret still missing) — their star
// greys out and they drop from the consolidated Favorites page, demonstrating the credential gate.
const MOCK_LOGGED_OUT_BRIDGES = new Set(['Suwayomi']);
const slugify = (name: string) => name.toLowerCase();
// Mock-mode only, like coverDelayMs: resolve immediately in real mode so even a stray call to a mock
// data function outside mock mode can't add fake latency to a real page load (infinite scroll, series
// detail, etc.). In practice these run only via mockDataSource (mock mode), but this makes it airtight.
const delay = (ms: number): Promise<void> =>
  mockActive && !IS_DEMO_FAST ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();

// Perf spike fixture: a synthetic bridge whose composed Home has a LOT of rails, so the
// rail-virtualization work (ContentFeed) can be stress-profiled on demand — a real bridge home is only
// ~3–5 rails, which may not lag at all. Reachable via the __DEV__ "Use mock data" toggle. See
// `RAIL_STRESS_COUNT` / `mockGetHomeSections`.
export const RAIL_STRESS_BRIDGE_ID = 'rail-stress';
const RAIL_STRESS_COUNT = 18;

// What each demo bridge declares about its series (the contract's cover hints), so the demo has one
// source of each kind: right-to-left manga, a webtoon platform, and a gallery of right-to-left
// doujinshi whose CG sets say so per series (see `card`).
const MOCK_COVER_HINTS: Record<string, Pick<Bridge, 'coverForm' | 'readingDirection'>> = {
  Suwayomi: { readingDirection: 'rtl' },
  Kavita: { coverForm: 'scroll', readingDirection: 'vertical' },
  LANraragi: { coverForm: 'issue', readingDirection: 'rtl' },
};

export async function mockGetBridges(): Promise<Bridge[]> {
  const bridges: Bridge[] = MOCK_BRIDGE_NAMES.map((name) => ({
    ...MOCK_COVER_HINTS[name],
    id: slugify(name),
    name,
    nsfw: false,
    capabilities: [
      'lists',
      'search',
      'filters',
      'sort',
      ...(MOCK_DIRECT_BRIDGES.has(name) ? ['direct'] : []),
      ...(MOCK_FAVORITES_BRIDGES.has(name) ? ['favorites'] : []),
      ...(slugify(name) === NOVELS_BRIDGE ? ['text'] : []),
    ],
    // Mock entries carry "Ch. 176 · 2h ago" subs (see `entry`'s `sub` option), so the mock bridges
    // declare the flag — the grids reserve the sub line for them, exactly like a real sub-ful bridge.
    cardSubtitles: true,
    ratings: true,
    thumbnail: mockBridgeIcon(slugify(name)),
  }));
  // A profiling fixture, and so not a source for the README's screenshots to list.
  if (IS_CAPTURE) return bridges;
  bridges.push({
    id: RAIL_STRESS_BRIDGE_ID,
    name: 'Rail Stress (Demo)',
    nsfw: false,
    capabilities: ['lists', 'search', 'filters', 'sort'],
    cardSubtitles: true,
    thumbnail: MOCK_THUMBS[hash('bridge-rail-stress') % MOCK_THUMBS.length]!,
  });
  return bridges;
}

export async function mockGetBridgeLists(_bridgeId: string): Promise<BridgeList[]> {
  return [
    // A `featured` rail-layout list so the synthetic "Comical" aggregate home has one representative
    // rail per mock bridge to pull (via getBridgeFeaturedRail). Home-composition still comes from
    // mockGetHomeSections, so this doesn't change the normal single-bridge mock home.
    { id: 'featured', name: 'Featured', page: false, layout: 'carousel', featured: true },
    { id: 'home', name: 'Home', page: false },
    { id: 'popular', name: 'Popular', page: true },
    // NB: no 'favorites' list — favorites is a CAPABILITY (see mockGetBridges), not a browse list, so
    // it surfaces via pageOptions/the consolidated page exactly like a real bridge's account favorites.
  ];
}

/** Perf spike: a composed Home with `RAIL_STRESS_COUNT` rails (cycling the three kinds with distinct
 *  ids/titles), so the many-rails-at-once mount cost — and whether ContentFeed's virtualization actually
 *  helps — is measurable. Keeps the usual terminal grid so infinite scroll past the rails is exercised. */
function mockRailStressSections(bridgeId: string): RailSection[] {
  const kinds: RailSection['kind'][] = ['hero', 'ranked', 'regular'];
  return Array.from({ length: RAIL_STRESS_COUNT }, (_, i) => {
    const kind = kinds[i % kinds.length];
    return {
      id: `stress-${i}`,
      title: `Stress rail ${i + 1}`,
      kind,
      items: items(`stress-${i}`, 20, { badges: true, unread: true, sub: true, bridgeId }),
    };
  });
}

export async function mockGetHomeSections(
  bridgeId: string,
): Promise<{ sections: RailSection[]; gridSections: HomeGridSection[] }> {
  // Simulate bridge-switch latency so the Browse screen's loading skeleton
  // (shown while this is in flight) is actually observable in mock/demo mode.
  await delay(PAGE_LOAD_DELAY_MS);
  // Two grid sections so the non-terminal "Load more" / terminal infinite-scroll
  // split (see types.ts's HomeGridSection doc) is exercisable in mock mode too.
  return {
    sections:
      bridgeId === RAIL_STRESS_BRIDGE_ID ? mockRailStressSections(bridgeId) : mockHomeSections('home', bridgeId),
    gridSections: [
      { id: 'staff-picks', title: 'Staff Picks', items: mockGrid('staff-picks', 12, bridgeId), nextCursor: mockCursor(2) },
      { id: 'home', title: 'Browse all', items: mockGrid('home', 24, bridgeId), nextCursor: mockCursor(2) },
    ],
  };
}

/**
 * The mock's own cursor format. A cursor is opaque to everything outside the source that issues it,
 * and the mock is a stand-in *source*, not a client — so it picks whatever identifies its next page,
 * here just the page number its item generator is seeded from. Absent or unreadable reads as the
 * first page rather than throwing, matching how the SDK's real helpers degrade for a stale cursor.
 */
const mockCursor = (page: number): string => `p${page}`;
const mockPage = (cursor: string | undefined): number => {
  const n = Number(cursor?.replace(/^p/, ''));
  return Number.isInteger(n) && n >= 1 ? n : 1;
};

/** Infinite mock grid: always hands back another cursor so infinite-scroll stays exercisable. Also
 *  delays the first page so sub-page switches (and "See all") show their loading skeleton. */
export async function mockGetGridPage(bridgeId: string, listId: string, cursor?: string): Promise<GridPage> {
  await delay(PAGE_LOAD_DELAY_MS);
  const page = mockPage(cursor);
  return { items: mockGrid(`${listId}-p${page}`, 24, bridgeId), nextCursor: mockCursor(page + 1) };
}

/** Finite mock search results (3 pages), so the "end of results" case is reachable too — the third
 *  page comes back with no cursor, which is the only way this source says "that's all". */
export async function mockSearch(bridgeId: string, query: string, cursor?: string): Promise<GridPage> {
  await delay(PAGE_LOAD_DELAY_MS);
  const page = mockPage(cursor);
  return {
    items: mockGrid(`${query || 'search'}-p${page}`, 24, bridgeId),
    ...(page < 3 ? { nextCursor: mockCursor(page + 1) } : {}),
  };
}

export async function mockGetSeriesDetail(
  _bridgeId: string,
  seriesId: string,
  opts: { direct?: boolean; bridgeName?: string; title?: string } = {},
): Promise<SeriesDetail> {
  await delay(SERIES_OPEN_DELAY_MS);
  return mockSeries(seriesId, opts.title, opts.bridgeName ?? 'Library', { direct: opts.direct });
}

/** The deferred list part of a series (mirrors real `getSeriesList`): chapters +
 *  count/label for a chaptered series, or the page-thumbnail grid for a direct one.
 *  `mockGetSeriesDetail` flags `listDeferred`, so the series screen fetches this
 *  separately — same single code path as real bridges. */
export async function mockGetSeriesList(
  _bridgeId: string,
  seriesId: string,
  direct: boolean,
): Promise<SeriesListResult> {
  await delay(SERIES_LIST_DELAY_MS);
  const seed = seriesId || 'series';
  const w = workOf(seed);
  if (direct || (!w && seed.includes('direct'))) {
    const pages = w ? w.chapters[0]!.pages : MOCK_DIRECT_PAGE_COUNT;
    return { pageThumbs: mockPageThumbs(seed, pages), chapterCount: pages, readLabel: 'Read' };
  }
  const chapters = w ? workChapters(seed, w) : mockChapters(seed, 40 + (hash(seed) % 160));
  const first = firstChapterInReadingOrder(chapters);
  return {
    chapters,
    chapterCount: chapters.length,
    readLabel: first ? first.name : undefined,
  };
}

const chapterId = (seriesId: string, number: number): string => `${seriesId}-ch-${number}`;

/** A work's own chapters, newest first as a bridge lists them. Which are read is the reader's
 *  doing, not the work's: the newest two fifths are unread, as in the fixture's list. */
function workChapters(seriesId: string, w: Work): Chapter[] {
  const now = Date.now();
  const spacing = DAY * (1 + (hash(seriesId) % 3));
  const unread = Math.max(1, Math.floor(w.chapters.length * 0.4));
  return [...w.chapters].reverse().map((c, i) => ({
    id: chapterId(seriesId, c.number),
    name: c.name,
    number: c.number,
    languageCode: w.languageCode ?? 'en',
    date: now - i * spacing,
    ...(c.blocks ? { content: 'text' as const } : { pageCount: c.pages }),
    ...(c.blocks && w.whole && { book: seriesId }),
    read: i >= unread,
  }));
}

// A chapter's id is the series' and its number (`chapterId`), with whatever a feed added after.
const chapterOf = (w: Work, seriesId: string, chapter: string): WorkChapter =>
  w.chapters.find((c) => c.number === Number(/^-ch-(\d+)/.exec(chapter.slice(seriesId.length))?.[1])) ?? w.chapters[0]!;

export async function mockGetChapterText(_bridgeId: string, seriesId: string, chapter: string): Promise<ChapterText> {
  const w = workOf(seriesId);
  const blocks = w && chapterOf(w, seriesId, chapter).blocks;
  if (!w || !blocks) throw new Error(`no text for chapter "${chapter}"`);
  return { blocks, ...(w.writingMode && { writingMode: w.writingMode }), ...(w.languageCode && { languageCode: w.languageCode }) };
}

export async function mockGetChapterPages(_bridgeId: string, seriesId: string, chapter: string): Promise<string[]> {
  const w = workOf(seriesId);
  if (!w) return readerPagesForChapter(chapter);
  return chapterPages(w, chapterOf(w, seriesId, chapter));
}

export async function mockGetDirectPages(_bridgeId: string, seriesId: string): Promise<string[]> {
  const w = workOf(seriesId);
  return w ? chapterPages(w, w.chapters[0]!) : readerPagesForDirect(seriesId);
}

// ─── Filters, sort, tags, favorites ──────────────────────────────────────────

export async function mockGetFilters(): Promise<ApiFilter[]> {
  return [
    { type: 'multiselect', key: 'genre', label: 'Genres', options: GENRES.map((g) => ({ value: g, label: g })) },
    { type: 'toggle', key: 'ongoing', label: 'Ongoing only' },
    // A `number` filter, so `NumberFilterRow` is reachable at all in mock/demo mode — same reason the
    // toggle above is here. Its inline text field is the only filter control with an edit/commit
    // cycle (focus, type, blur, external clear), and without an instance in the mock set there was no
    // way to exercise that in the browser or in a flow. Long label on purpose: it's also the case the
    // filter bar has to shrink rather than push the value out of its slot.
    { type: 'number', key: 'minChapters', label: 'Minimum chapters', min: 0, max: 999 },
    { type: 'tag-multiselect', key: 'tags', label: 'Tags', excludable: true },
  ];
}

export async function mockGetSortOptions(): Promise<ApiSortOption[]> {
  return [
    { key: 'relevance', label: 'Relevance' },
    { key: 'newest', label: 'Newest' },
    { key: 'title', label: 'Title' },
  ];
}

export async function mockGetTags(query: string): Promise<{ value: string; label: string }[]> {
  return MANY_TAGS.filter((t) => t.toLowerCase().includes(query.trim().toLowerCase())).map((t) => ({
    value: t,
    label: t,
  }));
}

// Seeded with a handful of series so the demo's favorites surfaces (the per-bridge Favorites page and
// the consolidated Comical Favorites page) have content out of the box, not an empty grid.
const mockFavorites = new Set<string>(['fav-1', 'fav-2', 'fav-3', 'fav-4', 'fav-5', 'fav-6']);

/** One page, no cursor — and with no cursor to hand back there is no second read to guard against,
 *  which is why this no longer needs the "page > 1 → empty" branch it used to carry. */
export async function mockGetFavorites(): Promise<GridPage> {
  return { items: [...mockFavorites].map((id) => entry(id, hash(id))) };
}

export async function mockIsFavorite(seriesId: string): Promise<boolean> {
  return mockFavorites.has(seriesId);
}

export async function mockAddFavorite(seriesId: string): Promise<void> {
  mockFavorites.add(seriesId);
}

export async function mockRemoveFavorite(seriesId: string): Promise<void> {
  mockFavorites.delete(seriesId);
}

// ─── Local library / history / activity (in-memory, dev/demo only) ────────────
// A tiny mutable in-memory library so the demo build's Library/History/Activity tabs render real
// content and add/remove/read actions actually stick within a session. Keyed by `bridgeId:seriesId`.

// The APP's `LibraryItem` shape, not the wire shape — the mock source hands these straight to the
// UI without going through `toLibraryItem`. `collectedAt` is required for the same reason it is on
// the real series item: a collected series always has one.
type MockLibEntry = Pick<SeriesEntry, 'coverForm' | 'readingDirection'> & { bridgeId: string; seriesId: string; title: string; thumbnailUrl: string; thumbnailAspect?: number; author?: string; unread: number; known: number; readState: ReadState; collectedAt: number; lastReadAt?: number };
type MockCollection = { id: string; name: string; order: number };
type MockHist = Pick<SeriesEntry, 'coverForm' | 'readingDirection'> & { bridgeId: string; seriesId: string; title: string; thumbnailUrl: string; chapterId?: string; chapterName?: string; lastPage?: number; pageCount?: number; lastReadAt: number; hidden?: boolean };
type MockActivity = { bridgeId: string; seriesId: string; chapterId: string; title: string; thumbnailUrl: string; chapterName?: string; number?: number; detectedAt: number; read: boolean };

type MockSnapshot = Pick<SeriesEntry, 'coverForm' | 'readingDirection'> & { seriesTitle?: string; thumbnailUrl?: string; thumbnailAspect?: number; author?: string };

const libKey = (bridgeId: string, seriesId: string) => `${bridgeId}:${seriesId}`;
const MOCK_LIB_BRIDGES = MOCK_BRIDGE_NAMES.map(slugify);

// A couple of seeded collections so the demo build shows the selector populated. Series are filed
// into them by `mockSeriesCollections` below.
let mockCollections: MockCollection[] = [
  { id: 'coll-reading', name: 'Reading', order: 0 },
  { id: 'coll-favorites', name: 'Favorites', order: 1 },
];

// Series → collection memberships. A SEPARATE map, not a field on the library entry: memberships
// live on a series FAVORITE item now, so a series can be filed without being in the library at all
// (and can sit in the library while filed nowhere). Keyed the same `bridgeId:seriesId`.
const mockSeriesCollections = new Map<string, string[]>();

function seedLibrary(): Map<string, MockLibEntry> {
  const m = new Map<string, MockLibEntry>();
  // Eight entries spread across the mock bridges, each a distinct title/cover, some with unread.
  for (let i = 0; i < 8; i++) {
    const bridgeId = MOCK_LIB_BRIDGES[i % MOCK_LIB_BRIDGES.length]!;
    const seriesId = `lib-${i}`;
    // Spread a few series across the seeded collections (some in both, some in neither →
    // "Uncollected").
    const collectionIds: string[] = [];
    if (i % 2 === 0) collectionIds.push('coll-reading');
    if (i % 3 === 0) collectionIds.push('coll-favorites');
    if (collectionIds.length > 0) mockSeriesCollections.set(libKey(bridgeId, seriesId), collectionIds);
    // lib-0/3/5 lead the mock History (below), so they must count as started here too.
    const started = i !== 2 && i !== 6;
    const w = work(LIBRARY_WORKS[seriesId]!);
    const known = w.chapters.length;
    // Never started = every known chapter unread, as the real derivation would count it. Started,
    // the reader is behind by the newest two fifths of a series that runs to more than a chapter.
    const unread = !started ? known : known > 1 ? Math.floor(known * 0.4) : 0;
    const author = w.meta.find((cell) => cell.label === 'AUTHOR')?.value;
    m.set(libKey(bridgeId, seriesId), {
      bridgeId,
      seriesId,
      title: w.title,
      thumbnailUrl: w.cover,
      ...(w.coverForm && { coverForm: w.coverForm }),
      ...(w.readingDirection && { readingDirection: w.readingDirection }),
      ...(author !== undefined && { author }),
      unread,
      known,
      readState: !started ? 'unstarted' : unread > 0 ? 'behind' : i === 7 ? 'finished' : 'caught-up',
      // Spread over distinct days so the library's date groupings have real buckets to show, and
      // fixed timestamps so the demo/e2e render deterministically. Two series have never been
      // read — the "Not read yet" bucket.
      collectedAt: 1_760_000_000_000 - i * 129_600_000,
      ...(started && { lastReadAt: 1_760_000_000_000 - ((i * 7) % 5) * 86_400_000 - i * 3_600_000 }),
    });
  }
  // Two extra entries that overlap the favorites set (`mockFavorites` above), so the favorites-import
  // dialog has something to classify as other than "new": `fav-1` is already here from komga
  // itself, and `fav-2`'s title is already here under a DIFFERENT id on another bridge — the
  // cross-bridge duplicate case. Without these the mock preview would be an undifferentiated list.
  const alreadyHere = entry('fav-1', hash('fav-1'));
  m.set(libKey('komga', 'fav-1'), {
    bridgeId: 'komga',
    seriesId: 'fav-1',
    title: alreadyHere.title,
    thumbnailUrl: alreadyHere.cover,
    unread: 0,
    known: 0,
    readState: 'unstarted',
    collectedAt: 1_759_000_000_000,
  });
  const otherSource = entry('fav-2', hash('fav-2'));
  m.set(libKey('opds', 'ns-771'), {
    bridgeId: 'opds',
    seriesId: 'ns-771',
    title: otherSource.title,
    thumbnailUrl: otherSource.cover,
    unread: 0,
    known: 0,
    readState: 'unstarted',
    collectedAt: 1_758_000_000_000,
  });
  return m;
}

const mockLibrary = seedLibrary();

const mockHistory = new Map<string, MockHist>(
  [0, 3, 5].map((i) => {
    const bridgeId = MOCK_LIB_BRIDGES[i % MOCK_LIB_BRIDGES.length]!;
    const seriesId = `lib-${i}`;
    const w = work(LIBRARY_WORKS[seriesId]!);
    // The first chapter: of a series of one, the only one, and of the manga the one the fixtures
    // hold the pages of.
    const chapter = w.chapters[0]!;
    return [
      libKey(bridgeId, seriesId),
      {
        bridgeId,
        seriesId,
        title: w.title,
        thumbnailUrl: w.cover,
        ...(w.coverForm && { coverForm: w.coverForm }),
        ...(w.readingDirection && { readingDirection: w.readingDirection }),
        chapterId: chapterId(seriesId, chapter.number),
        chapterName: chapter.name,
        lastPage: Math.min(4 + (i % 6), chapter.pages - 2),
        pageCount: chapter.pages,
        lastReadAt: Date.now() - (i + 1) * 3600_000,
      },
    ] as const;
  }),
);

let mockActivity: MockActivity[] = [1, 2, 4, 6].flatMap((i) => {
  const bridgeId = MOCK_LIB_BRIDGES[i % MOCK_LIB_BRIDGES.length]!;
  const seriesId = `lib-${i}`;
  const w = work(LIBRARY_WORKS[seriesId]!);
  const base = {
    bridgeId,
    seriesId,
    title: w.title,
    thumbnailUrl: w.cover,
    read: false,
  };
  // lib-2 drops three chapters at once, so the feed can demonstrate coalescing (one row, "3 new
  // chapters"); the others get a single new chapter each. A work's newest are what is new of it.
  const count = i === 2 ? 3 : 1;
  return w.chapters.slice(-count).reverse().map((chapter, k) => ({
    ...base,
    chapterId: chapterId(seriesId, chapter.number),
    chapterName: chapter.name,
    number: chapter.number,
    detectedAt: Date.now() - i * 5400_000 - k * 600_000,
  }));
});

export async function mockGetLibrary(
  opts: { q?: string; sort?: string; readState?: ReadState; collectionId?: string; uncollected?: boolean } = {},
): Promise<MockLibEntry[]> {
  let items = [...mockLibrary.values()];
  // Membership is a join through `mockSeriesCollections`, mirroring the host doing it server-side.
  const memberships = (e: MockLibEntry) => mockSeriesCollections.get(libKey(e.bridgeId, e.seriesId)) ?? [];
  if (opts.uncollected) items = items.filter((e) => memberships(e).length === 0);
  else if (opts.collectionId) items = items.filter((e) => memberships(e).includes(opts.collectionId!));
  if (opts.readState) items = items.filter((e) => e.readState === opts.readState);
  const q = opts.q?.trim().toLowerCase();
  if (q) items = items.filter((e) => e.title.toLowerCase().includes(q));
  const dir = 1;
  switch (opts.sort) {
    case 'title': items.sort((a, b) => a.title.localeCompare(b.title) * dir); break;
    case 'unread': items.sort((a, b) => (b.unread - a.unread) * dir); break;
    case 'lastRead': items.sort((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0)); break;
    case 'added': items.sort((a, b) => b.collectedAt - a.collectedAt); break;
    // default: keep insertion order.
    default: break;
  }
  return items;
}

export async function mockIsInLibrary(bridgeId: string, seriesId: string): Promise<boolean> {
  return mockLibrary.has(libKey(bridgeId, seriesId));
}

export async function mockGetLibrarySeries(bridgeId: string, seriesId: string): Promise<MockLibEntry | null> {
  return mockLibrary.get(libKey(bridgeId, seriesId)) ?? null;
}

/** Collect a series, optionally filing it into `collectionId` too. Idempotent on the entry. */
export async function mockAddToLibrary(
  bridgeId: string,
  seriesId: string,
  snap: MockSnapshot,
  collectionId?: string,
): Promise<void> {
  const key = libKey(bridgeId, seriesId);
  const already = mockSeriesCollections.get(key) ?? [];
  if (collectionId && !already.includes(collectionId)) mockSeriesCollections.set(key, [...already, collectionId]);
  if (mockLibrary.has(key)) return;
  mockLibrary.set(key, {
    bridgeId,
    seriesId,
    title: snap.seriesTitle ?? mockSeries(seriesId).title,
    thumbnailUrl: snap.thumbnailUrl ?? coverOf(seriesId),
    ...(snap.thumbnailUrl !== undefined && snap.thumbnailAspect !== undefined && { thumbnailAspect: snap.thumbnailAspect }),
    ...(snap.coverForm !== undefined && { coverForm: snap.coverForm }),
    ...(snap.readingDirection !== undefined && { readingDirection: snap.readingDirection }),
    ...(snap.author !== undefined && { author: snap.author }),
    unread: 0,
    known: 0,
    readState: 'unstarted',
    collectedAt: Date.now(),
  });
}

/** Uncollect: out of the library and every collection. Read progress (`mockProgress`) survives. */
export async function mockRemoveFromLibrary(bridgeId: string, seriesId: string): Promise<void> {
  const key = libKey(bridgeId, seriesId);
  mockLibrary.delete(key);
  mockSeriesCollections.delete(key);
}

/** The only thing that destroys read state — and it works whether or not the series is collected,
 *  which is how progress orphaned by an uncollect gets reclaimed. */
export async function mockResetReadProgress(bridgeId: string, seriesId: string): Promise<void> {
  const key = libKey(bridgeId, seriesId);
  mockProgress.delete(key);
  // …and the resume point that hangs off the series item, which is what `lastReadAt` is here.
  const entry = mockLibrary.get(key);
  if (entry) {
    const { lastReadAt: _drop, ...rest } = entry;
    mockLibrary.set(key, { ...rest, unread: rest.known, readState: 'unstarted' });
  }
}

// ─── Importing a bridge's favorites into the library ─────────────────────────
// Mirrors what the host's runtime does (`previewBridgeFavoritesImport`): walk the favorites, classify
// each against the library. The title fold below is the mock's own small copy of the host's
// `normalizeTitle` — enough for ASCII mock titles, and kept here so mock.ts stays dependency-free.

const foldTitle = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '');

export async function mockGetFavoritesImportPreview(bridgeId: string): Promise<FavoritesImportPreview> {
  await delay(400);
  const byTitle = new Map<string, MockLibEntry[]>();
  for (const e of mockLibrary.values()) {
    const k = foldTitle(e.title);
    if (!k) continue;
    const bucket = byTitle.get(k);
    if (bucket) bucket.push(e);
    else byTitle.set(k, [e]);
  }

  const items = [...mockFavorites].map((id) => {
    const fav = entry(id, hash(id));
    if (mockLibrary.has(libKey(bridgeId, id))) {
      return { seriesId: id, title: fav.title, thumbnailUrl: fav.cover, status: 'in-library' as const };
    }
    // Only other bridges count: a same-bridge title twin is a different series, not another source.
    const matches = (byTitle.get(foldTitle(fav.title)) ?? []).filter((e) => e.bridgeId !== bridgeId);
    return {
      seriesId: id,
      title: fav.title,
      thumbnailUrl: fav.cover,
      status: matches.length > 0 ? ('duplicate' as const) : ('new' as const),
      ...(matches.length > 0 && {
        matches: matches.map((e) => ({
          key: libKey(e.bridgeId, e.seriesId),
          bridgeId: e.bridgeId,
          seriesId: e.seriesId,
          title: e.title,
        })),
      }),
    };
  });
  return { items, truncated: false };
}

export async function mockImportBridgeFavorites(
  bridgeId: string,
  items?: FavoritesImportItem[],
  opts: { collectionIds?: string[] } = {},
): Promise<FavoritesImportResult> {
  await delay(500);
  const selection: FavoritesImportItem[] =
    items ?? [...mockFavorites].map((id) => ({ seriesId: id, title: entry(id, hash(id)).title }));

  let imported = 0;
  let skipped = 0;
  let linked = 0;
  for (const item of selection) {
    if (mockLibrary.has(libKey(bridgeId, item.seriesId))) {
      skipped++;
      continue;
    }
    await mockAddToLibrary(
      bridgeId,
      item.seriesId,
      { seriesTitle: item.title, ...(item.thumbnailUrl !== undefined && { thumbnailUrl: item.thumbnailUrl }) },
      opts.collectionIds?.[0],
    );
    imported++;
    // The mock library has no series-group model, so a confirmed link is only counted, not stored.
    if (item.linkTo && mockLibrary.has(item.linkTo)) linked++;
  }
  return { imported, skipped, linked };
}

// ─── Importing a tracker's list into the library ─────────────────────────────
// The tracker's "list" is the shared title pool, so what it holds overlaps the library the same way
// a real one would: some titles are already linked, some are held but unlinked, the rest are new.

const TRACKER_IMPORT_STATUSES: TrackerStatus[] = ['reading', 'completed', 'reading', 'on-hold', 'planning', 'reading', 'dropped', 'rereading'];
const TRACKER_IMPORT_LIST_SIZE = 12;

const trackerExternalId = (trackerId: string, title: string) => String(10000 + (hash(`${trackerId}:${title}`) % 90000));

function trackerImportState(trackerId: string, title: string): Pick<TrackerImportCandidate, 'status' | 'chaptersRead' | 'totalChapters'> {
  const h = hash(`${trackerId}:${title}`);
  const status = TRACKER_IMPORT_STATUSES[h % TRACKER_IMPORT_STATUSES.length]!;
  const total = 40 + (h % 160);
  if (status === 'planning') return { status };
  if (status === 'completed') return { status, chaptersRead: total, totalChapters: total };
  return { status, chaptersRead: 1 + (h % total), ...(h % 2 === 0 && { totalChapters: total }) };
}

/** Where the demo library stands on a series, in chapters — the real preview reads the progress set. */
const mockLocalRead = (e: MockLibEntry) => Math.max(0, e.known - e.unread);

export async function mockGetTrackerImportPreview(trackerId: string): Promise<TrackerImportPreview> {
  await delay(400);
  const items: TrackerImportCandidate[] = [];
  const taken = new Set<string>();
  const byTitle = new Map<string, MockLibEntry[]>();
  for (const e of mockLibrary.values()) {
    const k = foldTitle(e.title);
    if (!k) continue;
    const bucket = byTitle.get(k);
    if (bucket) bucket.push(e);
    else byTitle.set(k, [e]);
  }

  for (const e of mockLibrary.values()) {
    const link = seedMockTrackerLinks(e.bridgeId, e.seriesId).find((l) => l.trackerId === trackerId);
    if (!link || taken.has(foldTitle(e.title))) continue;
    taken.add(foldTitle(e.title));
    items.push({
      externalId: link.externalId,
      title: e.title,
      thumbnailUrl: e.thumbnailUrl,
      ...trackerImportState(trackerId, e.title),
      match: 'linked',
    });
  }

  for (const title of TITLES.slice(0, TRACKER_IMPORT_LIST_SIZE)) {
    const k = foldTitle(title);
    if (taken.has(k)) continue;
    taken.add(k);
    const held = byTitle.get(k) ?? [];
    items.push({
      externalId: trackerExternalId(trackerId, title),
      title,
      thumbnailUrl: titleCover(title),
      ...trackerImportState(trackerId, title),
      ...(held.length > 0
        ? {
            match: 'in-library' as const,
            entries: held.map((e) => ({
              key: libKey(e.bridgeId, e.seriesId),
              bridgeId: e.bridgeId,
              seriesId: e.seriesId,
              title: e.title,
              localRead: mockLocalRead(e),
            })),
          }
        : { match: 'none' as const }),
    });
  }
  return { items, truncated: false };
}

/** Stands in for a bridge search per entry: a title from the pool is found outright, every third
 *  one only as a shortlist (so the picker is reachable in demo mode), anything else is a miss. */
export async function mockResolveTrackerImport(
  bridgeId: string,
  entries: TrackerImportResolveEntry[],
): Promise<TrackerImportResolveResult[]> {
  await delay(300 + entries.length * 60);
  return entries.map((entry) => {
    const names = [entry.title, ...(entry.altTitles ?? [])].map(foldTitle);
    const hit = TITLES.find((t) => names.includes(foldTitle(t)));
    if (!hit) return { externalId: entry.externalId, candidates: [] };
    const h = hash(`${bridgeId}:${hit}`);
    const w = workTitled(hit);
    const id = w ? markedId(`import-${h % 1000}`, w) : 'featured-long';
    const found = { id, title: hit, thumbnailUrl: titleCover(hit) };
    if (h % 3 !== 0) return { externalId: entry.externalId, exact: found, candidates: [] };
    const others = items(`${bridgeId}-${hit}-alt`, 2, { bridgeId }).map((e) => ({ id: e.id, title: e.title, thumbnailUrl: e.cover }));
    return { externalId: entry.externalId, candidates: [found, ...others] };
  });
}

export async function mockImportTrackerEntries(
  trackerId: string,
  itemsToImport: TrackerImportItem[],
  opts: { collectionIds?: string[]; seedProgress: boolean },
): Promise<TrackerImportResult> {
  await delay(200 + itemsToImport.length * 120);
  const result: TrackerImportResult = { imported: 0, linked: 0, seeded: 0, pushed: 0, failed: [] };
  const collectionId = opts.collectionIds?.[0];
  for (const item of itemsToImport) {
    const key = libKey(item.bridgeId, item.seriesId);
    const held = mockLibrary.get(key);
    const remote = item.chaptersRead ?? 0;
    if (!held) {
      await mockAddToLibrary(
        item.bridgeId,
        item.seriesId,
        { seriesTitle: item.title, ...(item.thumbnailUrl !== undefined && { thumbnailUrl: item.thumbnailUrl }) },
        collectionId,
      );
      result.imported++;
      if (opts.seedProgress && remote > 0) {
        const chapters = mockChapters(item.seriesId, 40 + (hash(item.seriesId) % 160));
        await mockSetChaptersRead(item.bridgeId, item.seriesId, chapters.filter((c) => c.number !== undefined && c.number <= remote), true);
        result.seeded++;
      }
    }
    const links = seedMockTrackerLinks(item.bridgeId, item.seriesId).filter((l) => l.trackerId !== trackerId);
    const local = held ? mockLocalRead(held) : 0;
    const pushed = held !== undefined && local > remote;
    if (pushed) result.pushed++;
    links.push({
      trackerId,
      externalId: String(item.externalId),
      externalTitle: item.title,
      chaptersRead: pushed ? local : remote,
      lastSyncAt: Date.now(),
    });
    mockTrackerLinksByEntry.set(key, links);
    result.linked++;
  }
  return result;
}

// ─── Collections (in-memory, dev/demo only) ──────────────────────────────────

export async function mockGetCollections(): Promise<MockCollection[]> {
  return [...mockCollections].sort((a, b) => a.order - b.order);
}

export async function mockCreateCollection(name: string): Promise<MockCollection> {
  const order = mockCollections.reduce((max, c) => Math.max(max, c.order + 1), 0);
  const collection: MockCollection = {
    id: `coll-${Date.now()}-${Math.floor(Math.random() * 1e4)}`,
    name,
    order,
  };
  mockCollections.push(collection);
  return collection;
}

export async function mockRenameCollection(id: string, name: string): Promise<void> {
  const collection = mockCollections.find((c) => c.id === id);
  if (collection) collection.name = name;
}

export async function mockReorderCollections(orderedIds: string[]): Promise<void> {
  orderedIds.forEach((id, i) => {
    const collection = mockCollections.find((c) => c.id === id);
    if (collection) collection.order = i;
  });
}

export async function mockDeleteCollection(id: string): Promise<void> {
  mockCollections = mockCollections.filter((c) => c.id !== id);
  // Members stay saved, unfiled — the runtime only strips the id.
  for (const [key, ids] of mockSeriesCollections) mockSeriesCollections.set(key, ids.filter((x) => x !== id));
  for (const items of [mockPageItems, mockChapterItems] as Map<string, { collectionIds: string[] }>[]) {
    for (const item of items.values()) item.collectionIds = item.collectionIds.filter((x) => x !== id);
  }
}

export async function mockSetSeriesCollections(
  bridgeId: string,
  seriesId: string,
  collectionIds: string[],
  snap: MockSnapshot,
): Promise<void> {
  await mockAddToLibrary(bridgeId, seriesId, snap);
  mockSeriesCollections.set(libKey(bridgeId, seriesId), [...collectionIds]);
}

// ─── Collected page items (in-memory, dev/demo only) ─────────────────────────
// Keyed by the same coordinate tuple the real ids encode. Memberships live on the record; an empty
// membership array leaves it saved and unfiled, same as the runtime.

type MockPageItem = {
  type: 'page';
  /** Same derived, prefixed shape the runtime mints (`page:b:s:c:i`, each part URL-encoded).
   *  Internal — nothing addresses an item by id, since a reconcile re-keys it. */
  id: string;
  bridgeId: string;
  seriesId: string;
  chapterId: string;
  pageIndex: number;
  collectedAt: number;
  collectionIds: string[];
  seriesTitle: string;
  chapterName?: string;
  pageCount?: number;
  sourceUrl?: string;
  contentHash?: string;
  stale?: boolean;
};

const pageItemKey = (b: string, s: string, c: string, i: number) => `${b}:${s}:${c}:${i}`;
const pageItemId = (b: string, s: string, c: string, i: number) =>
  ['page', b, s, c, String(i)].map(encodeURIComponent).join(':');
const mockPageItems = new Map<string, MockPageItem>();
let mockCollectedAt = 1_760_000_000_000;

export async function mockGetCollectedItems(query: {
  type?: string;
  sort?: string;
  dir?: string;
  collection?: string;
  series?: string;
  q?: string;
} = {}): Promise<(MockPageItem | MockChapterItem | MockSeriesItem | MockPassageItem)[]> {
  if (query.type === 'passage') {
    const words = query.q?.trim().toLowerCase();
    return [...mockPassageItems.values()]
      .filter((p) => !query.series || `${p.bridgeId}:${p.seriesId}` === query.series)
      .filter((p) => !words || p.text.toLowerCase().includes(words) || (p.note ?? '').toLowerCase().includes(words))
      .sort((a, b) => b.collectedAt - a.collectedAt);
  }
  // Omitting `type` returns the MIXED union, exactly as the real route does — a caller that
  // wants only pages has to say so, and one that forgets gets series and chapters too.
  let items: (MockPageItem | MockChapterItem | MockSeriesItem)[] = [
    ...(query.type === undefined || query.type === 'page' ? mockPageItems.values() : []),
    ...(query.type === undefined || query.type === 'chapter' ? mockChapterItems.values() : []),
    ...(query.type === undefined || query.type === 'series' ? seriesItems() : []),
  ];
  if (query.collection) items = items.filter((i) => i.collectionIds.includes(query.collection!));
  if (query.series) items = items.filter((i) => `${i.bridgeId}:${i.seriesId}` === query.series);
  const q = query.q?.trim().toLowerCase();
  if (q) {
    items = items.filter(
      (i) =>
        i.seriesTitle.toLowerCase().includes(q) ||
        ('chapterName' in i ? (i.chapterName ?? '') : '').toLowerCase().includes(q),
    );
  }
  const pos = (i: MockPageItem | MockChapterItem | MockSeriesItem) =>
    // Within one series, the runtime interleaves so a series leads its chapters and a chapter
    // leads its pages. Rank by type, then by the item's own position.
    i.type === 'series' ? [0, 0] : i.type === 'chapter' ? [1, i.number ?? 0] : [2, i.pageIndex];
  const cmp = (a: typeof items[number], b: typeof items[number]) => {
    if (query.sort === 'series' || query.sort === 'chapter') {
      const byTitle = a.seriesTitle.localeCompare(b.seriesTitle);
      if (byTitle !== 0) return byTitle;
      const [ar, av] = pos(a);
      const [br, bv] = pos(b);
      return ar! - br! || av! - bv!;
    }
    return a.collectedAt - b.collectedAt;
  };
  items.sort(cmp);
  // 'added' defaults to newest-first, the others to ascending — matching the runtime.
  const desc = query.dir ? query.dir === 'desc' : (query.sort ?? 'added') === 'added';
  if (desc) items.reverse();
  return items;
}

/** Series items are synthesized from the memberships map plus the library entry's display fields —
 *  the mock stores memberships rather than whole records for series (see `mockSeriesCollections`). */
// The full `CollectionSeriesItem` wire shape — a tracked series IS this now, so the mixed
// `/library/collected` union carries the same record the library grid is built from.
type MockSeriesItem = {
  type: 'series';
  id: string;
  bridgeId: string;
  seriesId: string;
  collectedAt: number;
  updatedAt: number;
  collectionIds: string[];
  seriesTitle: string;
  thumbnailUrl?: string;
  /** The unread baseline. Empty in the mock: nothing here derives unread counts from it. */
  knownChapters: { id: string; number?: number; languageCode?: string }[];
  stale?: boolean;
};

function seriesItems(): MockSeriesItem[] {
  const out: MockSeriesItem[] = [];
  // Driven by the LIBRARY, not by the membership map: every collected series is a series item,
  // including one filed nowhere (what `?uncollected=true` lists).
  for (const [key, entry] of mockLibrary) {
    const [bridgeId = '', seriesId = ''] = key.split(':');
    out.push({
      type: 'series',
      id: ['series', bridgeId, seriesId].map(encodeURIComponent).join(':'),
      bridgeId,
      seriesId,
      collectedAt: entry.collectedAt,
      updatedAt: entry.collectedAt,
      collectionIds: [...(mockSeriesCollections.get(key) ?? [])],
      knownChapters: [],
      seriesTitle: entry.title,
      ...(entry.thumbnailUrl !== undefined && { thumbnailUrl: entry.thumbnailUrl }),
    });
  }
  return out;
}

export async function mockGetChapterPageIndices(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
): Promise<number[]> {
  return [...mockPageItems.values()]
    .filter((i) => i.bridgeId === bridgeId && i.seriesId === seriesId && i.chapterId === chapterId && !i.stale)
    .map((i) => i.pageIndex)
    .sort((a, b) => a - b);
}

export async function mockReconcileChapterPages(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  pages: { url?: string; contentHash?: string }[],
): Promise<{ indices: number[]; repaired: number; stale: number }> {
  // The mock never rewrites URLs, so nothing ever drifts here — report the stored indices as-is,
  // with the same shape the real route returns.
  void pages;
  return { indices: await mockGetChapterPageIndices(bridgeId, seriesId, chapterId), repaired: 0, stale: 0 };
}

export async function mockCollectPage(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  pageIndex: number,
  snapshot: {
    seriesTitle: string;
    chapterName?: string;
    pageCount?: number;
    sourceUrl?: string;
    contentHash?: string;
  },
): Promise<void> {
  const key = pageItemKey(bridgeId, seriesId, chapterId, pageIndex);
  const existing = mockPageItems.get(key);
  // MERGE, don't rebuild: a supplied field wins as fresher, an omitted one is preserved. The
  // two-PUT hash flow depends on this — a follow-up carrying only `contentHash` must not wipe
  // `pageCount`, which is reconcile's fallback signal.
  mockPageItems.set(key, {
    type: 'page',
    id: pageItemId(bridgeId, seriesId, chapterId, pageIndex),
    bridgeId,
    seriesId,
    chapterId,
    pageIndex,
    collectedAt: existing?.collectedAt ?? mockCollectedAt++,
    collectionIds: existing?.collectionIds ?? [],
    seriesTitle: snapshot.seriesTitle,
    ...((snapshot.chapterName ?? existing?.chapterName) !== undefined && {
      chapterName: snapshot.chapterName ?? existing?.chapterName,
    }),
    ...((snapshot.pageCount ?? existing?.pageCount) !== undefined && {
      pageCount: snapshot.pageCount ?? existing?.pageCount,
    }),
    ...((snapshot.sourceUrl ?? existing?.sourceUrl) !== undefined && {
      sourceUrl: snapshot.sourceUrl ?? existing?.sourceUrl,
    }),
    ...((snapshot.contentHash ?? existing?.contentHash) !== undefined && {
      contentHash: snapshot.contentHash ?? existing?.contentHash,
    }),
  });
}

type MockPassageItem = {
  type: 'passage';
  id: string;
  bridgeId: string;
  seriesId: string;
  chapterId: string;
  from: { block: number; offset: number };
  to: { block: number; offset: number };
  collectedAt: number;
  collectionIds: string[];
  seriesTitle: string;
  chapterName?: string;
  text: string;
  note?: string;
};
const mockPassageItems = new Map<string, MockPassageItem>();
const passageItemId = (b: string, s: string, c: string, range: string) =>
  ['passage', b, s, c, range].map(encodeURIComponent).join(':');

export async function mockGetChapterPassages(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
): Promise<MockPassageItem[]> {
  return [...mockPassageItems.values()]
    .filter((p) => p.bridgeId === bridgeId && p.seriesId === seriesId && p.chapterId === chapterId)
    .sort((a, b) => a.from.block - b.from.block || a.from.offset - b.from.offset);
}

export async function mockCollectPassage(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  range: string,
  snapshot: { seriesTitle: string; chapterName?: string; text: string; note?: string },
): Promise<void> {
  const places = /^(\d+)\.(\d+)-(\d+)\.(\d+)$/.exec(range);
  if (!places) throw new Error('range must be block.offset-block.offset');
  const id = passageItemId(bridgeId, seriesId, chapterId, range);
  const existing = mockPassageItems.get(id);
  const chapterName = snapshot.chapterName ?? existing?.chapterName;
  // Merging, as the real route is: a note left out is kept, and an empty one is taken away.
  const note = snapshot.note ?? existing?.note;
  mockPassageItems.set(id, {
    type: 'passage',
    id,
    bridgeId,
    seriesId,
    chapterId,
    from: { block: Number(places[1]), offset: Number(places[2]) },
    to: { block: Number(places[3]), offset: Number(places[4]) },
    collectedAt: existing?.collectedAt ?? mockCollectedAt++,
    collectionIds: existing?.collectionIds ?? [],
    seriesTitle: snapshot.seriesTitle,
    text: snapshot.text,
    ...(chapterName !== undefined && { chapterName }),
    ...(note ? { note } : {}),
  });
}

export async function mockUncollectPassage(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  range: string,
): Promise<void> {
  mockPassageItems.delete(passageItemId(bridgeId, seriesId, chapterId, range));
}

export async function mockUncollectPage(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  pageIndex: number,
): Promise<void> {
  mockPageItems.delete(pageItemKey(bridgeId, seriesId, chapterId, pageIndex));
}

export async function mockSetPageCollections(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  pageIndex: number,
  collectionIds: string[],
): Promise<void> {
  const key = pageItemKey(bridgeId, seriesId, chapterId, pageIndex);
  const item = mockPageItems.get(key);
  if (!item) return;
  mockPageItems.set(key, { ...item, collectionIds: [...collectionIds] });
}

// Chapter items. Same store shape as pages, minus the page index.

type MockChapterItem = {
  type: 'chapter';
  id: string;
  bridgeId: string;
  seriesId: string;
  chapterId: string;
  collectedAt: number;
  collectionIds: string[];
  seriesTitle: string;
  chapterName?: string;
  number?: number;
  languageCode?: string;
  stale?: boolean;
};

const chapterItemKey = (b: string, s: string, c: string) => `${b}:${s}:${c}`;
const chapterItemId = (b: string, s: string, c: string) =>
  ['chapter', b, s, c].map(encodeURIComponent).join(':');
const mockChapterItems = new Map<string, MockChapterItem>();

export async function mockCollectChapter(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  snapshot: { seriesTitle: string; chapterName?: string; number?: number; languageCode?: string },
): Promise<void> {
  const key = chapterItemKey(bridgeId, seriesId, chapterId);
  const existing = mockChapterItems.get(key);
  // MERGE, as the real route does — a partial re-collect must not drop the re-anchor identity.
  mockChapterItems.set(key, {
    type: 'chapter',
    id: chapterItemId(bridgeId, seriesId, chapterId),
    bridgeId,
    seriesId,
    chapterId,
    collectedAt: existing?.collectedAt ?? mockCollectedAt++,
    collectionIds: existing?.collectionIds ?? [],
    seriesTitle: snapshot.seriesTitle,
    ...((snapshot.chapterName ?? existing?.chapterName) !== undefined && {
      chapterName: snapshot.chapterName ?? existing?.chapterName,
    }),
    ...((snapshot.number ?? existing?.number) !== undefined && {
      number: snapshot.number ?? existing?.number,
    }),
    ...((snapshot.languageCode ?? existing?.languageCode) !== undefined && {
      languageCode: snapshot.languageCode ?? existing?.languageCode,
    }),
  });
}

export async function mockUncollectChapter(bridgeId: string, seriesId: string, chapterId: string): Promise<void> {
  mockChapterItems.delete(chapterItemKey(bridgeId, seriesId, chapterId));
}

export async function mockSetChapterCollections(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  collectionIds: string[],
): Promise<void> {
  const key = chapterItemKey(bridgeId, seriesId, chapterId);
  const item = mockChapterItems.get(key);
  if (!item) return;
  mockChapterItems.set(key, { ...item, collectionIds: [...collectionIds] });
}

export async function mockGetSeriesCollections(bridgeId: string, seriesId: string): Promise<string[] | null> {
  const key = libKey(bridgeId, seriesId);
  return mockLibrary.has(key) ? [...(mockSeriesCollections.get(key) ?? [])] : null;
}

/** Upsert a history row (used by both a library progress write and a non-library read log). */
function upsertMockHistory(h: MockHist): void {
  mockHistory.set(libKey(h.bridgeId, h.seriesId), h);
}

/**
 * Read-state OVERRIDES, keyed `bridge:series` → chapter id → read. Only what the user changed in
 * this session lives here: a mock series' chapters are generated with deterministic `read` flags
 * (see `mockChapters`), and this map layers on top of them rather than replacing them — so the
 * demo still opens with a plausible half-read series, and marking a chapter read/unread visibly
 * sticks. Mirrors what the real backend persists per library entry.
 */
const mockProgress = new Map<string, Map<string, ChapterProgress>>();

function mockProgressFor(bridgeId: string, seriesId: string): Map<string, ChapterProgress> {
  const key = libKey(bridgeId, seriesId);
  let m = mockProgress.get(key);
  if (!m) mockProgress.set(key, (m = new Map()));
  return m;
}

export async function mockGetChapterProgress(bridgeId: string, seriesId: string): Promise<ChapterProgress[]> {
  return [...mockProgressFor(bridgeId, seriesId).values()].map((p) => ({ ...p }));
}

export async function mockSetChaptersRead(
  bridgeId: string,
  seriesId: string,
  chapters: Chapter[],
  read: boolean,
): Promise<void> {
  const m = mockProgressFor(bridgeId, seriesId);
  for (const c of chapters) {
    m.set(c.id, {
      chapterId: c.id,
      read,
      ...(c.number !== undefined && { number: c.number }),
      ...(c.languageCode !== undefined && { languageCode: c.languageCode }),
    });
  }
}

/** Same rule as `@comical/library`'s `markReadUpTo`: everything at or below the target's chapter
 *  number, within the target's language only, across every scanlation group. Falls back to the
 *  supplied order for chapters with no number (which never sort reliably by date). */
export async function mockMarkReadUpTo(
  bridgeId: string,
  seriesId: string,
  chapters: Chapter[],
  chapterId: string,
): Promise<void> {
  const ordered = [...chapters].sort((a, b) => {
    if (a.number !== undefined && b.number !== undefined) return a.number - b.number;
    if (a.number !== undefined) return -1;
    if (b.number !== undefined) return 1;
    return 0;
  });
  const cut = ordered.findIndex((c) => c.id === chapterId);
  if (cut === -1) return;
  const target = ordered[cut]!;
  const within = ordered.filter((c, i) => {
    if (c.languageCode !== target.languageCode) return false;
    return target.number !== undefined && c.number !== undefined ? c.number <= target.number : i <= cut;
  });
  await mockSetChaptersRead(bridgeId, seriesId, within, true);
}

export async function mockRecordChapterProgress(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  update: { lastPage?: number; pageCount?: number; chapterName?: string },
): Promise<void> {
  // Reaching the last page marks the chapter read, exactly as the host's `setProgress` does — so a
  // chapter finished in the demo reader also shows up read in the chapter list.
  const { lastPage, pageCount } = update;
  if (lastPage !== undefined && pageCount !== undefined && pageCount > 0 && lastPage >= pageCount - 1) {
    const existing = mockProgressFor(bridgeId, seriesId).get(chapterId);
    mockProgressFor(bridgeId, seriesId).set(chapterId, { ...existing, chapterId, read: true });
  }
  const lib = mockLibrary.get(libKey(bridgeId, seriesId));
  upsertMockHistory({
    bridgeId,
    seriesId,
    title: lib?.title ?? mockSeries(seriesId).title,
    thumbnailUrl: lib?.thumbnailUrl ?? coverOf(seriesId),
    chapterId,
    ...(update.chapterName !== undefined && { chapterName: update.chapterName }),
    ...(update.lastPage !== undefined && { lastPage: update.lastPage }),
    ...(update.pageCount !== undefined && { pageCount: update.pageCount }),
    lastReadAt: Date.now(),
  });
}

export async function mockRecordReadingHistory(entry: {
  bridgeId: string;
  seriesId: string;
  title: string;
  thumbnailUrl?: string;
  coverForm?: SeriesEntry['coverForm'];
  readingDirection?: SeriesEntry['readingDirection'];
  chapterId?: string;
  chapterName?: string;
  lastPage?: number;
  pageCount?: number;
}): Promise<void> {
  upsertMockHistory({
    bridgeId: entry.bridgeId,
    seriesId: entry.seriesId,
    title: entry.title,
    thumbnailUrl: entry.thumbnailUrl ?? coverOf(entry.seriesId),
    ...(entry.coverForm !== undefined && { coverForm: entry.coverForm }),
    ...(entry.readingDirection !== undefined && { readingDirection: entry.readingDirection }),
    ...(entry.chapterId !== undefined && { chapterId: entry.chapterId }),
    ...(entry.chapterName !== undefined && { chapterName: entry.chapterName }),
    ...(entry.lastPage !== undefined && { lastPage: entry.lastPage }),
    ...(entry.pageCount !== undefined && { pageCount: entry.pageCount }),
    lastReadAt: Date.now(),
  });
}

export async function mockGetHistory(): Promise<MockHist[]> {
  return [...mockHistory.values()].sort((a, b) => b.lastReadAt - a.lastReadAt);
}

export async function mockRemoveHistoryEntry(bridgeId: string, seriesId: string): Promise<void> {
  const key = libKey(bridgeId, seriesId);
  const row = mockHistory.get(key);
  if (!row) return;
  if (mockLibrary.has(key)) mockHistory.delete(key);
  else mockHistory.set(key, { ...row, hidden: true });
}

export async function mockGetActivity(): Promise<MockActivity[]> {
  return [...mockActivity].sort((a, b) => b.detectedAt - a.detectedAt);
}

export async function mockGetActivityCount(): Promise<number> {
  return mockActivity.filter((a) => !a.read).length;
}

export async function mockMarkActivityRead(bridgeId: string, seriesId: string): Promise<void> {
  mockActivity = mockActivity.map((a) =>
    a.bridgeId === bridgeId && a.seriesId === seriesId ? { ...a, read: true } : a,
  );
}

export async function mockClearActivity(): Promise<void> {
  mockActivity = [];
}

export async function mockClearActivityForEntry(bridgeId: string, seriesId: string): Promise<void> {
  mockActivity = mockActivity.filter((a) => !(a.bridgeId === bridgeId && a.seriesId === seriesId));
}

export async function mockCheckForUpdates(): Promise<{ newChapters: number; partial: boolean }> {
  // Synthesize one fresh "new chapter" so the button visibly does something in the demo.
  const i = mockActivity.length;
  const bridgeId = MOCK_LIB_BRIDGES[i % MOCK_LIB_BRIDGES.length]!;
  const seriesId = `lib-${i % 8}`;
  const w = work(LIBRARY_WORKS[seriesId]!);
  const chapter = w.chapters[w.chapters.length - 1]!;
  mockActivity = [
    {
      bridgeId,
      seriesId,
      chapterId: `${chapterId(seriesId, chapter.number)}-fresh-${i}`,
      title: w.title,
      thumbnailUrl: w.cover,
      chapterName: chapter.name,
      number: chapter.number,
      detectedAt: Date.now(),
      read: false,
    },
    ...mockActivity,
  ];
  return { newChapters: 1, partial: false };
}

// ─── Settings + registries ────────────────────────────────────────────────────
// Minimal, non-throwing stand-ins — Settings isn't a screen mock-data users will heavily
// exercise, so no fake registry catalog or bridge settings forms, just empty/no-op shapes.

export async function mockGetBridgeSummaries(): Promise<BridgeSummary[]> {
  const bridges = await mockGetBridges();
  return bridges.map((b) => {
    // A favorites-capable bridge the user hasn't logged into still has its required credential missing
    // — so `missingRequired` is non-empty and the favorites gate (see useFavoritesAvailability) treats
    // it as unavailable, greying its star and dropping it from the consolidated Favorites page.
    const loggedOut = MOCK_LOGGED_OUT_BRIDGES.has(b.name);
    return {
      info: b,
      settings: [{ type: 'string', key: 'apiKey', label: 'API key', required: true, secret: true }],
      configured: !loggedOut,
      missingRequired: loggedOut ? ['apiKey'] : [],
      secretsSet: loggedOut ? [] : ['apiKey'],
      source: 'local' as const,
    };
  });
}

export async function mockGetBridgeSettings(bridgeId: string): Promise<BridgeSettingsInfo> {
  const bridges = await mockGetBridges();
  const b = bridges.find((b) => b.id === bridgeId) ?? bridges[0]!;
  const info: ApiBridgeInfo = {
    id: b.id,
    name: b.name,
    version: '1.0.0',
    contractVersion: '1',
    languages: ['en'],
    nsfw: b.nsfw,
    capabilities: b.capabilities as ApiBridgeInfo['capabilities'],
    iconUrl: b.thumbnail,
  };
  return {
    info,
    settings: [
      { type: 'string', key: 'apiKey', label: 'API key', description: 'Your personal access token.', required: true, secret: true },
      { type: 'web-login', key: 'session', label: 'Account', description: 'Sign in on the site.', url: 'https://example.com/login', cookies: ['session_id'] },
      { type: 'string', key: 'username', label: 'Username', placeholder: 'you@example.com' },
      { type: 'boolean', key: 'hd', label: 'High quality', description: 'Load full-resolution images.', default: true },
      { type: 'number', key: 'perPage', label: 'Items per page', min: 10, max: 100, default: 20 },
      { type: 'enum', key: 'lang', label: 'Language', options: [{ value: 'en', label: 'English' }, { value: 'ja', label: 'Japanese' }] },
      { type: 'enum', key: 'tags', label: 'Default tags', multiple: true, options: [{ value: 'a', label: 'Action' }, { value: 'r', label: 'Romance' }, { value: 'c', label: 'Comedy' }] },
    ],
    values: { username: 'demo', hd: true, perPage: 20, lang: 'en', tags: ['a'] },
    secretsSet: ['apiKey'],
    missingRequired: ['apiKey'],
    configured: false,
    excludedTags: [],
    excludedTagLabels: {},
    maxContentRating: null,
  };
}

export async function mockPutBridgeSettings(_bridgeId: string, _values: Record<string, SettingValue>): Promise<void> {}
export async function mockUpdateBridge(_bridgeId: string): Promise<void> {}
export async function mockUninstallBridge(_bridgeId: string): Promise<void> {}
export async function mockPutExcludedTags(_bridgeId: string, _tags: { id: string; label: string }[]): Promise<void> {}
export async function mockPutMaxContentRating(_bridgeId: string, _rating: ContentRating | null): Promise<void> {}
export async function mockGetBridgePrefs(bridgeId: string): Promise<BridgePrefs> {
  return { bridgeId, trackersDisabled: false, historyDisabled: false };
}
export async function mockPutBridgePrefs(
  _bridgeId: string,
  _update: { trackersDisabled?: boolean; historyDisabled?: boolean },
): Promise<void> {}

export async function mockGetTrackers(): Promise<TrackerSummary[]> {
  return TRACKER_SERVICES.map((s) => ({
    info: {
      id: s.id,
      name: s.name,
      capabilities: ['library-sync', 'search'],
      iconUrl: MOCK_THUMBS[hash(`tracker-${s.id}`) % MOCK_THUMBS.length]!,
    },
    configured: true,
    missingRequired: [],
    source: 'registry' as const,
  }));
}

export async function mockGetTrackerSettings(trackerId: string): Promise<TrackerSettingsInfo> {
  const service = TRACKER_SERVICES.find((s) => s.id === trackerId);
  return {
    info: { id: trackerId, name: service?.name ?? trackerId, capabilities: ['library-sync', 'search'] },
    settings: [],
    values: {},
    secretsSet: [],
  };
}

export async function mockPutTrackerSettings(_trackerId: string, _values: Record<string, SettingValue>): Promise<void> {}
export async function mockUpdateTracker(_trackerId: string): Promise<void> {}
export async function mockUninstallTracker(_trackerId: string): Promise<void> {}

// ─── Tracker links (per-series, in-memory) ────────────────────────────────────

const mockTrackerLinksByEntry = new Map<string, TrackerLink[]>();

/** Seeds a series' links deterministically the first time its tracker panel is opened, so mock
 *  mode still shows a couple of pre-linked trackers out of the box — the same seeding `mockSeries`
 *  used to do inline, now keyed per bridgeId+seriesId (via `libKey`) instead of just the series id,
 *  since a real link is scoped to one library entry. */
function seedMockTrackerLinks(bridgeId: string, seriesId: string): TrackerLink[] {
  const key = libKey(bridgeId, seriesId);
  let links = mockTrackerLinksByEntry.get(key);
  if (!links) {
    const h = hash(seriesId);
    links = mockTrackerLinks(seriesId, 40 + (h % 160));
    mockTrackerLinksByEntry.set(key, links);
  }
  return links;
}

export async function mockGetTrackerLinks(bridgeId: string, seriesId: string): Promise<TrackerLink[]> {
  return [...seedMockTrackerLinks(bridgeId, seriesId)];
}

export async function mockLinkTracker(bridgeId: string, seriesId: string, trackerId: string, externalId: string): Promise<void> {
  await delay(TRACKER_ACTION_DELAY_MS);
  const links = seedMockTrackerLinks(bridgeId, seriesId).filter((l) => l.trackerId !== trackerId);
  links.push({ trackerId, externalId, chaptersRead: 0 });
  mockTrackerLinksByEntry.set(libKey(bridgeId, seriesId), links);
}

export async function mockUnlinkTracker(bridgeId: string, seriesId: string, trackerId: string): Promise<void> {
  await delay(TRACKER_ACTION_DELAY_MS);
  const links = seedMockTrackerLinks(bridgeId, seriesId).filter((l) => l.trackerId !== trackerId);
  mockTrackerLinksByEntry.set(libKey(bridgeId, seriesId), links);
}

/** Simulates the push-only sync: refreshes `lastSyncAt` and reports the tracker one chapter ahead
 *  of the link's record, which is the "tracker is ahead, local untouched" outcome the panel shows. */
export async function mockSyncTrackerLink(
  bridgeId: string,
  seriesId: string,
  trackerId: string,
): Promise<TrackerLinkSyncResult> {
  await delay(TRACKER_ACTION_DELAY_MS);
  const link = seedMockTrackerLinks(bridgeId, seriesId).find((l) => l.trackerId === trackerId);
  if (!link) return { updated: false, pushed: false, chaptersRead: 0, trackerRead: 0 };
  const local = link.chaptersRead ?? 0;
  link.chaptersRead = local + 1;
  link.lastSyncAt = Date.now();
  return { updated: true, pushed: false, chaptersRead: local, trackerRead: link.chaptersRead };
}

const mockRegistries: SavedRegistry[] = [];

export async function mockGetRegistries(): Promise<SavedRegistry[]> {
  // A COPY, not the live array: add/remove mutate `mockRegistries` in place, so returning the same
  // reference every fetch makes react-query (and React) see "unchanged" data — the Registries
  // screen never re-rendered after an add.
  return [...mockRegistries];
}

export async function mockAddRegistry(url: string, requireSignature?: boolean): Promise<void> {
  mockRegistries.push({ url, name: url, requireSignature: requireSignature ?? false });
}

export async function mockRemoveRegistry(url: string): Promise<void> {
  const i = mockRegistries.findIndex((r) => r.url === url);
  if (i !== -1) mockRegistries.splice(i, 1);
}

export async function mockBrowseRegistryBridges(_url: string): Promise<AvailableBridge[]> {
  return [];
}

export async function mockBrowseRegistryTrackers(_url: string): Promise<AvailableTracker[]> {
  return [];
}

export async function mockInstallRegistryBridge(_registryUrl: string, _bridgeId: string): Promise<void> {}
export async function mockInstallRegistryTracker(_registryUrl: string, _trackerId: string): Promise<void> {}
