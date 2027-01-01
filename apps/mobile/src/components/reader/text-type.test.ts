import { describe, expect, test } from 'bun:test';

import { paperIsDark, paperOf, typeOf } from '@/components/reader/text-type';

const SETTINGS = { textSize: 18, textFace: 'serif', textSpacing: 'normal', textJustify: false } as const;

describe('paperOf', () => {
  test("auto is the app's own light or dark", () => {
    const app = { text: '#111111', background: '#eeeeee' };
    expect(paperOf('auto', 'light', app)).toEqual({ color: '#111111', background: '#eeeeee', dark: false });
    expect(paperOf('auto', 'dark', app).dark).toBe(true);
    expect(paperIsDark('auto', 'dark')).toBe(true);
  });

  test('a paper of its own is the same whatever the app is', () => {
    const app = { text: '#111111', background: '#eeeeee' };
    expect(paperOf('sepia', 'dark', app)).toEqual(paperOf('sepia', 'light', app));
    expect(paperOf('dark', 'light', app).dark).toBe(true);
    expect(paperIsDark('sepia', 'dark')).toBe(false);
  });
});

describe('typeOf', () => {
  test('lines are whole points apart, further for columns', () => {
    const rows = typeOf(SETTINGS, { vertical: false, language: 'en' });
    const columns = typeOf(SETTINGS, { vertical: true, language: 'ja' });
    expect(Number.isInteger(rows.lineHeight)).toBe(true);
    expect(columns.lineHeight).toBeGreaterThan(rows.lineHeight);
    expect(typeOf({ ...SETTINGS, textSpacing: 'loose' }, { vertical: false }).lineHeight).toBeGreaterThan(rows.lineHeight);
  });

  test('Japanese is set in a Japanese face, in rows as in columns', () => {
    expect(typeOf(SETTINGS, { vertical: false, language: 'ja-JP' }).font).toContain('Mincho');
    expect(typeOf({ ...SETTINGS, textFace: 'sans' }, { vertical: true }).font).toContain('Hiragino Sans');
    expect(typeOf(SETTINGS, { vertical: false, language: 'en' }).font).not.toContain('Mincho');
  });
});
