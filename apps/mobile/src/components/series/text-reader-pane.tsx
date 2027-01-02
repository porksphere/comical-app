import type { ChapterText } from '@comical/contract';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openContextMenu } from '@/components/context-menu-host';
import { PencilIcon, TrashIcon } from '@/components/icons/ui-icons';
import { useOverlay } from '@/components/overlay/overlay';
import { ThemedText } from '@/components/themed-text';
import { PassageNoteForm } from '@/components/reader/passage-note-form';
import type { TextChapterLayout, TextNeighbour, TextPlace } from '@/components/reader/text-chapter-html';
import { marksOf, rangeOf } from '@/components/reader/text-marks';
import { TextPager, type TextMarkTap, type TextPagerAt, type TextPagerHandle, type TextPicked } from '@/components/reader/text-pager';
import { paperOf, sideMargin, typeOf } from '@/components/reader/text-type';
import type { ReaderPaneHandle } from '@/components/series/reader-pane';
import { clearOf } from '@/components/reader/page-clearance';
import { useBookPlace, type BookChapters } from '@/components/series/use-book-place';
import { useReadProgress } from '@/components/series/use-read-progress';
import type { HistoryEntry } from '@/data/types';
import { useChapterPassages } from '@/hooks/use-chapter-passages';
import { useReaderSettings } from '@/hooks/use-reader-settings';
import { useActiveColorScheme, useTheme } from '@/hooks/use-theme';
import { useOcclusions } from '@/lib/reserved-regions';
import { isControlTarget, isTypingTarget } from '@/lib/key-hold';
import { keyActionOf } from '@/lib/keybindings';

const IS_WEB = Platform.OS === 'web';

const STEP_KEYS = ['page-next', 'page-prev', 'chapter-next', 'chapter-prev', 'left', 'right'] as const;

/** The page's margins above and below, before the screen's own insets: room for the chapter's
 *  name over the rows and the page's number under them. */
const MARGIN_TOP = 60;
const MARGIN_BOTTOM = 44;
/** A screen at least this wide, and wider than tall, reads rows two pages at a time. */
const TWO_UP_MIN_WIDTH = 700;
const TURN_MS = 260;


/**
 * The reader for a chapter of prose: what `ReaderPane` is for a chapter of pictures, mounted in
 * its place once the chapter's text is in, and without its bottom chrome: a page of prose says
 * where it is itself, and is not scrubbed through. The chapter is one run of pages, counted only
 * once it is laid out on this screen, so it is never stitched to its neighbours: a turn past
 * either end asks for the chapter beyond.
 *
 * Where the read stands is kept as the image reader keeps it, a page of so many. The count is this
 * screen's, at this type size; opened on another, the same share of the way through is found
 * (`startOf`).
 */
export const TextReaderPane = forwardRef<
  ReaderPaneHandle,
  {
    text: ChapterText;
    /** First page to show. `'last'` lands on the final page (arriving backward from the next chapter). */
    start: number | 'last';
    /** How many pages the chapter came to where `start` was noted, when that is known. */
    startOf?: number;
    /** Open at the page this point of the text is on, whatever `start` says. */
    startPlace?: TextPlace;
    width: number;
    height: number;
    bridgeId?: string;
    seriesId?: string;
    seriesTitle: string;
    seriesCover?: string;
    seriesCoverForm?: HistoryEntry['coverForm'];
    seriesReadingDirection?: HistoryEntry['readingDirection'];
    chapterId: string;
    chapterName?: string;
    /** The chapter was picked from the details card, which is a read in itself. */
    picked?: boolean;
    recordProgress?: boolean;
    hasPrevChapter: boolean;
    hasNextChapter: boolean;
    /** A turn off either end of the chapter (delta −1 lands on the previous chapter's last page). */
    onCrossChapter: (delta: 1 | -1) => void;
    /** The chapters before and after, where their text is here and is set as this one's is: the
     *  turn off either end then lands on their page in this pane (see `TextReader`). */
    before?: TextNeighbour | null;
    after?: TextNeighbour | null;
    /** The bar over the page has no title of its own (the system's, which prose gives none): the
     *  name at the head of the page stays when the bars come up. */
    headStays?: boolean;
    /** The book the chapter is of, where it is one published whole: its pages are numbered as the
     *  book's once the book is counted. A chapter released on its own has none. */
    book?: BookChapters | null;
    /** In place of `onCrossChapter` for a turn that landed on a neighbour's page here. */
    onCrossed?: (delta: 1 | -1) => void;
    /** The chapter is laid out and drawn. */
    onDrawn?: () => void;
    /** The navigator's skip buttons: always the other chapter's first page. */
    onSkipChapter: (delta: 1 | -1) => void;
    chromeVisible: boolean;
    onToggleChrome: () => void;
    onShowChrome: () => void;
    onHoldChrome: (hold: boolean) => void;
    /** Text is selected: a drag on the page is the selection's, not the screen's. */
    onSelecting: (on: boolean) => void;
    /** Rendered between the page and the bottom chrome (see `ReaderPane`). */
    overlay?: ReactNode;
    inLibrary?: boolean;
    /** Whether the keys turn this reader's pages (web). */
    keyboard: boolean;
  }
