import { AlphaType, Canvas, ColorType, Image as SkiaImage, makeImageFromView, Skia, type SkImage } from '@shopify/react-native-skia';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  findNodeHandle,
  PixelRatio,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewInstance,
} from 'react-native';
import { WebView } from 'react-native-webview';

import { BLANK_INK, inkShare } from '@/components/reader/picture-ink';
import { textPageHtml } from '@/components/reader/text-page-html';
import { SAMPLE_CHAPTER } from '@/components/reader/text-page-sample';
import { SettingsRow, SettingsSection } from '@/components/settings/settings-row';
import { ThemedSwitch } from '@/components/themed-switch';
import { ThemedText } from '@/components/themed-text';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useWindowSize } from '@/hooks/use-window-size';

import { SelectionMenuView, type SelectionMenuItem } from '../../../modules/selection-menu';
import WebViewPicture from '../../../modules/web-view-picture';

/**
 * A trial of text pages laid out by a web view, for a phone to answer what a reading of the code
 * cannot: how long a page takes to draw, whether a picture of one can be taken for the page curl
 * to turn, and whether a swipe across one still belongs to the pager around it.
 *
 * Six pages in a pager, three set left to right and three vertical with readings beside the
 * characters. Each reports when it had drawn. The picture is taken as the curl takes its pictures
 * of image pages (`makeImageFromView`), and the ways a web view is best pictured
 * (`modules/web-view-picture`): its own snapshot on iOS; on Android a copy of its part of the
 * window, and the web view drawing itself, since the curl's picture is expected to come out empty
 * there. Each picture is timed, measured for ink, and can be laid over the page to compare by eye.
 *
 * Text selected on a page is the system's: its handles and highlight in the system's blue, and its
 * menu with Highlight and Add Note ahead of Copy, Look Up and Translate (`modules/selection-menu`).
 * Either paints the selection on the page and reports where in the chapter it lies.
 */

type Cell = { key: string; label: string; vertical: boolean; page: number };

const CELLS: Cell[] = [false, true].flatMap((vertical) =>
  [0, 1, 2].map((page) => ({
    key: `${vertical ? 'vertical' : 'latin'}-${page}`,
    label: `${vertical ? 'vertical' : 'left to right'}, page ${page + 1}`,
    vertical,
    page,
  })),
);

const PAGE = { color: '#16161A', background: '#ffffff' };
// A page no wider than a phone's and no taller than leaves the controls on screen under it.
const MAX_PAGE_WIDTH = 460;

type Painted = { shown: number; own: number; pages: number };
type Photo = { image: SkImage; of: string };

function htmlOf(cell: Cell, width: number, height: number): string {
  return textPageHtml({
    blocks: cell.vertical ? SAMPLE_CHAPTER.vertical : SAMPLE_CHAPTER.latin,
    page: cell.page,
    width,
    height,
    marginX: 28,
    marginTop: 36,
    marginBottom: 40,
    font: cell.vertical ? "'Hiragino Mincho ProN', 'Noto Serif CJK JP', serif" : 'ui-serif, serif',
    fontSize: 18,
    lineHeight: cell.vertical ? 34 : 28,
    vertical: cell.vertical,
    ...PAGE,
    language: cell.vertical ? 'ja' : 'en',
  });
}

type How = { id: string; name: string; button: string; take: (view: ViewInstance) => Promise<Taken | null>; window?: boolean };
type Taken = { image: SkImage; own?: number };

/** A picture from `modules/web-view-picture`, as an image the curl could turn. */
async function modulePicture(take: (viewTag: number) => Promise<Uint8Array | null>, view: ViewInstance): Promise<Taken | null> {
  const tag = findNodeHandle(view);
  if (tag == null) return null;
  const bytes = await take(tag);
  if (!bytes || bytes.byteLength <= 12) return null;
  const header = new DataView(bytes.buffer, bytes.byteOffset, 12);
  const width = header.getInt32(0, true);
  const height = header.getInt32(4, true);
  const image = Skia.Image.MakeImage(
    { width, height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Premul },
    Skia.Data.fromBytes(bytes.subarray(12)),
    width * 4,
  );
  return image ? { image, own: header.getInt32(8, true) } : null;
}

