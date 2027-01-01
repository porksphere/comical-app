import type { ReaderSettings, TextPaper } from '@/hooks/use-reader-settings';

/** A page of prose's ink and paper, and whether the paper is a dark one: what the bars over it
 *  and the status bar are coloured against. */
export type Paper = { color: string; background: string; dark: boolean };

const PAPERS: Record<Exclude<TextPaper, 'auto'>, Paper> = {
  light: { color: '#1C1C1E', background: '#FFFFFF', dark: false },
  sepia: { color: '#3B2F22', background: '#F4ECD8', dark: false },
  dark: { color: '#E5E5EA', background: '#000000', dark: true },
};

/** `app`: the app's own text and background, which `auto` reads on. */
export function paperOf(paper: TextPaper, scheme: 'light' | 'dark', app: { text: string; background: string }): Paper {
  if (paper !== 'auto') return PAPERS[paper];
  return { color: app.text, background: app.background, dark: scheme === 'dark' };
}

export function paperIsDark(paper: TextPaper, scheme: 'light' | 'dark'): boolean {
  return paper === 'auto' ? scheme === 'dark' : PAPERS[paper].dark;
}

// The system's own faces, by name where a platform has no generic for them. Nothing is bundled.
const FACES = {
  rows: {
    serif: "ui-serif, 'New York', Georgia, 'Noto Serif', serif",
    sans: "system-ui, -apple-system, Roboto, 'Noto Sans', sans-serif",
  },
  // Japanese, in rows or columns: the generic families fall to a Chinese face on some systems.
  japanese: {
    serif: "'Hiragino Mincho ProN', 'Noto Serif CJK JP', 'Noto Serif JP', serif",
    sans: "'Hiragino Sans', 'Noto Sans CJK JP', 'Noto Sans JP', sans-serif",
  },
} as const;

/** A page's side margin: a share of the screen's width, within these. */
const MARGIN_X = { share: 0.09, min: 28, max: 60 } as const;
/** The most of a screen's side inset the margin gives way to: lying on its side, and upright. */
const SIDE_INSET_MAX = { across: 60, upright: 45 } as const;

/**
 * The room kept at either side of a page. The screen's own side insets are room the margin
 * already is, not room besides it, and are heeded only so far. An inset wider than any cutout is a
 * bar the system draws there, which goes when the reader's own bars do, and a page set around it
 * would be set around nothing. An upright screen with an inset at its side is a folded one with
 * its camera in the long edge: the inset the system keeps around that is near twice what the
 * camera takes, and a margin three points narrower than this one ran its lines under it.
 */
export function sideMargin({ width, height, left, right }: { width: number; height: number; left: number; right: number }): number {
  const own = Math.max(MARGIN_X.min, Math.min(MARGIN_X.max, Math.round(width * MARGIN_X.share)));
  return Math.max(own, Math.min(width > height ? SIDE_INSET_MAX.across : SIDE_INSET_MAX.upright, Math.max(left, right)));
}

/** Line height as a share of the type size. Columns are set wider apart: the readings beside
 *  their characters sit in that space. */
const SPACING = {
  rows: { tight: 1.3, normal: 1.45, loose: 1.7 },
  columns: { tight: 1.65, normal: 1.9, loose: 2.15 },
} as const;

/** The type a chapter is set in, from the reader's settings and how the chapter is written. */
export function typeOf(
  settings: Pick<ReaderSettings, 'textSize' | 'textFace' | 'textSpacing' | 'textJustify'>,
  { vertical, language }: { vertical: boolean; language?: string },
): { font: string; fontSize: number; lineHeight: number; justify: boolean } {
  const japanese = vertical || !!language?.toLowerCase().startsWith('ja');
  return {
    font: FACES[japanese ? 'japanese' : 'rows'][settings.textFace],
    fontSize: settings.textSize,
    lineHeight: Math.round(settings.textSize * SPACING[vertical ? 'columns' : 'rows'][settings.textSpacing]),
    justify: settings.textJustify,
  };
}
