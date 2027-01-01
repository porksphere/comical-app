import type { ChapterText } from '@comical/contract';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

import {
  parseTextChapterMessage,
  readerCall,
  textChapterHtml,
  type TextChapterLayout,
  type TextStart,
} from '@/components/reader/text-chapter-html';

import { SelectionMenuView } from '../../../modules/selection-menu';

/** The colour the system marks a selection in. The web view would otherwise take the tab bar's
 *  tint, which on a dark bar is white: a selection nobody can see on a light page. */
const SELECTION_TINT = '#007AFF';

export type TextPagerHandle = {
  /** A page forward or back, as a tap at the side turns it. Past either end it is `onEdge`. */
  turn: (step: 1 | -1) => void;
  goTo: (page: number, animated?: boolean) => void;
};

export type TextPagerProps = {
  text: ChapterText;
  /** Read once, when the chapter is first laid out. */
  start: TextStart;
  layout: TextChapterLayout;
  /** Laid out, and first drawn: where it opened, and how many pages the chapter came to. */
  onReady: (at: { page: number; pages: number }) => void;
  /** Now at another page, or laid out anew to another count. */
  onPage: (at: { page: number; pages: number }) => void;
  /** A tap the pager turned nothing for: the middle of the page. */
  onTap: () => void;
  /** A turn past the last page (1) or the first (-1). */
  onEdge: (step: 1 | -1) => void;
  /** Text is selected, or no longer: while it is, a drag on the page is the selection's. */
  onSelecting: (on: boolean) => void;
};

/**
 * A chapter of text, laid out and turned by a web view (`text-chapter-html`). The system's own
 * text: selected, looked up and read aloud as any other on the phone.
 */
export const TextPager = forwardRef<TextPagerHandle, TextPagerProps>(function TextPager(
  { text, start, layout, onReady, onPage, onTap, onEdge, onSelecting },
  ref,
) {
  const web = useRef<WebView<object>>(null);
  const vertical = text.writingMode === 'vertical';
  // Built once: the document lays itself out again when told to (`set`), where a new document
  // would be a blank frame and the chapter built over.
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
  const sent = useRef(layout);
  useEffect(() => {
    if (sent.current === layout) return;
    sent.current = layout;
    web.current?.injectJavaScript(readerCall('set', layout));
  }, [layout]);

  useImperativeHandle(
    ref,
    () => ({
      turn: (step) => web.current?.injectJavaScript(readerCall('turn', step)),
      goTo: (page, animated = false) => web.current?.injectJavaScript(readerCall('go', page, animated)),
    }),
    [],
  );

  const page = (
    <WebView
      ref={web}
      testID="text-pager.page"
      source={{ html, baseUrl: 'about:blank' }}
      originWhitelist={['about:blank']}
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      setSupportMultipleWindows={false}
      allowsLinkPreview={false}
      dataDetectorTypes="none"
      // The page is sized in points and the type by the reader's own setting.
      textZoom={100}
      style={[styles.fill, { backgroundColor: layout.background }]}
      onMessage={(e) => {
        const message = parseTextChapterMessage(e.nativeEvent.data);
        if (!message) return;
        if (message.type === 'ready') onReady({ page: message.page, pages: message.pages });
        else if (message.type === 'page') onPage({ page: message.page, pages: message.pages });
        else if (message.type === 'tap') onTap();
        else if (message.type === 'edge') onEdge(message.step);
        else onSelecting(message.on);
      }}
    />
  );
  if (!SelectionMenuView) return page;
  return (
    <SelectionMenuView items={NO_ITEMS} style={styles.fill} {...(Platform.OS === 'ios' && { tint: SELECTION_TINT })}>
      {page}
    </SelectionMenuView>
  );
});

const NO_ITEMS: { key: string; label: string }[] = [];

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
