import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

import { parseTextChapterMessage, textChapterHtml } from '@/components/reader/text-chapter-html';
import type { TextPagerHandle, TextPagerProps } from '@/components/reader/text-pager';

/** How long a chapter is given to be counted before the count is given up on. */
const COUNT_MS = 5000;

/**
 * A chapter of text in a browser: the same document the phones put in a web view, in a frame that
 * can run its script and nothing else. It has no origin of its own, so it can reach neither the
 * app around it nor anything the app has stored. Its pages slide whatever `turn` asks: the curl is
 * drawn from pictures of the pages, which a browser does not give.
 */
export const TextPager = forwardRef<TextPagerHandle, TextPagerProps>(function TextPager(
  { text, start, layout, onReady, onPage, book = null, onTap, onEdge, before = null, after = null, onCross, onSelecting, marks, chrome, onPick, onMarkTap },
  ref,
) {
  const frame = useRef<HTMLIFrameElement>(null);
  const vertical = text.writingMode === 'vertical';
  const [html] = useState(() =>
    textChapterHtml({
      ...layout,
      blocks: text.blocks,
      vertical,
      rtl: vertical,
      language: text.languageCode ?? '',
      start,
      marks,
      chrome,
      around: { before, after },
      book,
      // A browser raises no menu over a selection that the app could add to.
      ownMenu: true,
    }),
  );
  const call = (reader: 'turn' | 'go' | 'set' | 'marks' | 'show' | 'chrome' | 'around' | 'book' | 'count', ...args: unknown[]) =>
    frame.current?.contentWindow?.postMessage({ reader, args }, '*');
  const numbered = useRef(book);
  useEffect(() => {
    if (numbered.current === book) return;
    numbered.current = book;
    call('book', book);
  }, [book]);
  const tokens = useRef(0);
  const counting = useRef(new Map<number, (columns: number | null) => void>());
  const sent = useRef(layout);
  useEffect(() => {
    if (sent.current === layout) return;
    sent.current = layout;
    call('set', layout);
  }, [layout]);

  const beside = useRef({ before, after });
  useEffect(() => {
    const was = beside.current;
    beside.current = { before, after };
    if (before !== was.before) call('around', -1, before);
    if (after !== was.after) call('around', 1, after);
  }, [before, after]);

  const bars = useRef(chrome);
  useEffect(() => {
    if (bars.current === chrome) return;
    bars.current = chrome;
    call('chrome', chrome);
  }, [chrome]);

  const latestMarks = useRef(marks);
  useEffect(() => {
    if (latestMarks.current === marks) return;
    latestMarks.current = marks;
    call('marks', marks);
  }, [marks]);

  useImperativeHandle(
    ref,
    () => ({
      turn: (step) => call('turn', step),
      goTo: (page, animated = false) => call('go', page, animated),
      goToPlace: (place) => call('show', place),
      count: (blocks) =>
        new Promise<number | null>((resolve) => {
          if (!frame.current?.contentWindow) return resolve(null);
          const token = ++tokens.current;
          const done = (columns: number | null) => {
            if (!counting.current.delete(token)) return;
            resolve(columns);
          };
          counting.current.set(token, done);
          setTimeout(() => done(null), COUNT_MS);
          call('count', token, blocks);
        }),
    }),
    [],
  );

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const message = parseTextChapterMessage(e.data);
      if (!message) return;
      if (message.type === 'ready') {
        // Marked since the document was built: it opened with the marks of then.
        call('marks', latestMarks.current);
        call('book', numbered.current);
        onReady({ page: message.page, pages: message.pages, columns: message.columns, stamp: message.stamp });
      } else if (message.type === 'page') onPage({ page: message.page, pages: message.pages, columns: message.columns, stamp: message.stamp });
      else if (message.type === 'counted') counting.current.get(message.token)?.(message.stamp === sent.current.stamp ? message.columns : null);
      else if (message.type === 'tap') onTap();
      else if (message.type === 'edge') onEdge(message.step);
      else if (message.type === 'cross') onCross(message.step);
      else if (message.type === 'selecting') onSelecting(message.on);
      else if (message.type === 'picked') {
        const { type: _type, ...pick } = message;
        onPick(pick);
      } else if (message.type === 'mark') {
        const { type: _type, ...tap } = message;
        const at = frame.current?.getBoundingClientRect();
        onMarkTap({ ...tap, x: tap.x + (at?.left ?? 0), y: tap.y + (at?.top ?? 0) });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onReady, onPage, onTap, onEdge, onCross, onSelecting, onPick, onMarkTap]);

  return (
    <iframe
      ref={frame}
      data-testid="text-pager.page"
      title="Chapter"
      sandbox="allow-scripts"
      srcDoc={html}
      style={{ border: 0, width: '100%', height: '100%', display: 'block', background: layout.background }}
    />
  );
});
