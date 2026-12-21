import { describe, expect, test } from 'bun:test';

import { sourceTint } from './source-tint';

describe('sourceTint', () => {
  test('takes the hue of the more colourful tone, at the card lightness', () => {
    // A dark, muddy foot under a bright orange top: the orange names the card.
    expect(sourceTint(['rgb(240,110,60)', 'rgb(40,30,28)'], 'dark')).toBe('hsl(17, 45%, 17%)');
  });

  test('a bright tone and a dark one of the same hue give the same card', () => {
    const bright = sourceTint(['rgb(230,80,80)'], 'dark');
    const dark = sourceTint(['rgb(90,20,20)'], 'dark');
    expect(bright).toBe(dark);
  });

  test('keeps a gentle saturation as it is, under the cap', () => {
    expect(sourceTint(['rgb(120,100,160)'], 'dark')).toBe('hsl(260, 24%, 17%)');
  });

  test('a light card for the light scheme', () => {
    expect(sourceTint(['#3478F6'], 'light')).toBe('hsl(219, 60%, 90%)');
  });

  test('greys, whites and blacks name no hue, so the card is the plain surface', () => {
    expect(sourceTint(['rgb(250,250,250)', 'rgb(20,20,22)'], 'dark')).toBeUndefined();
    expect(sourceTint(['rgb(128,120,124)'], 'light')).toBeUndefined();
  });

  test('nothing to read is no tint', () => {
    expect(sourceTint([undefined, 'hsl(10 50% 50%)'], 'dark')).toBeUndefined();
    expect(sourceTint([], 'dark')).toBeUndefined();
  });
});
