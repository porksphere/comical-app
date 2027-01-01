import { describe, expect, test } from 'bun:test';

import { paperIsDark, paperOf, sideMargin, typeOf } from '@/components/reader/text-type';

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

describe('sideMargin', () => {
  test('is a share of the width, within its least and its most', () => {
    expect(sideMargin({ width: 320, height: 640, left: 0, right: 0 })).toBe(29);
    expect(sideMargin({ width: 300, height: 640, left: 0, right: 0 })).toBe(28);
    expect(sideMargin({ width: 466, height: 668, left: 0, right: 0 })).toBe(42);
    expect(sideMargin({ width: 1200, height: 800, left: 0, right: 0 })).toBe(60);
  });

  test('holds a cutout at the side of a screen lying on its side, and is not added to it', () => {
    expect(sideMargin({ width: 852, height: 393, left: 59, right: 59 })).toBe(60);
    expect(sideMargin({ width: 600, height: 340, left: 59, right: 0 })).toBe(59);
  });

  test('gives way to no more of an inset than a cutout takes', () => {
    expect(sideMargin({ width: 949, height: 668, left: 84, right: 84 })).toBe(60);
  });

  test('clears a camera in the long edge of a screen standing upright, and no more', () => {
    expect(sideMargin({ width: 466, height: 668, left: 84, right: 84 })).toBe(45);
    expect(sideMargin({ width: 466, height: 668, left: 0, right: 84 })).toBe(45);
    expect(sideMargin({ width: 390, height: 844, left: 0, right: 0 })).toBe(35);
    expect(sideMargin({ width: 700, height: 900, left: 84, right: 84 })).toBe(60);
  });
});
