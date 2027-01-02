import type { Chapter, ChapterProgress } from '@/data/types';

// Logical chapters (scanlator grouping) — ported from comical-web's mature
// implementation (`comical-web/client/app.ts`), and mirrored server-side by
// `@comical/library`'s logical-chapter keying so read-state stays consistent.
//
// Sites with multiple scanlation groups return one Chapter per group, so a chapter
// number can appear several times. We collapse copies that share the same
// (number, language) into one "logical chapter" and derive reading order from the
// numeric `number` — NOT the array order or `date` (publish time), neither of which
// a bridge promises tracks reading order: same-day batch drops, backfills/re-scans,
// and bonus chapters uploaded out of order all disagree with the real sequence.
// Everything that needs "what comes next" / "where do I start" must go through here
// rather than indexing the raw array, so it can't silently assume a layout the
// bridge never guaranteed. We rely on the bridge/server to supply numeric `number`;
// we deliberately do not parse it out of the display name.

/** One logical chapter: every scanlator/language copy of the same chapter number,
 *  ordered freshest-first within `versions`. */
export interface ChapterGroup {
  key: string;
  number?: number;
  languageCode?: string;
  /** Representative display name (from the default/freshest version). */
  name: string;
  versions: Chapter[];
}

/** Same logical-chapter key as the library: copies sharing (number, language)
 *  collapse; numberless chapters (oneshots/extras) stand alone, keyed by id so they
 *  never wrongly merge. */
export function chapterLogicalKey(c: Chapter): string {
  return c.number !== undefined ? `n:${c.number}:${c.languageCode ?? ''}` : `i:${c.id}`;
}

/**
 * Overlay the library's persisted read state onto a bridge's chapter list.
 *
 * Chapters arrive from the bridge with no idea whether they've been read (`Chapter.read` is only
 * ever populated by mock data, which seeds a plausible half-read series); the truth lives in the
 * local library as `ChapterProgress` rows and is fetched separately. This merges the two.
 *
 * Matching is by chapter id first, then by LOGICAL chapter — a progress row recorded against the
 * Scanline copy of chapter 12 also marks the MangaDweebs copy read, which is what makes the
 * read/unread filter and the dimmed row agree with the unread counts the host derives the same way
 * (`@comical/library`'s `logicalChapterKey`). A chapter no row mentions keeps whatever flag it came
 * with, so this never *un*-reads mock data.
 */
export function applyReadState(chapters: Chapter[], progress: ChapterProgress[]): Chapter[] {
  if (progress.length === 0) return chapters;
  const byId = new Map<string, boolean>();
  const byLogical = new Map<string, boolean>();
  for (const p of progress) {
    byId.set(p.chapterId, p.read);
    // Same key shape as `chapterLogicalKey`, built from the row's own (number, language).
    byLogical.set(p.number !== undefined ? `n:${p.number}:${p.languageCode ?? ''}` : `i:${p.chapterId}`, p.read);
  }
  return chapters.map((c) => {
    const read = byId.get(c.id) ?? byLogical.get(chapterLogicalKey(c));
    return read === undefined || read === c.read ? c : { ...c, read };
  });
}

/** Collapse a chapter list into logical-chapter groups, ordered for reading
 *  (ascending number, numberless last). */
export function groupChapters(chapters: Chapter[]): ChapterGroup[] {
  const byKey = new Map<string, ChapterGroup>();
  for (const ch of chapters) {
    const key = chapterLogicalKey(ch);
    let g = byKey.get(key);
    if (!g) {
      g = { key, number: ch.number, languageCode: ch.languageCode, name: ch.name, versions: [] };
      byKey.set(key, g);
    }
    g.versions.push(ch);
  }
  // Within a group, newest first (date desc) then by group name, so the default copy is the freshest.
  for (const g of byKey.values()) {
    g.versions.sort((a, b) => (b.date ?? 0) - (a.date ?? 0) || (a.group ?? '').localeCompare(b.group ?? ''));
    g.name = g.versions[0]!.name;
  }
  return [...byKey.values()].sort((a, b) => {
    if (a.number !== undefined && b.number !== undefined) return a.number - b.number;
    if (a.number !== undefined) return -1; // numbered before numberless
    if (b.number !== undefined) return 1;
    return 0; // both numberless: stable (insertion order)
  });
}

