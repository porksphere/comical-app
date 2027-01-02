import type { ChapterText, TextBlock } from '@comical/contract';
import { AlphaType, ColorType, Skia, type SkImage } from '@shopify/react-native-skia';
import { forwardRef, type ComponentProps, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { findNodeHandle, Platform, StyleSheet, View, type ViewInstance } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { WebView } from 'react-native-webview';

import {
  parseTextChapterMessage,
  readerCall,
  textChapterHtml,
  type TextBook,
  type TextChapterLayout,
  type TextChapterMessage,
  type TextMark,
  type TextNeighbour,
  type TextPlace,
  type TextStart,
} from '@/components/reader/text-chapter-html';
import { printOf, printSum, printsApart, readPicture } from '@/components/reader/text-curl-picture';
import { useTextCurl } from '@/components/reader/use-text-curl';
import { useViewportCorners } from '@/components/reader/viewport-corners';
import type { TextPageTurn } from '@/hooks/use-reader-settings';
import { logDiagnostic } from '@/lib/diagnostics';
import { isGestureTraceEnabled, traceJS } from '@/lib/gesture-trace';

import { SelectionMenuView } from '../../../modules/selection-menu';
import WebViewPicture from '../../../modules/web-view-picture';

/** The colour the system marks a selection in. The web view would otherwise take the tab bar's
 *  tint, which on a dark bar is white: a selection nobody can see on a light page. */
const SELECTION_TINT = '#007AFF';

/** How long the copy of the chapter that is pictured is given to show a page, and the page being
 *  read to be drawn where it was sent, before either is given up on. */
const PICTURE_MS = 1000;
const SHOW_MS = 600;
/** How long a chapter is given to be counted before the count is given up on. */
const COUNT_MS = 5000;

/** The picture of a web view the curl turns: the web view's own snapshot on iOS, and on Android the
 *  web view drawn into a canvas (see `modules/web-view-picture`). Null where neither is linked, and
 *  the pages slide. */
const takePicture = Platform.OS === 'ios' ? WebViewPicture?.snapshot : WebViewPicture?.picture;

/** A picture of another page's own print is that page, not the one asked for: the web view had not
 *  drawn. Under this share of the two prints apart they are one picture. */
const SAME_PRINT = 0.002;
/** How many times a picture that came back as another page's is taken again. */
const RETAKES = 3;
/** Past this share apart, the page as a turn drew it is not the page as it is read. */
const OTHER_PAGE = 0.02;

/** `count` frames on. */
function frames(count: number): Promise<void> {
  return new Promise<void>((done) => {
    const step = (left: number) => (left <= 0 ? done() : requestAnimationFrame(() => step(left - 1)));
    step(count);
  });
}

/** The picture as an image, or null for one that can't be a page (`readPicture`). */
function imageOf(picture: NonNullable<ReturnType<typeof readPicture>>): SkImage | null {
  return Skia.Image.MakeImage(
    { width: picture.width, height: picture.height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Premul },
    Skia.Data.fromBytes(picture.pixels),
    picture.width * 4,
  );
}

export type TextPagerHandle = {
  /** A page forward or back, as a tap at the side turns it. Past either end it is `onEdge`. */
  turn: (step: 1 | -1) => void;
  goTo: (page: number, animated?: boolean) => void;
  /** To the page a point of the text is on. */
  goToPlace: (place: TextPlace) => void;
  /** The pages another chapter's text comes to, set as this one is now; null where it can't be
   *  said, or the layout changed under the count. */
  count: (blocks: TextBlock[]) => Promise<number | null>;
};

/** Where the pager stands: the page and the pages a turn turns, the pages a book counts (two to a
 *  turn side by side), and the layout they were counted on (`TextChapterLayout.stamp`). */
export type TextPagerAt = { page: number; pages: number; columns: number; stamp: string };

export type TextPagerProps = {
  text: ChapterText;
  /** Read once, when the chapter is first laid out. */
  start: TextStart;
  layout: TextChapterLayout;
  /** How a page turns: one of the turns drawn from pictures of the pages (the curl, the curl toned
   *  down, the page sliding away as a sheet), or `plain`, the document moving its own columns across.
   *  Where no pictures can be taken (the web build) every turn is the plain one. */
  turn: TextPageTurn | 'plain';
  /** Laid out, and first drawn: where it opened, and how many pages the chapter came to. */
  onReady: (at: TextPagerAt) => void;
  /** Now at another page, or laid out anew to another count. */
  onPage: (at: TextPagerAt) => void;
  /** Where the chapter lies in its book, once the book's pages are counted: its pages are then
   *  numbered as the book's. */
  book?: TextBook | null;
  /** A tap the pager turned nothing for: the middle of the page. */
  onTap: () => void;
  /** A turn past the last page (1) or the first (-1), where no chapter lies beside this one. */
  onEdge: (step: 1 | -1) => void;
  /** The chapters before and after, once their text is here: a turn off either end of this one
   *  lands on their page as on any other, and is then reported (`onCross`). */
  before?: TextNeighbour | null;
  after?: TextNeighbour | null;
  /** Turned onto the page beside the chapter: the first of the next (1), the last of the one
   *  before (-1). The pager stays there; the chapter is the app's to open under it. */
  onCross: (step: 1 | -1) => void;
  /** Text is selected, or no longer: while it is, a drag on the page is the selection's. */
  onSelecting: (on: boolean) => void;
  /** The passages of this chapter the reader marked, painted over their words. */
  marks: TextMark[];
  /** The app's bars are over the page: what it says over its rows is put away until they go. */
  chrome: boolean;
  /** An item of the menu over a selection was picked, for the passage it gives. */
  onPick: (pick: TextPicked) => void;
  /** A tap on a marked passage: which, and where on the screen the line tapped is. */
  onMarkTap: (tap: TextMarkTap) => void;
};

export type TextPicked = Omit<Extract<TextChapterMessage, { type: 'picked' }>, 'type'>;
export type TextMarkTap = Omit<Extract<TextChapterMessage, { type: 'mark' }>, 'type'>;

/** The app's items in the menu the system raises over selected text. */
const MENU_ITEMS = [
  { key: 'highlight', label: 'Highlight' },
  { key: 'note', label: 'Add Note' },
];

/**
 * A chapter of text, laid out and turned by a web view (`text-chapter-html`). The system's own
 * text: selected, looked up and read aloud as any other on the phone.
 *
 * Curling, the pages are turned here, by pictures of them drawn over the web view (`useTextCurl`).
 * The pictures come from a second copy of the chapter under the first, which nobody sees or
 * touches: it is put at a page, drawn, and pictured, so the page being read stays where it is,
 * selection and all, until a turn lands.
 */
export const TextPager = forwardRef<TextPagerHandle, TextPagerProps>(function TextPager(
  { text, start, layout, turn, onReady, onPage, book = null, onTap, onEdge, before = null, after = null, onCross, onSelecting, marks, chrome, onPick, onMarkTap },
  ref,
) {
  const web = useRef<WebView<object>>(null);
  const box = useRef<ViewInstance>(null);
  const understudy = useRef<WebView<object>>(null);
  const understudyBox = useRef<ViewInstance>(null);
  const vertical = text.writingMode === 'vertical';
  const curls = turn !== 'plain' && !!takePicture;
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
      hostTurns: curls,
      marks,
      around: { before, after },
      book,
    }),
  );
  const numbered = useRef(book);
  useEffect(() => {
    if (numbered.current === book) return;
    numbered.current = book;
    const call = readerCall('book', book);
    web.current?.injectJavaScript(call);
    understudy.current?.injectJavaScript(call);
  }, [book]);
  const beside = useRef({ before, after });
  useEffect(() => {
    const was = beside.current;
    beside.current = { before, after };
    for (const [step, now, then] of [[-1, before, was.before], [1, after, was.after]] as const) {
      if (now === then) continue;
      const call = readerCall('around', step, now);
      web.current?.injectJavaScript(call);
      understudy.current?.injectJavaScript(call);
    }
  }, [before, after]);
  // The page being read, under the app's bars or not. The copy that is pictured never is: a page
  // turning is the page as it reads.
  const [opening] = useState(() => readerCall('chrome', chrome));
  const bars = useRef(chrome);
  useEffect(() => {
    if (bars.current === chrome) return;
    bars.current = chrome;
    web.current?.injectJavaScript(readerCall('chrome', chrome));
  }, [chrome]);
  // Where the page being read is, as the curl counts: the pages beside the chapter are pages too,
  // so with a chapter before, every page is one further on than the document says (`lead`).
  const [at, setAt] = useState<{ page: number; pages: number } | null>(null);
  const lead = useRef(0);
  // The page being read, as the document counts it.
  const reading = useRef(-1);
  const place = useCallback((message: { page: number; pages: number; before: boolean; after: boolean }) => {
    lead.current = message.before ? 1 : 0;
    reading.current = message.page;
    traceJS('turn', 'page', { page: message.page, pages: message.pages, lead: lead.current, after: message.after });
    setAt({ page: message.page + lead.current, pages: message.pages + lead.current + (message.after ? 1 : 0) });
  }, []);
  const [selecting, setSelecting] = useState(false);

  // What each web view has been asked to report drawn, by the token it was asked under.
  const tokens = useRef(0);
  const waiting = useRef(new Map<number, (page: number | null) => void>());
  const ask = useCallback((view: WebView<object> | null, page: number, within: number) => {
    return new Promise<number | null>((resolve) => {
      if (!view) return resolve(null);
      const token = ++tokens.current;
      const done = (drawn: number | null) => {
        if (!waiting.current.delete(token)) return;
        resolve(drawn);
      };
      waiting.current.set(token, done);
      setTimeout(() => done(null), within);
      view.injectJavaScript(`${readerCall('go', page, false)} ${readerCall('drawn', token)}`);
    });
  }, []);
  const counting = useRef(new Map<number, (columns: number | null) => void>());
  // The copy that is pictured does one thing at a time: a picture is of what it has on screen, and
  // one taken while it was still setting the chapter anew, or counting another, was of the page
  // it showed before.
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const inLine = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
    const next = line.current.then(work, work);
    line.current = next.catch(() => undefined);
    return next;
  }, []);
  /** Two frames on from whatever a web view was last told: what it drew of that has been shown. */
  const settled = useCallback((view: WebView<object> | null, within: number) => {
    return new Promise<void>((resolve) => {
      if (!view) return resolve();
      const token = ++tokens.current;
      const done = () => {
        if (waiting.current.delete(token)) resolve();
      };
      waiting.current.set(token, done);
      setTimeout(done, within);
      view.injectJavaScript(readerCall('drawn', token));
    });
  }, []);
  const understudyReady = useRef<{ promise: Promise<void>; resolve: () => void } | null>(null);
  const whenUnderstudyReady = useCallback(() => {
    if (!understudyReady.current) {
      let resolve = () => {};
      const promise = new Promise<void>((done) => (resolve = done));
      understudyReady.current = { promise, resolve };
    }
    return understudyReady.current;
  }, []);

  const sent = useRef({ layout, curls });
  // What each document was built with: one not yet loaded when the layout changed never heard.
  const [built] = useState(sent.current);
  const catchUp = useCallback(
    (view: WebView<object> | null) => {
      if (sent.current.layout === built.layout && sent.current.curls === built.curls) return;
      view?.injectJavaScript(readerCall('set', { ...sent.current.layout, hostTurns: sent.current.curls }));
    },
    [built],
  );
  useEffect(() => {
    if (sent.current.layout === layout && sent.current.curls === curls) return;
    sent.current = { layout, curls };
    const call = readerCall('set', { ...layout, hostTurns: curls });
    web.current?.injectJavaScript(call);
    understudy.current?.injectJavaScript(call);
    // Ahead of the pictures the curl takes anew: the chapter set anew is on screen first.
    if (understudy.current) void inLine(() => settled(understudy.current, PICTURE_MS));
  }, [layout, curls, inLine, settled]);

  // Before the curl's own effects: the copy that is pictured has its marks by the time the
  // pictures of it are taken again.
  const latestMarks = useRef(marks);
  useEffect(() => {
    if (latestMarks.current === marks) return;
    latestMarks.current = marks;
    const call = readerCall('marks', marks);
    web.current?.injectJavaScript(call);
    understudy.current?.injectJavaScript(call);
  }, [marks]);

  // A picture of a page is of its marks and its number too: marked or numbered anew, the pages
  // are pictured anew.
  const layoutKey = useMemo(
    () =>
      `${JSON.stringify(layout)}|${marks.map((m) => (m.note ? `${m.key}n` : m.key)).join(',')}|${before?.title ?? ''}|${after?.title ?? ''}|${book ? `${book.start}/${book.total}` : ''}`,
    [layout, marks, before, after, book],
  );
  // What each page's picture looks like, under this layout: a picture that comes back with another
  // page's print is that page, still on the copy's screen, and is taken again.
  const prints = useRef({ key: '', byPage: new Map<number, Uint8Array>() });
  // Tracing (Settings, Diagnostics, Gesture trace): the page being read is pictured too, and set
  // against the picture a turn draws of it. Off, none of this runs.
  const pageBox = useRef<ViewInstance>(null);
  const verify = useCallback(async (asked: number, event: string) => {
    if (!isGestureTraceEnabled() || !takePicture) return;
    const expected = prints.current.byPage.get(asked);
    const tag = pageBox.current ? findNodeHandle(pageBox.current) : null;
    if (!expected || tag == null) {
      traceJS('turn', `${event}.unchecked`, { page: asked, pictured: !!expected });
      return;
    }
    const read = readPicture(await takePicture(tag).catch(() => null));
    if (!read) {
      traceJS('turn', `${event}.unread`, { page: asked });
      return;
    }
    const print = printOf(read.pixels, read.width, read.height);
    const apart = printsApart(print, expected);
    let looksLike = -1;
    for (const [other, theirs] of prints.current.byPage) if (printsApart(print, theirs) < OTHER_PAGE) looksLike = other;
    traceJS('turn', event, { page: asked, apart: Math.round(apart * 1000) / 10, looksLike, print: printSum(print), pictured: printSum(expected) });
    if (apart > OTHER_PAGE)
      logDiagnostic(
        'text-turn',
        `${event}: page ${asked} as it is read is not the picture a turn draws of it (${Math.round(apart * 100)}% apart${looksLike >= 0 ? `; what is on screen matches the picture of page ${looksLike}` : ''}).`,
      );
  }, []);
  const picture = useCallback(
    (page: number): Promise<SkImage | null> =>
      inLine(async () => {
        if (!takePicture) return null;
        await Promise.race([whenUnderstudyReady().promise, new Promise((done) => setTimeout(done, PICTURE_MS))]);
        if (prints.current.key !== layoutKey) prints.current = { key: layoutKey, byPage: new Map() };
        const known = prints.current.byPage;
        const asked = page - lead.current;
        const began = Date.now();
        for (let tries = 1; ; tries++) {
          const drawn = await ask(understudy.current, asked, PICTURE_MS);
          if (drawn !== asked) {
            traceJS('turn', 'picture.unanswered', { page: asked, answered: drawn ?? -1, ms: Date.now() - began });
            logDiagnostic('text-turn', `No picture of page ${asked}: the copy ${drawn === null ? 'did not say it was drawn' : `said it had drawn page ${drawn}`}.`);
            return null;
          }
          // A frame more than the document's own two: the picture is of what has reached the screen.
          // Taken again, it is given longer each time.
          await frames(tries * 2 - 1);
          const tag = understudyBox.current ? findNodeHandle(understudyBox.current) : null;
          if (tag == null) return null;
          const read = readPicture(await takePicture(tag).catch(() => null));
          if (!read) {
            traceJS('turn', 'picture.blank', { page: asked, ms: Date.now() - began });
            logDiagnostic('text-turn', `No picture of page ${asked}: what came back was blank, or nothing.`);
            return null;
          }
          const print = printOf(read.pixels, read.width, read.height);
          let twin = -1;
          for (const [other, theirs] of known) if (other !== asked && printsApart(print, theirs) < SAME_PRINT) twin = other;
          if (twin < 0) {
            known.set(asked, print);
            traceJS('turn', 'picture', { page: asked, lead: lead.current, ms: Date.now() - began, tries, print: printSum(print) });
            // The page being read, pictured while it is read: the two should be one picture.
            if (asked === reading.current) void verify(asked, 'rest');
            return imageOf(read);
          }
          traceJS('turn', 'picture.stale', { page: asked, twin, tries, print: printSum(print) });
          if (tries === 1) logDiagnostic('text-turn', `The picture of page ${asked} came back as page ${twin}'s: taking it again.`);
          if (tries > RETAKES) {
            logDiagnostic('text-turn', `The picture of page ${asked} was still page ${twin}'s after ${tries} tries: that turn slides.`);
            return null;
          }
        }
      }),
    [ask, inLine, whenUnderstudyReady, layoutKey, verify],
  );
  const show = useCallback(
    async (page: number) => {
      const asked = page - lead.current;
      const drawn = await ask(web.current, asked, SHOW_MS);
      await new Promise((done) => requestAnimationFrame(done));
      if (!isGestureTraceEnabled()) return;
      traceJS('turn', 'page.shown', { page: asked, answered: drawn ?? -1 });
      // As the turn lets go of it, and again once whatever was on its way to the screen is there.
      void verify(asked, 'landed').then(() => frames(6)).then(() => verify(asked, 'landed.later'));
    },
    [ask, verify],
  );
  const slide = useCallback((step: 1 | -1) => web.current?.injectJavaScript(readerCall('turn', step)), []);

  // Counted by the copy nobody reads where there is one, so the page being read is not held up.
  const count = useCallback(
    (blocks: TextBlock[]) => {
      const ask = (view: WebView<object> | null) =>
        new Promise<number | null>((resolve) => {
          if (!view) return resolve(null);
          const token = ++tokens.current;
          const done = (columns: number | null) => {
            if (!counting.current.delete(token)) return;
            resolve(columns);
          };
          counting.current.set(token, done);
          setTimeout(() => done(null), COUNT_MS);
          view.injectJavaScript(readerCall('count', token, blocks));
        });
      if (!curls) return ask(web.current);
      return inLine(async () => {
        await Promise.race([whenUnderstudyReady().promise, new Promise((done) => setTimeout(done, PICTURE_MS))]);
        return ask(understudy.current ?? web.current);
      });
    },
    [curls, inLine, whenUnderstudyReady],
  );

  const corners = useViewportCorners(layout.width, layout.height);
  const curl = useTextCurl({
    on: curls,
    style: turn === 'plain' ? 'curl' : turn,
    enabled: curls && !selecting,
    width: layout.width,
    height: layout.height,
    double: layout.perView === 2,
    rtl: vertical,
    corners,
    at,
    layoutKey,
    picture,
    show,
    slide,
    onEdge,
  });

  useImperativeHandle(
    ref,
    () => ({
      turn: (step) => {
        if (curls) curl.turn(step);
        else web.current?.injectJavaScript(readerCall('turn', step));
      },
      goTo: (page, animated = false) => {
        if (curls) curl.jump();
        web.current?.injectJavaScript(readerCall('go', page, animated));
      },
      goToPlace: (place) => {
        if (curls) curl.jump();
        web.current?.injectJavaScript(readerCall('show', place));
      },
      count,
    }),
    [curls, curl, count],
  );

  const shared = {
    originWhitelist: ORIGINS,
    scrollEnabled: false,
    bounces: false,
    overScrollMode: 'never' as const,
    showsHorizontalScrollIndicator: false,
    showsVerticalScrollIndicator: false,
    setSupportMultipleWindows: false,
    allowsLinkPreview: false,
    dataDetectorTypes: 'none' as const,
    // The page is sized in points and the type by the reader's own setting.
    textZoom: 100,
    style: [styles.fill, { backgroundColor: layout.background }],
  } satisfies Partial<ComponentProps<typeof WebView>>;

  const page = (
    <WebView
      ref={web}
      testID="text-pager.page"
      source={{ html, baseUrl: 'about:blank' }}
      injectedJavaScript={opening}
      {...shared}
      onMessage={(e) => {
        const message = parseTextChapterMessage(e.nativeEvent.data);
        if (!message) return;
        switch (message.type) {
          case 'ready':
            web.current?.injectJavaScript(readerCall('chrome', bars.current));
            // Marked since the document was built: it opened with the marks of then.
            web.current?.injectJavaScript(readerCall('marks', latestMarks.current));
            web.current?.injectJavaScript(readerCall('book', numbered.current));
            catchUp(web.current);
            place(message);
            onReady({ page: message.page, pages: message.pages, columns: message.columns, stamp: message.stamp });
            break;
          case 'page':
            place(message);
            onPage({ page: message.page, pages: message.pages, columns: message.columns, stamp: message.stamp });
            break;
          case 'counted':
            counting.current.get(message.token)?.(message.stamp === layout.stamp ? message.columns : null);
            break;
          case 'cross':
            // As the curl counts, the pages beside the chapter are its first and its last.
            setAt((was) => was && { page: message.step > 0 ? was.pages - 1 : 0, pages: was.pages });
            onCross(message.step);
            break;
          case 'tap':
            // Curling, a tap at a side is reported for the curl to turn; the document turns none.
            if (curls && layout.tapTurns && message.zone !== 'center') curl.turn((message.zone === 'right') === !vertical ? 1 : -1);
            else onTap();
            break;
          case 'edge':
            onEdge(message.step);
            break;
          case 'selecting':
            setSelecting(message.on);
            onSelecting(message.on);
            break;
          case 'drawn':
            waiting.current.get(message.token)?.(message.page);
            break;
          case 'picked': {
            const { type: _type, ...pick } = message;
            onPick(pick);
            break;
          }
          case 'mark': {
            const { type: _type, ...tap } = message;
            // The document's own points are the web view's: the screen's are those and where it is.
            const view = box.current;
            if (!view) onMarkTap(tap);
            else view.measureInWindow((x, y) => onMarkTap({ ...tap, x: tap.x + x, y: tap.y + y }));
            break;
          }
        }
      }}
    />
  );
  return (
    <GestureDetector gesture={curl.pan}>
      <View ref={box} style={styles.fill} collapsable={false}>
        {curls ? (
          <View
            ref={understudyBox}
            style={styles.understudy}
            collapsable={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants">
            <WebView
              ref={understudy}
              source={{ html, baseUrl: 'about:blank' }}
              {...shared}
              onMessage={(e) => {
                const message = parseTextChapterMessage(e.nativeEvent.data);
                if (message?.type === 'ready') {
                  understudy.current?.injectJavaScript(readerCall('marks', latestMarks.current));
                  understudy.current?.injectJavaScript(readerCall('book', numbered.current));
                  catchUp(understudy.current);
                  whenUnderstudyReady().resolve();
                } else if (message?.type === 'drawn') waiting.current.get(message.token)?.(message.page);
                else if (message?.type === 'counted') counting.current.get(message.token)?.(message.stamp === layout.stamp ? message.columns : null);
              }}
            />
          </View>
        ) : null}
        <View ref={pageBox} style={styles.fill} collapsable={false}>
          {SelectionMenuView ? (
            <SelectionMenuView
              items={MENU_ITEMS}
              onItem={(e) => web.current?.injectJavaScript(readerCall('pick', e.nativeEvent.key))}
              style={styles.fill}
              {...(Platform.OS === 'ios' && { tint: SELECTION_TINT })}>
              {page}
            </SelectionMenuView>
          ) : (
            page
          )}
        </View>
        {curl.overlay}
      </View>
    </GestureDetector>
  );
});

const ORIGINS = ['about:blank'];

const styles = StyleSheet.create({
  fill: { flex: 1 },
  understudy: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, pointerEvents: 'none' },
});
