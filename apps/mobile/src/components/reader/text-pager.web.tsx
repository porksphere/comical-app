import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

import { parseTextChapterMessage, textChapterHtml } from '@/components/reader/text-chapter-html';
import type { TextPagerHandle, TextPagerProps } from '@/components/reader/text-pager';

/**
 * A chapter of text in a browser: the same document the phones put in a web view, in a frame that
 * can run its script and nothing else. It has no origin of its own, so it can reach neither the
 * app around it nor anything the app has stored. Its pages slide whatever `turn` asks: the curl is
 * drawn from pictures of the pages, which a browser does not give.
 */
export const TextPager = forwardRef<TextPagerHandle, TextPagerProps>(function TextPager(
  { text, start, layout, onReady, onPage, onTap, onEdge, onSelecting },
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
    }),
  );
  const call = (reader: 'turn' | 'go' | 'set', ...args: unknown[]) =>
    frame.current?.contentWindow?.postMessage({ reader, args }, '*');
  const sent = useRef(layout);
  useEffect(() => {
    if (sent.current === layout) return;
    sent.current = layout;
    call('set', layout);
  }, [layout]);

  useImperativeHandle(
    ref,
    () => ({
      turn: (step) => call('turn', step),
      goTo: (page, animated = false) => call('go', page, animated),
    }),
    [],
  );

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const message = parseTextChapterMessage(e.data);
      if (!message) return;
      if (message.type === 'ready') onReady({ page: message.page, pages: message.pages });
      else if (message.type === 'page') onPage({ page: message.page, pages: message.pages });
      else if (message.type === 'tap') onTap();
      else if (message.type === 'edge') onEdge(message.step);
      else if (message.type === 'selecting') onSelecting(message.on);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onReady, onPage, onTap, onEdge, onSelecting]);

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