// Every way this build can take the picture, the curl's own first.
const WAYS: How[] = [
  {
    id: 'curl',
    name: "The curl's picture",
    button: 'Picture, as the curl takes it',
    take: async (view) => {
      const image = await makeImageFromView({ current: view as unknown as number });
      return image ? { image } : null;
    },
  },
];
const { snapshot, windowPicture, picture } = WebViewPicture ?? {};
if (snapshot) {
  WAYS.push({ id: 'snapshot', name: "The web view's snapshot", button: "Picture, by the web view's snapshot", take: (view) => modulePicture(snapshot, view) });
}
if (windowPicture) {
  WAYS.push({
    id: 'window',
    name: "The window's copy",
    button: 'Picture, copied from the window',
    take: (view) => modulePicture(windowPicture, view),
    window: true,
  });
}
if (picture) {
  WAYS.push({ id: 'draw', name: "The web view's own drawing", button: 'Picture, as the web view draws itself', take: (view) => modulePicture(picture, view) });
}

const MENU: SelectionMenuItem[] = [
  { key: 'highlight', label: 'Highlight' },
  { key: 'note', label: 'Add Note' },
];
// The system's blue on a light page. Inside the tabs a view is otherwise handed the tab bar's
// accent, white in the dark, which leaves a selection on a white page all but invisible.
const SELECTION_TINT = '#007AFF';

type Place = { block: number; offset: number } | null;
type Marked = { text: string; from: Place; to: Place; painted: boolean } | null;

function placeName(place: Place): string {
  return place ? `block ${place.block + 1} character ${place.offset}` : 'nowhere';
}

