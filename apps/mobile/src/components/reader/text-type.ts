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

/** Line height as a share of the type size. Columns are set wider apart: the readings beside
 *  their characters sit in that space. */
const SPACING = {
  rows: { tight: 1.35, normal: 1.55, loose: 1.8 },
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
