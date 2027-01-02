import { describe, expect, test } from 'bun:test';

import { scriptJson, textPageHtml, type TextPageOptions } from '@/components/reader/text-page-html';

const OPTIONS: TextPageOptions = {
  blocks: [{ type: 'paragraph', spans: ['plain'] }],
  page: 0,
  width: 390,
  height: 700,
  marginX: 28,
  marginTop: 40,
  marginBottom: 44,
  font: 'serif',
  fontSize: 18,
  lineHeight: 28,
  vertical: false,
  color: '#16161A',
  background: '#ffffff',
  language: 'en',
};

describe('scriptJson', () => {
  test('round-trips, and never spells an opening angle bracket', () => {
    const value = { text: '</script><img src=x onerror=alert(1)>', lines: 'a\u2028b' };
    const json = scriptJson(value);
    expect(json).not.toContain('<');
    expect(json).not.toContain('\u2028');
    expect(JSON.parse(json)).toEqual(value);
  });
});

describe('textPageHtml', () => {
  test("a chapter's text reaches the page only as data", () => {
    const html = textPageHtml({
      ...OPTIONS,
      blocks: [{ type: 'paragraph', spans: ['</script><script>window.x=1</script>', { text: '<b>', ruby: '<i>' }] }],
    });
    // The two script elements the document itself carries, and no third.
    expect(html.match(/<script/g)?.length).toBe(2);
    expect(html).not.toContain('<b>');
    expect(html).not.toContain('<i>');
  });

  test('a colour or language that is not one is not written into the page', () => {
    const html = textPageHtml({ ...OPTIONS, color: 'red; } body { display: none', language: 'en"><script>' });
    expect(html).toContain('color: transparent');
    expect(html).toContain('<html lang="enscript">');
  });

  test('allows the page no request of its own', () => {
    expect(textPageHtml(OPTIONS)).toContain("default-src 'none'");
  });
});
