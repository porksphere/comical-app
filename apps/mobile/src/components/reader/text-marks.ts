import type { TextMark, TextPlace } from '@/components/reader/text-chapter-html';
import type { ApiCollectionPassageItem } from '@/data/api';

/** The most of a passage's words, and of a note on one, the library keeps. */
export const PASSAGE_TEXT_MAX = 2000;
export const PASSAGE_NOTE_MAX = 10_000;

/** A passage's range as the library names it: the last part of its id, and of its routes. */
export function rangeOf(from: TextPlace, to: TextPlace): string {
  return `${from.block}.${from.offset}-${to.block}.${to.offset}`;
}

/** The id the library gives a passage, for one shown before the library has answered. */
export function passageId(bridgeId: string, seriesId: string, chapterId: string, range: string): string {
  return ['passage', bridgeId, seriesId, chapterId, range].map(encodeURIComponent).join(':');
}

/** A chapter's saved passages as the document paints them. */
export function marksOf(passages: readonly ApiCollectionPassageItem[]): TextMark[] {
  return passages.map((p) => ({ key: rangeOf(p.from, p.to), from: p.from, to: p.to, text: p.text, note: !!p.note }));
}

/** The note a passage takes from the ones it grew over: each of theirs, in reading order. */
export function notesOf(passages: readonly ApiCollectionPassageItem[]): string | undefined {
  const notes = passages.map((p) => p.note?.trim()).filter((n): n is string => !!n);
  return notes.length ? [...new Set(notes)].join('\n\n').slice(0, PASSAGE_NOTE_MAX) : undefined;
}

export type PassageChange = {
  /** A passage to mark, or one whose note changes. A note left out is kept; an empty one goes. */
  put?: { from: TextPlace; to: TextPlace; text: string; note?: string };
  /** Ranges to unmark. */
  remove: string[];
};

/** A chapter's passages once a change has been made, in reading order: what is shown while the
 *  library is still being told. */
export function applyChange(
  passages: readonly ApiCollectionPassageItem[],
  change: PassageChange,
  of: { bridgeId: string; seriesId: string; chapterId: string; seriesTitle: string; chapterName?: string; now: number },
): ApiCollectionPassageItem[] {
  const gone = new Set(change.remove);
  const kept = passages.filter((p) => !gone.has(rangeOf(p.from, p.to)));
  const { put } = change;
  if (!put) return kept;
  const range = rangeOf(put.from, put.to);
  const existing = kept.find((p) => rangeOf(p.from, p.to) === range);
  const note = put.note ?? existing?.note;
  const chapterName = of.chapterName ?? existing?.chapterName;
  const next: ApiCollectionPassageItem = {
    type: 'passage',
    id: existing?.id ?? passageId(of.bridgeId, of.seriesId, of.chapterId, range),
    bridgeId: of.bridgeId,
    seriesId: of.seriesId,
    chapterId: of.chapterId,
    from: put.from,
    to: put.to,
    collectedAt: existing?.collectedAt ?? of.now,
    collectionIds: existing?.collectionIds ?? [],
    seriesTitle: of.seriesTitle,
    text: put.text,
    ...(chapterName !== undefined && { chapterName }),
    ...(note ? { note } : {}),
  };
  return [...kept.filter((p) => p !== existing), next].sort(
    (a, b) => a.from.block - b.from.block || a.from.offset - b.from.offset,
  );
}
