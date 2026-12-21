/**
 * What a Downloads row opens: the reader on the chapter that is on disk, by its own id. Opened by
 * id, never through the series' resume, it can't land on a chapter that needs the network.
 */
import { describe, expect, test } from 'bun:test';

import type { HistoryEntry } from '@/data/types';
import { downloadedReadParams } from './series-links';

const SERIES = { bridgeId: 'b', seriesId: 's', title: 'A Series', thumbnailUrl: 'https://img.test/c (1).jpg' };
const left = (over: Partial<HistoryEntry>) => ({ bridgeId: 'b', seriesId: 's', title: 'A Series', ...over }) as HistoryEntry;

describe('downloadedReadParams', () => {
  test('a chapter opens in the reader from its first page', () => {
    expect(downloadedReadParams(SERIES, { chapterId: 'c5', chapterName: 'Chapter 5' }, 'Source (Demo)')).toEqual({
      id: 's',
      title: 'A Series',
      bridge: 'Source%20%28Demo%29',
      bridgeId: 'b',
      cover: 'https%3A%2F%2Fimg.test%2Fc%20%281%29.jpg',
      reader: '1',
      start: '0',
      picked: '1',
      chapterId: 'c5',
      chapterName: 'Chapter 5',
    });
  });

  test('the chapter last read opens where it was left; any other from its start', () => {
    const history = left({ chapterId: 'c5', lastPage: 12 });
    expect(downloadedReadParams(SERIES, { chapterId: 'c5' }, 'Source', history).start).toBe('12');
    expect(downloadedReadParams(SERIES, { chapterId: 'c6' }, 'Source', history).start).toBe('0');
    expect(downloadedReadParams(SERIES, { chapterId: 'c5' }, 'Source', left({ chapterId: 'c5' })).start).toBe('0');
  });

  test("a direct series' download opens as direct, with no chapter", () => {
    const params = downloadedReadParams(SERIES, { chapterId: '__direct__', chapterName: 'All pages' }, 'Source', left({ lastPage: 3 }));
    expect(params).toMatchObject({ direct: '1', start: '3', reader: '1' });
    expect(params.chapterId).toBeUndefined();
    expect(params.chapterName).toBeUndefined();
  });
});
