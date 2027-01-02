import { beforeEach, describe, expect, test } from 'bun:test';

import { bookCounts, bookPlace, forgetBookCounts, nextToCount } from './book-pages';

beforeEach(forgetBookCounts);

describe('bookPlace', () => {
  test('is nothing until every chapter of the book is counted', () => {
    const counts = new Map([
      ['a', 3],
      ['b', 5],
    ]);
    expect(bookPlace(['a', 'b', 'c'], 'b', counts)).toBeNull();
  });

  test('is the pages before the chapter, and the pages of the book', () => {
    const counts = new Map([
      ['a', 3],
      ['b', 5],
      ['c', 2],
    ]);
    expect(bookPlace(['a', 'b', 'c'], 'a', counts)).toEqual({ start: 0, total: 10 });
    expect(bookPlace(['a', 'b', 'c'], 'c', counts)).toEqual({ start: 8, total: 10 });
  });

  test('is nothing for a chapter the book does not hold', () => {
    expect(bookPlace(['a'], 'z', new Map([['a', 1]]))).toBeNull();
  });
});

describe('nextToCount', () => {
  test('goes out from the chapter being read, forward first', () => {
    const counts = new Map([['c', 4]]);
    const order: string[] = [];
    for (let next = nextToCount(['a', 'b', 'c', 'd', 'e'], 'c', counts); next; next = nextToCount(['a', 'b', 'c', 'd', 'e'], 'c', counts)) {
      order.push(next);
      counts.set(next, 1);
    }
    expect(order).toEqual(['d', 'b', 'e', 'a']);
  });
});

describe('bookCounts', () => {
  test('keeps a count for the layout it was made on, and for no other', () => {
    bookCounts('book', 'narrow').set('a', 7);
    expect(bookCounts('book', 'narrow').get('a')).toBe(7);
    expect(bookCounts('book', 'wide').get('a')).toBeUndefined();
    expect(bookCounts('other', 'narrow').get('a')).toBeUndefined();
  });
});