/** Two frames on: what was set is on screen. */
function drawn(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

function PageCell({
  cell,
  width,
  height,
  touches,
  onPainted,
  onMarked,
  onView,
}: {
  cell: Cell;
  width: number;
  height: number;
  touches: boolean;
  onPainted: (key: string, painted: Painted) => void;
  onMarked: (line: string) => void;
  onView: (key: string, view: ViewInstance | null) => void;
}) {
  const web = useRef<WebView<object>>(null);
  const [mounted] = useState(() => performance.now());
  const html = useMemo(() => htmlOf(cell, width, height), [cell, width, height]);
  const page = (
    <WebView
      ref={web}
      testID={`text-page-test.page.${cell.key}`}
      source={{ html, baseUrl: 'about:blank' }}
      originWhitelist={['about:blank']}
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      setSupportMultipleWindows={false}
      style={[styles.web, { backgroundColor: PAGE.background }]}
      onMessage={(e) => {
        let message: { painted?: number; pages?: number; kind?: string; marked?: Marked };
        try {
          message = JSON.parse(e.nativeEvent.data) as typeof message;
        } catch {
          return;
        }
        if (typeof message.kind === 'string') {
          const name = MENU.find((item) => item.key === message.kind)?.label ?? message.kind;
          const marked = message.marked;
          onMarked(
            marked
              ? `${name} on ${cell.label}: "${marked.text}", from ${placeName(marked.from)} to ${placeName(marked.to)}, ${marked.painted ? 'painted on the page' : 'not painted, this web view cannot'}`
              : `${name} on ${cell.label}: the page had no selection to mark`,
          );
          return;
        }
        if (typeof message.painted !== 'number' || typeof message.pages !== 'number') return;
        onPainted(cell.key, { shown: Math.round(performance.now() - mounted), own: message.painted, pages: message.pages });
      }}
    />
  );
  return (
    <View
      collapsable={false}
      ref={(view) => {
        onView(cell.key, view);
        return () => onView(cell.key, null);
      }}
      style={{ width, height, backgroundColor: PAGE.background, pointerEvents: touches ? 'auto' : 'none' }}>
      {SelectionMenuView ? (
        <SelectionMenuView
          style={styles.web}
          items={MENU}
          {...(Platform.OS === 'ios' ? { tint: SELECTION_TINT } : null)}
          onItem={(e) => web.current?.injectJavaScript(`window.mark(${JSON.stringify(e.nativeEvent.key)}); true;`)}>
          {page}
        </SelectionMenuView>
      ) : (
        page
      )}
    </View>
  );
}

function PictureButton({ how, disabled, onPress }: { how: How; disabled: boolean; onPress: (how: How) => Promise<void> }) {
  const theme = useTheme();
  return (
    <Pressable
      testID={`text-page-test.picture.${how.id}`}
      accessibilityRole="button"
      disabled={disabled}
      onPress={() => void onPress(how)}
      style={[styles.action, { borderColor: theme.hairline }]}>
      <ThemedText type="smallBold">{how.button}</ThemedText>
    </Pressable>
  );
}

export function TextPageTest() {
  const theme = useTheme();
  const windowSize = useWindowSize();
  const [available, setAvailable] = useState(0);
  const width = Math.min(Math.floor(available), MAX_PAGE_WIDTH);
  const height = Math.round(Math.min(width * 1.9, windowSize.height * 0.6));

  const [index, setIndex] = useState(0);
  const [touches, setTouches] = useState(false);
  const [painted, setPainted] = useState<Record<string, Painted>>({});
  const [lines, setLines] = useState<string[]>([]);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [showPhoto, setShowPhoto] = useState(false);
  const [busy, setBusy] = useState(false);

  const onMarked = useCallback((line: string) => setLines((all) => [...all, line]), []);

  const views = useRef(new Map<string, ViewInstance>());
  const onView = useCallback((key: string, view: ViewInstance | null) => {
    if (view) views.current.set(key, view);
    else views.current.delete(key);
  }, []);
  const onPainted = useCallback((key: string, info: Painted) => setPainted((all) => ({ ...all, [key]: info })), []);

  // The picture on show, for whoever replaces it to let go of: the canvas may draw the old one for
  // a frame more, so it goes a moment after its successor arrives.
  const held = useRef<SkImage | null>(null);
  const hold = useCallback((image: SkImage | null) => {
    const old = held.current;
    held.current = image;
    if (old) setTimeout(() => old.dispose(), 500);
  }, []);
  useEffect(() => () => hold(null), [hold]);

  const cell = CELLS[index] ?? CELLS[0]!;

  const photograph = async (how: How) => {
    const view = views.current.get(cell.key);
    if (!view || busy) return;
    setBusy(true);
    // A copy of the window is of whatever covers the page too: the last picture comes off first.
    if (how.window && showPhoto) {
      setShowPhoto(false);
      await drawn();
    }
    const began = performance.now();
    let taken: Taken | null = null;
    let failure = '';
    try {
      taken = await how.take(view);
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e);
    }
    const took = Math.round(performance.now() - began);
    let line: string;
    if (!taken) {
      line = `${how.name} of ${cell.label}: none taken after ${took} ms${failure ? ` (${failure})` : ''}`;
    } else {
      const { image, own } = taken;
      const pixels = image.readPixels(0, 0, {
        width: image.width(),
        height: image.height(),
        colorType: ColorType.RGBA_8888,
        alphaType: AlphaType.Unpremul,
      });
      const ink = pixels instanceof Uint8Array ? inkShare(pixels) : null;
      const verdict = ink === null ? 'unread' : ink < BLANK_INK ? 'EMPTY' : 'has the page';
      const time = own === undefined ? `${took} ms` : `${own} ms to take, ${took} ms until it was an image here`;
      line = `${how.name} of ${cell.label}: ${verdict}, ${ink === null ? '?' : (ink * 100).toFixed(2)}% ink, ${image.width()}x${image.height()}, ${time}`;
      hold(image);
      setPhoto({ image, of: `${how.name} of ${cell.label}` });
      setShowPhoto(true);
    }
    setLines((all) => [...all, line]);
    setBusy(false);
  };

  const paintedLines = CELLS.flatMap((c) => {
    const p = painted[c.key];
    return p ? [`${c.label}: drawn ${p.shown} ms after it was asked for (${p.own} ms on the page's own clock), ${p.pages} pages in the chapter`] : [`${c.label}: not drawn yet`];
  });

  const share = () => {
    const header = `${Platform.OS} ${String(Platform.Version)}, window ${Math.round(windowSize.width)}x${Math.round(windowSize.height)} at ${PixelRatio.get()}x, page ${width}x${height}, pages take touches: ${touches ? 'yes' : 'no'}`;
    void Share.share({ message: [header, '', ...paintedLines, '', ...(lines.length ? lines : ['No picture taken.'])].join('\n') });
  };

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width > 0) setIndex(Math.max(0, Math.min(CELLS.length - 1, Math.round(e.nativeEvent.contentOffset.x / width))));
  };

  return (
    <View style={styles.root} onLayout={(e) => setAvailable(e.nativeEvent.layout.width)}>
      <ThemedText type="small" themeColor="textSecondary">
        Swipe through the six pages, then take a picture of one and compare it with the page. Turn
        on touches to try selecting text, and see whether a swipe still turns the page. Share sends
        the readings below.
      </ThemedText>

      {width > 0 && (
        <View style={[styles.frame, { borderColor: theme.hairline }]}>
          <View style={{ width, height }}>
          <ScrollView
            testID="text-page-test.pager"
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onScrollEnd}>
            {CELLS.map((c) => (
              <PageCell key={c.key} cell={c} width={width} height={height} touches={touches} onPainted={onPainted} onMarked={onMarked} onView={onView} />
            ))}
          </ScrollView>
          {photo && showPhoto && (
            <View style={[StyleSheet.absoluteFill, styles.photo, { backgroundColor: PAGE.background }]}>
              <Canvas style={StyleSheet.absoluteFill}>
                <SkiaImage image={photo.image} x={0} y={0} width={width} height={height} fit="fill" />
              </Canvas>
              <View style={[styles.badge, { backgroundColor: theme.danger }]}>
                <ThemedText type="smallBold" style={styles.badgeText}>
                  Picture
                </ThemedText>
              </View>
            </View>
          )}
          </View>
        </View>
      )}

      <ThemedText type="small" themeColor="textSecondary">
        {showPhoto && photo ? photo.of : `Showing the page: ${cell.label}`}
      </ThemedText>

      <View style={styles.actions}>
        {WAYS.map((how) => (
          <PictureButton key={how.id} how={how} disabled={busy} onPress={photograph} />
        ))}
        <Pressable
          testID="text-page-test.toggle-photo"
          accessibilityRole="button"
          disabled={!photo}
          onPress={() => setShowPhoto((shown) => !shown)}
          style={[styles.action, { borderColor: theme.hairline }]}>
          <ThemedText type="smallBold" style={!photo && { color: theme.textSecondary }}>
            {showPhoto ? 'Show the page' : 'Show the picture'}
          </ThemedText>
        </Pressable>
        <Pressable
          testID="text-page-test.share"
          accessibilityRole="button"
          onPress={share}
          style={[styles.action, { borderColor: theme.hairline }]}>
          <ThemedText type="smallBold">Share</ThemedText>
        </Pressable>
      </View>

      <SettingsSection>
        <SettingsRow
          testID="text-page-test.touches"
          label="Pages take touches"
          description="On, a page can be pressed to select its text. Off, every touch is the pager's."
          right={<ThemedSwitch value={touches} onValueChange={setTouches} />}
        />
      </SettingsSection>

      <ThemedText type="small" style={styles.mono} selectable>
        {[...paintedLines, '', ...(lines.length ? lines : ['No picture taken.'])].join('\n')}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: Spacing.three,
  },
  frame: {
    alignSelf: 'center',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  web: {
    flex: 1,
  },
  photo: {
    pointerEvents: 'none',
  },
  badge: {
    position: 'absolute',
    top: Spacing.two,
    left: Spacing.two,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Spacing.one,
  },
  badgeText: {
    color: '#ffffff',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  action: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
    borderWidth: StyleSheet.hairlineWidth,
  },
  mono: {
    fontFamily: Fonts?.mono,
  },
});
