import { describe, expect, test } from 'bun:test';

import {
  parseTextChapterMessage,
  readerCall,
  startPage,
  textChapterHtml,
  type TextChapterOptions,
} from '@/components/reader/text-chapter-html';

const OPTIONS: TextChapterOptions = {
  blocks: [{ type: 'paragraph', spans: ['plain'] }],
  vertical: false,
  rtl: false,
  language: 'en',
  start: { page: 0 },
  width: 390,
  height: 700,
  marginX: 28,
  marginTop: 40,
  marginBottom: 44,
  perView: 1,
  folios: true,
  title: 'Loomings',
  font: 'serif',
  fontSize: 18,
  lineHeight: 28,
  justify: false,
  color: '#16161A',
  background: '#ffffff',
  tapTurns: true,
  turnMs: 260,
  stamp: 'narrow',
};

describe('textChapterHtml', () => {
  test("a chapter's text reaches the document only as data", () => {
    const html = textChapterHtml({
      ...OPTIONS,
      blocks: [{ type: 'paragraph', spans: ['</script><script>window.x=1</script>', { text: '<b>', ruby: '<i>' }] }],
    });
    // The two script elements the document itself carries, and no third.
    expect(html.match(/<script/g)?.length).toBe(2);
    expect(html).not.toContain('<b>');
    expect(html).not.toContain('<i>');
  });

  test('the document may ask for nothing from anywhere', () => {
    expect(textChapterHtml(OPTIONS)).toContain(`default-src 'none'`);
  });

  test('a colour that is not one is not written into the style', () => {
    const html = textChapterHtml({ ...OPTIONS, color: 'red; } body { display: none', background: '#000' });
    expect(html).not.toContain('display: none');
    expect(html).toContain('color: transparent; background: #000;');
  });

  test('a language tag is kept to what a tag is spelled with', () => {
    expect(textChapterHtml({ ...OPTIONS, language: 'ja"><script>' })).toContain('<html lang="jascript">');
  });
});

describe("a page's folios", () => {
  test("carries the chapter's name as data, never as markup", () => {
    const html = textChapterHtml({ ...OPTIONS, title: '</script><img src=x onerror=alert(1)>' });
    expect(html).not.toContain('<img src=x');
    expect(html.match(/<\/script>/g)?.length).toBe(2);
  });
});

describe('opening at a point of the text', () => {
  test('the document is told the point, and finds its page once it is laid out', () => {
    const html = textChapterHtml({ ...OPTIONS, start: { place: { block: 2, offset: 40 } } });
    expect(html.includes('"start":{"place":{"block":2,"offset":40}}')).toBe(true);
    expect(html.includes('s.place ? pageOf(s.place)')).toBe(true);
  });
});

describe('startPage', () => {
  test('a page is the same page while the chapter comes to as many', () => {
    expect(startPage({ page: 7, of: 10 }, 10)).toBe(7);
    expect(startPage({ page: 7 }, 10)).toBe(7);
  });

  test('laid out to another count, it is as far through', () => {
    expect(startPage({ page: 7, of: 10 }, 20)).toBe(14);
    expect(startPage({ page: 7, of: 10 }, 5)).toBe(3);
    expect(startPage({ page: 0, of: 10 }, 33)).toBe(0);
  });

  test('never past either end', () => {
    expect(startPage({ page: 40 }, 10)).toBe(9);
    expect(startPage({ page: 9, of: 10 }, 1)).toBe(0);
    expect(startPage('last', 12)).toBe(11);
  });
});

describe('the pages beside a chapter', () => {
  test('a chapter says which neighbours it holds', () => {
    expect(parseTextChapterMessage({ type: 'page', page: 3, pages: 4, before: true, after: 1 })).toMatchObject({
      before: true,
      after: false,
    });
  });

  test('landing on one is a crossing, one way or the other', () => {
    expect(parseTextChapterMessage('{"type":"cross","step":1}')).toEqual({ type: 'cross', step: 1 });
    expect(parseTextChapterMessage('{"type":"cross","step":-1}')).toEqual({ type: 'cross', step: -1 });
    expect(parseTextChapterMessage('{"type":"cross","step":2}')).toBeNull();
  });

  test('one is drawn as a page before the first or after the last, and no further', () => {
    expect(parseTextChapterMessage({ type: 'drawn', token: 1, page: -1, pages: 4 })).toMatchObject({ page: -1 });
    expect(parseTextChapterMessage({ type: 'drawn', token: 1, page: 4, pages: 4 })).toMatchObject({ page: 4 });
    expect(parseTextChapterMessage({ type: 'drawn', token: 1, page: 5, pages: 4 })).toBeNull();
    expect(parseTextChapterMessage({ type: 'drawn', token: 1, page: -2, pages: 4 })).toBeNull();
    expect(parseTextChapterMessage({ type: 'page', page: 4, pages: 4 })).toBeNull();
  });

  test('a neighbour is carried into the document as data', () => {
    const html = textChapterHtml({ ...OPTIONS, around: { after: { blocks: [], title: '</script><img src=x>' } } });
    expect(html).not.toContain('<img src=x');
  });
});