/**
 * Pick the copy of a group to open: the preferred scanlation group's, falling back to the first
 * (freshest). A copy in `kept` (the ids of fully downloaded chapters) goes before either: the row
 * says the chapter is downloaded if ANY copy is, so opening another one was a chapter marked as
 * kept that needed the network, and failed without it.
 */
export function pickVersion(group: ChapterGroup, prefGroupName?: string, kept?: ReadonlySet<string>): Chapter {
  const preferred = group.versions.find((v) => v.group === prefGroupName);
  if (kept?.size && !(preferred && kept.has(preferred.id))) {
    const onDisk = group.versions.find((v) => kept.has(v.id));
    if (onDisk) return onDisk;
  }
  return preferred ?? group.versions[0]!;
}

/** The downloaded copy of the logical chapter `chapterId` belongs to, when that copy is another one. */
export function keptCopy(chapters: Chapter[], chapterId: string, kept: ReadonlySet<string>): Chapter | null {
  if (kept.size === 0 || kept.has(chapterId)) return null;
  const chapter = chapters.find((c) => c.id === chapterId);
  if (!chapter) return null;
  const logical = chapterLogicalKey(chapter);
  return chapters.find((c) => kept.has(c.id) && chapterLogicalKey(c) === logical) ?? null;
}

/** The next (`delta` +1) or previous (`delta` -1) logical chapter to read, relative
 *  to `current`. Stays in the current chapter's language lane and, within the target,
 *  prefers the same scanlation group (falling back to the freshest copy) so a
 *  multi-scanlator series reads like one continuous run instead of cycling through
 *  every group. Returns null past either end. Order-independent — does NOT assume the
 *  array is newest- or oldest-first. */
export function getAdjacentChapter(
  chapters: Chapter[],
  current: Chapter,
  delta: 1 | -1,
  prefGroupName?: string,
  kept?: ReadonlySet<string>,
): Chapter | null {
  const groups = groupChapters(chapters);
  const lane = groups.filter((g) => g.languageCode === current.languageCode);
  const idx = lane.findIndex((g) => g.key === chapterLogicalKey(current));
  if (idx !== -1) {
    const target = lane[idx + delta];
    return target ? pickVersion(target, current.group ?? prefGroupName, kept) : null;
  }
  // Fallback for a chapter that isn't in the grouped list (e.g. a synthetic/direct read): step flat.
  const ordered = groups.flatMap((g) => g.versions);
  const flat = ordered.findIndex((c) => c.id === current.id);
  return flat === -1 ? null : (ordered[flat + delta] ?? null);
}

/** The chapters as the reader is walked through them from `current`: one of each, in the language
 *  being read, and of those the copy `getAdjacentChapter` would step to (the chapter being read
 *  itself, where it is one of them). Without a chapter being read, every language's. */
export function chaptersAsRead(
  chapters: Chapter[],
  current: Chapter | null,
  prefGroupName?: string,
  kept?: ReadonlySet<string>,
): Chapter[] {
  const groups = groupChapters(chapters);
  const lane = current ? groups.filter((g) => g.languageCode === current.languageCode) : groups;
  const prefer = current?.group ?? prefGroupName;
  return lane.map((g) => (current && g.versions.some((v) => v.id === current.id) ? current : pickVersion(g, prefer, kept)));
}

/** The first chapter to read (start of reading order), preferring the given
 *  scanlation group's copy, or null if there are none. */
export function firstChapterInReadingOrder(
  chapters: Chapter[],
  prefGroupName?: string,
  kept?: ReadonlySet<string>,
): Chapter | null {
  const first = groupChapters(chapters)[0];
  return first ? pickVersion(first, prefGroupName, kept) : null;
}