>(function TextReaderPane(
  {
    text,
    start,
    startOf,
    startPlace,
    width,
    height,
    bridgeId,
    seriesId,
    seriesTitle,
    seriesCover,
    seriesCoverForm,
    seriesReadingDirection,
    chapterId,
    chapterName,
    picked = false,
    recordProgress = true,
    hasPrevChapter,
    hasNextChapter,
    onCrossChapter,
    before,
    after,
    book,
    headStays = false,
    onCrossed,
    onDrawn,
    onSkipChapter,
    chromeVisible,
    onToggleChrome,
    onShowChrome,
    onHoldChrome,
    onSelecting,
    overlay,
    inLibrary,
    keyboard,
  },
  ref,
) {
  const [settings] = useReaderSettings(bridgeId && seriesId ? `${bridgeId}:${seriesId}` : undefined);
  const paper = paperOf(settings.textPaper, useActiveColorScheme(), useTheme());
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const pager = useRef<TextPagerHandle>(null);
  const vertical = text.writingMode === 'vertical';

  const { textSize, textFace, textSpacing, textJustify, pageCountWhenHidden } = settings;
  const occlusions = useOcclusions(width, height);
  const layout = useMemo<TextChapterLayout>(() => {
    const type = typeOf({ textSize, textFace, textSpacing, textJustify }, { vertical, language: text.languageCode });
    const own = {
      width,
      height,
      marginX: sideMargin({ width, height, left: insets.left, right: insets.right }),
      marginTop: MARGIN_TOP + insets.top,
      marginBottom: MARGIN_BOTTOM + insets.bottom,
    };
    const page = {
      width,
      height,
      ...clearOf(own, occlusions, { vertical, fontSize: type.fontSize, lineHeight: type.lineHeight }),
      perView: !vertical && width > height && width >= TWO_UP_MIN_WIDTH ? 2 : 1,
    } as const;
    return {
      ...type,
      ...page,
      stamp: JSON.stringify([type, page, vertical, text.languageCode ?? '']),
      folios: pageCountWhenHidden,
      title: chapterName || seriesTitle,
      color: paper.color,
      background: paper.background,
      tapTurns: true,
      turnMs: reduceMotion ? 0 : TURN_MS,
    };
  }, [width, height, occlusions, insets.left, insets.right, insets.top, insets.bottom, vertical, text.languageCode, textSize, textFace, textSpacing, textJustify, pageCountWhenHidden, chapterName, seriesTitle, paper.color, paper.background, reduceMotion]);

  // Where the pager stands, once it has laid the chapter out: until then there is no page count.
  const [at, setAt] = useState<TextPagerAt | null>(null);
  const atRef = useRef(at);
  // A read is a page turned, a chapter picked, or a chapter of one page opened (see `ReaderPane`).
  const engaged = useRef(picked || !!startPlace);
  const onReady = useCallback(
    (next: TextPagerAt) => {
      atRef.current = next;
      if (next.pages === 1) engaged.current = true;
      setAt(next);
      onDrawn?.();
    },
    [onDrawn],
  );
  const onPage = useCallback((next: TextPagerAt) => {
    // Laid out anew to another count is not a turn: the same text is still on top.
    if (atRef.current && atRef.current.pages === next.pages && atRef.current.page !== next.page) engaged.current = true;
    atRef.current = next;
    setAt(next);
  }, []);

  const bookPlace = useBookPlace({ book, bridgeId, seriesId, chapterId, stamp: layout.stamp, own: at, pager });

  const spot = useCallback(
    () => (recordProgress && engaged.current && atRef.current ? { lastPage: atRef.current.page, pageCount: atRef.current.pages } : null),
    [recordProgress],
  );
  const { record, showProgress } = useReadProgress({
    spot,
    bridgeId,
    seriesId,
    seriesTitle,
    seriesCover,
    seriesCoverForm,
    seriesReadingDirection,
    chapterId,
    chapterName,
    inLibrary,
  });
  const recordRef = useRef(record);
  useEffect(() => {
    recordRef.current = record;
  }, [record]);
  // Written once the page has been rested on a moment, and when the pane goes: leaving the screen,
  // or the chapter (the pane is keyed by it).
  const page = at?.page;
  useEffect(() => {
    if (page === undefined) return;
    const t = setTimeout(() => recordRef.current(), 1500);
    return () => clearTimeout(t);
  }, [page]);
  useEffect(() => () => recordRef.current(true), []);

  const goTo = useCallback((index: number, animated = false) => pager.current?.goTo(index, animated), []);
  useImperativeHandle(
    ref,
    () => ({
      goTo,
      goToPlace: (place) => {
        // Sent there from a list is a read of the chapter, as a page turned is.
        engaged.current = true;
        pager.current?.goToPlace(place);
      },
      showProgress,
      pagesOnScreen: (_chapter, shown) => ({ pages: [shown], rtl: vertical }),
    }),
    [goTo, showProgress, vertical],
  );

  // Once the chapter is left it is left: the pane stays a moment over the one that opens under it.
  const left = useRef(false);
  const onEdge = useCallback(
    (step: 1 | -1) => {
      if (left.current) return;
      if (step === 1 ? hasNextChapter : hasPrevChapter) {
        left.current = true;
        onCrossChapter(step);
      } else onShowChrome();
    },
    [hasNextChapter, hasPrevChapter, onCrossChapter, onShowChrome],
  );
  const onCross = useCallback(
    (step: 1 | -1) => {
      if (left.current) return;
      left.current = true;
      // Turned off its end, the chapter was read to it.
      engaged.current = true;
      (onCrossed ?? onCrossChapter)(step);
    },
    [onCrossed, onCrossChapter],
  );


  // What the reader marked in this chapter: painted by the pager, and changed from the menu over a
  // selection and the one a tap on a marked passage opens.
  const { passages, mark, setNote, remove } = useChapterPassages({ bridgeId, seriesId, chapterId, seriesTitle, chapterName });
  const marks = useMemo(() => marksOf(passages), [passages]);
  const { openDialog } = useOverlay();
  const editNote = useCallback(
    (passage: { from: TextPicked['from']; to: TextPicked['to']; text: string }, note: string) => {
      openDialog(
        () => <PassageNoteForm quote={passage.text} note={note} onSave={(next) => setNote(passage, next)} />,
        { accessibilityLabel: 'Note on a passage' },
      );
    },
    [openDialog, setNote],
  );
  const onPick = useCallback(
    (pick: TextPicked) => {
      const marked = mark(pick);
      if (marked && pick.key === 'note') editNote(pick, marked.note);
    },
    [mark, editNote],
  );
  const onMarkTap = useCallback(
    (tap: TextMarkTap) => {
      const passage = passages.find((p) => rangeOf(p.from, p.to) === tap.key);
      if (!passage) return;
      onHoldChrome(true);
      openContextMenu({
        x: tap.x + tap.width / 2,
        y: tap.y + tap.height / 2,
        backdrop: 'none',
        onClose: () => onHoldChrome(false),
        rows: [
          {
            label: passage.note ? 'Edit note' : 'Add note',
            Icon: PencilIcon,
            symbol: 'square.and.pencil',
            loading: false,
            testID: 'text-reader.mark-menu.note',
            onPress: () => editNote(passage, passage.note ?? ''),
          },
          {
            label: 'Remove highlight',
            Icon: TrashIcon,
            symbol: 'trash',
            destructive: true,
            loading: false,
            testID: 'text-reader.mark-menu.remove',
            onPress: () => remove(tap.key),
          },
        ],
      });
    },
    [passages, editNote, remove, onHoldChrome],
  );

  useEffect(() => {
    if (!IS_WEB || !keyboard || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || isControlTarget(e.target)) return;
      const action = keyActionOf(e, STEP_KEYS);
      if (!action) return;
      e.preventDefault();
      if (e.repeat) return;
      if (action === 'page-next') return pager.current?.turn(1);
      if (action === 'page-prev') return pager.current?.turn(-1);
      const forward = (action === 'right' || action === 'chapter-next') !== vertical;
      if (action === 'left' || action === 'right') return pager.current?.turn(forward ? 1 : -1);
      if (forward ? hasNextChapter : hasPrevChapter) onSkipChapter(forward ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [keyboard, vertical, hasNextChapter, hasPrevChapter, onSkipChapter]);

  return (
    <>
      <View testID="series-page.text-wrap" style={[styles.pageWrap, { width, height, backgroundColor: paper.background }]}>
        <TextPager
          ref={pager}
          text={text}
          start={startPlace ? { place: startPlace } : start === 'last' ? 'last' : { page: start, ...(startOf !== undefined && { of: startOf }) }}
          layout={layout}
          turn={settings.pageTurn === 'curl' && !reduceMotion ? 'curl' : 'slide'}
          onReady={onReady}
          onPage={onPage}
          book={bookPlace}
          onTap={onToggleChrome}
          onEdge={onEdge}
          before={before}
          after={after}
          onCross={onCross}
          onSelecting={onSelecting}
          marks={marks}
          chrome={chromeVisible && !headStays}
          onPick={onPick}
          onMarkTap={onMarkTap}
        />
      </View>

      {overlay}

      {at ? (
        <View pointerEvents="none" style={[styles.count, { bottom: insets.bottom }]}>
          <ThemedText testID="reader.text.page" style={styles.countText}>
            {`Page ${at.page + 1} of ${at.pages}`}
          </ThemedText>
        </View>
      ) : null}
    </>
  );
});

const styles = StyleSheet.create({
  pageWrap: { overflow: 'hidden' },
  // Where the read stands, for a screen reader and for a flow to read: the page's own number is
  // the document's, inside the web view, and nothing of the app's draws one over a page of prose.
  count: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  countText: { color: 'transparent', fontSize: 12 },
});