describe('a count of pages', () => {
  test('says the pages a turn turns and the pages a book counts, and the layout they were counted on', () => {
    expect(parseTextChapterMessage({ type: 'page', page: 1, pages: 4, columns: 7, stamp: 'wide' })).toMatchObject({
      pages: 4,
      columns: 7,
      stamp: 'wide',
    });
    // Fewer pages than turns is no count at all: each turn shows at least one.
    expect(parseTextChapterMessage({ type: 'page', page: 1, pages: 4, columns: 2 })).toMatchObject({ columns: 4 });
  });

  test('of another chapter comes back under the token it was asked with', () => {
    expect(parseTextChapterMessage('{"type":"counted","token":3,"columns":12,"stamp":"wide"}')).toEqual({
      type: 'counted',
      token: 3,
      columns: 12,
      stamp: 'wide',
    });
    expect(parseTextChapterMessage({ type: 'counted', token: 3, columns: 0 })).toBeNull();
    expect(parseTextChapterMessage({ type: 'counted', columns: 4 })).toBeNull();
  });

  test('where a chapter lies in its book is carried into the document as it opens', () => {
    expect(textChapterHtml({ ...OPTIONS, book: { start: 40, total: 310 } })).toContain('"book":{"start":40,"total":310}');
  });
});

describe('parseTextChapterMessage', () => {
  test('reads what the document sends, as text or as it was', () => {
    expect(parseTextChapterMessage('{"type":"ready","page":2,"pages":9,"painted":31}')).toEqual({
      type: 'ready',
      page: 2,
      pages: 9,
      columns: 9,
      stamp: '',
      before: false,
      after: false,
      painted: 31,
    });
    expect(parseTextChapterMessage({ type: 'page', page: 0, pages: 1 })).toEqual({
      type: 'page',
      page: 0,
      pages: 1,
      columns: 1,
      stamp: '',
      before: false,
      after: false,
      painted: 0,
    });
    expect(parseTextChapterMessage('{"type":"tap","zone":"center"}')).toEqual({ type: 'tap', zone: 'center' });
    expect(parseTextChapterMessage('{"type":"edge","step":-1}')).toEqual({ type: 'edge', step: -1 });
    expect(parseTextChapterMessage('{"type":"selecting","on":true}')).toEqual({ type: 'selecting', on: true });
    expect(parseTextChapterMessage('{"type":"drawn","token":4,"page":1,"pages":9}')).toEqual({
      type: 'drawn',
      token: 4,
      page: 1,
      pages: 9,
    });
    expect(
      parseTextChapterMessage('{"type":"picked","key":"note","from":{"block":1,"offset":4},"to":{"block":2,"offset":9},"text":"some words","absorbed":["1.6-1.9",3]}'),
    ).toEqual({
      type: 'picked',
      key: 'note',
      from: { block: 1, offset: 4 },
      to: { block: 2, offset: 9 },
      text: 'some words',
      absorbed: ['1.6-1.9'],
    });
    expect(parseTextChapterMessage('{"type":"mark","key":"1.4-2.9","x":10.5,"y":20,"width":80,"height":18}')).toEqual({
      type: 'mark',
      key: '1.4-2.9',
      x: 10.5,
      y: 20,
      width: 80,
      height: 18,
    });
  });

  test('anything else is nothing', () => {
    for (const data of [
      'not json',
      '"text"',
      'null',
      '{"type":"page","page":9,"pages":9}',
      '{"type":"drawn","page":1,"pages":9}',
      '{"type":"page","page":-1,"pages":9}',
      '{"type":"page","page":1.5,"pages":9}',
      '{"type":"ready","page":0,"pages":0}',
      '{"type":"tap","zone":"top"}',
      '{"type":"edge","step":2}',
      '{"type":"selecting","on":"yes"}',
      '{"type":"picked","key":"copy","from":{"block":1,"offset":4},"to":{"block":2,"offset":9},"text":"w"}',
      '{"type":"picked","key":"highlight","from":{"block":1,"offset":4},"to":{"block":1,"offset":4},"text":"w"}',
      '{"type":"picked","key":"highlight","from":{"block":2,"offset":0},"to":{"block":1,"offset":4},"text":"w"}',
      '{"type":"picked","key":"highlight","from":{"block":1,"offset":4},"to":{"block":2,"offset":9},"text":""}',
      '{"type":"picked","key":"highlight","from":{"block":1},"to":{"block":2,"offset":9},"text":"w"}',
      '{"type":"mark","key":"1.4-2.9","x":10,"y":20,"width":80}',
      '{"type":"mark","x":10,"y":20,"width":80,"height":18}',
      '{"type":"other"}',
      42,
      undefined,
    ]) {
      expect(parseTextChapterMessage(data)).toBeNull();
    }
  });
});

describe('readerCall', () => {
  test('passes its arguments as data', () => {
    expect(readerCall('go', 3, true)).toBe('window.reader && window.reader.go(3, true); true;');
    expect(readerCall('set', { font: '</script>' })).not.toContain('<');
  });
});
