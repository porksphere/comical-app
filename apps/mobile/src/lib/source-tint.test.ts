import { describe, expect, test } from 'bun:test';

import { sourceTint } from './source-tint';

describe('sourceTint', () => {
  test('lays the share of the tint over a hex ground', () => {
    expect(sourceTint('rgb(200,100,0)', '#000000', 0.25)).toBe('rgb(50,25,0)');
  });

  test('reads an rgba tint and a light ground', () => {
    expect(sourceTint('rgba(0,0,0,0.3)', '#ffffff', 0.5)).toBe('rgb(128,128,128)');
  });

  test('keeps the ground when the tint is missing or unreadable', () => {
    expect(sourceTint(undefined, '#212225', 0.24)).toBe('#212225');
    expect(sourceTint('hsl(10 50% 50%)', '#212225', 0.24)).toBe('#212225');
  });
});
