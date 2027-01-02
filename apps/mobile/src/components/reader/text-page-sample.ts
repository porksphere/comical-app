import type { TextBlock, TextSpan } from '@comical/contract';

import { CAT, LOOMINGS } from '@/data/mock-prose';

/**
 * Two chapters to try a text page with, from the demo catalogue's prose: one set left to right,
 * one a Japanese text with readings beside its harder characters, for vertical setting. Each
 * repeats its paragraphs to a chapter's length.
 */
function chapter(heading: string, paragraphs: TextSpan[][], times: number): TextBlock[] {
  const blocks: TextBlock[] = [{ type: 'heading', spans: [heading] }];
  for (let i = 0; i < times; i++) for (const spans of paragraphs) blocks.push({ type: 'paragraph', spans });
  return blocks;
}

export const SAMPLE_CHAPTER = {
  latin: chapter('Loomings', LOOMINGS.map((p) => [p]), 6),
  vertical: chapter('一', CAT, 12),
};
