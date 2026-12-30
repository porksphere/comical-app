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

import WebViewPicture from '../../../modules/web-view-picture';

/**
 * A trial of text pages laid out by a web view, for a phone to answer what a reading of the code
 * cannot: how long a page takes to draw, whether a picture of one can be taken for the page curl
 * to turn, and whether a swipe across one still belongs to the pager around it.
 *
 * Six pages in a pager, three set left to right and three vertical with readings beside the
 * characters. Each reports when it had drawn. The picture is taken two ways: as the curl takes its
 * pictures of image pages (`makeImageFromView`), and, on Android, as the web view draws itself
 * (`modules/web-view-picture`), since the first is expected to come out empty there. Either way
 * the picture is measured for ink and can be laid over the page to compare by eye.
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

/** The web view's own picture of itself, as an image the curl could turn. */
async function ownPicture(view: ViewInstance): Promise<SkImage | null> {
  const tag = findNodeHandle(view);
  if (!WebViewPicture || tag == null) return null;
  const bytes = await WebViewPicture.picture(tag);
  if (!bytes || bytes.byteLength <= 8) return null;
  const size = new DataView(bytes.buffer, bytes.byteOffset, 8);
  const width = size.getInt32(0, true);
  const height = size.getInt32(4, true);
  return Skia.Image.MakeImage(
    { width, height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Premul },
    Skia.Data.fromBytes(bytes.subarray(8)),
    width * 4,
  );
}

function PageCell({
  cell,
  width,
  height,
  touches,
  onPainted,
  onView,
}: {
  cell: Cell;
  width: number;
  height: number;
  touches: boolean;
  onPainted: (key: string, painted: Painted) => void;
  onView: (key: string, view: ViewInstance | null) => void;
}) {
  const [mounted] = useState(() => performance.now());
  const html = useMemo(() => htmlOf(cell, width, height), [cell, width, height]);
  return (
    <View
      collapsable={false}
      ref={(view) => {
        onView(cell.key, view);
        return () => onView(cell.key, null);
      }}
      style={{ width, height, backgroundColor: PAGE.background, pointerEvents: touches ? 'auto' : 'none' }}>
      <WebView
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
          let message: { painted?: number; pages?: number };
          try {
            message = JSON.parse(e.nativeEvent.data) as typeof message;
          } catch {
            return;
          }
          if (typeof message.painted !== 'number' || typeof message.pages !== 'number') return;
          onPainted(cell.key, { shown: Math.round(performance.now() - mounted), own: message.painted, pages: message.pages });
        }}
      />
    </View>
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

  const photograph = async (how: 'curl' | 'own') => {
    const view = views.current.get(cell.key);
    if (!view || busy) return;
    setBusy(true);
    const name = how === 'curl' ? "The curl's picture" : "The web view's own picture";
    const began = performance.now();
    let image: SkImage | null = null;
    let failure = '';
    try {
      image = how === 'curl' ? await makeImageFromView({ current: view as unknown as number }) : await ownPicture(view);
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e);
    }
    const took = Math.round(performance.now() - began);
    let line: string;
    if (!image) {
      line = `${name} of ${cell.label}: none taken after ${took} ms${failure ? ` (${failure})` : ''}`;
    } else {
      const pixels = image.readPixels(0, 0, {
        width: image.width(),
        height: image.height(),
        colorType: ColorType.RGBA_8888,
        alphaType: AlphaType.Unpremul,
      });
      const ink = pixels instanceof Uint8Array ? inkShare(pixels) : null;
      const verdict = ink === null ? 'unread' : ink < BLANK_INK ? 'EMPTY' : 'has the page';
      line = `${name} of ${cell.label}: ${verdict}, ${ink === null ? '?' : (ink * 100).toFixed(2)}% ink, ${image.width()}x${image.height()}, ${took} ms`;
      hold(image);
      setPhoto({ image, of: `${name} of ${cell.label}` });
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
              <PageCell key={c.key} cell={c} width={width} height={height} touches={touches} onPainted={onPainted} onView={onView} />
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
        <Pressable
          testID="text-page-test.photo"
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void photograph('curl')}
          style={[styles.action, { borderColor: theme.hairline }]}>
          <ThemedText type="smallBold">Picture, as the curl takes it</ThemedText>
        </Pressable>
        {WebViewPicture && (
          <Pressable
            testID="text-page-test.own-photo"
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void photograph('own')}
            style={[styles.action, { borderColor: theme.hairline }]}>
            <ThemedText type="smallBold">Picture, as the web view draws itself</ThemedText>
          </Pressable>
        )}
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
