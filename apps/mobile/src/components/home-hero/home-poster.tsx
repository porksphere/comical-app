import { Image } from 'expo-image';
import { useMemo, useRef, useState, type RefObject } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { BookCoverArt } from '@/components/book-chrome';
import { ZoomSource, type useZoomHref } from '@/components/zoom-source';
import { Spacing } from '@/constants/theme';
import { useBookCover } from '@/hooks/use-book-covers';
import { useBridgeMap } from '@/hooks/use-bridges';
import { useLeadBleed, useSidebarListsScopes } from '@/hooks/use-content-width';
import type { HomeHeroEntry } from '@/hooks/use-home-hero';
import { useResolvedAsset } from '@/hooks/use-resolved-asset';
import { useActiveColorScheme, useTheme } from '@/hooks/use-theme';
import { useWindowSize } from '@/hooks/use-window-size';
import { largeCoverRadius } from '@/lib/book-cover';
import {
  HERO_COVER_ASPECT,
  WIDE_BOOK_MARGIN,
  centredBookBox,
  fitCover,
  heroLayout,
  posterBookBox,
  posterPlace,
  posterReach,
  posterStep,
  heroMiddle,
  layerOpacity,
  wideHeroHeight,
  type HeroLayout,
} from '@/lib/home-hero';
import { testId } from '@/lib/test-id';

import {
  CENTRED_CAPTION_HEIGHT,
  HeroArrows,
  HeroCaption,
  HeroFades,
  POSTER_CAPTION_HEIGHT,
  WIDE_CAPTION_HEIGHT,
  heroInset,
  useHeroStage,
} from './hero-parts';
import { PAGE_DOTS_HEIGHT, PageDots } from './page-dots';
import { useHeroOpen } from './use-hero-open';
import { useHeroPager } from './use-hero-pager';

/** Room over a book with its words under it, and between the two. */
const HEAD = Spacing.three;
const UNDER_BOOK = 18;
const UNDER_DOTS = Spacing.two;

/** A centred hero's words are no wider than this, however wide the feed. */
const CENTRED_CAPTION_WIDTH = 560;

/** The poster's stage and the box its book is fitted in: the book, its words and the room round
 *  them where the words are under it, and a share of the window where they are beside it. */
function posterStage(layout: HeroLayout, width: number, windowHeight: number): { height: number; box: { width: number; height: number } } {
  if (layout === 'beside') {
    const height = wideHeroHeight(windowHeight);
    return { height, box: posterBookBox(width, height) };
  }
  const box = layout === 'centred' ? centredBookBox(windowHeight) : posterBookBox(width);
  const caption = layout === 'centred' ? CENTRED_CAPTION_HEIGHT : POSTER_CAPTION_HEIGHT;
  return { height: HEAD + box.height + UNDER_BOOK + caption + Spacing.two, box };
}

/** The poster's height in a feed `width` wide, dots and all, known ahead of it: the feed's header
 *  is given its height rather than measured. */
export function homePosterHeight(width: number, windowHeight: number, labelledSidebar: boolean): number {
  return posterStage(heroLayout(width, labelledSidebar), width, windowHeight).height + PAGE_DOTS_HEIGHT + UNDER_DOTS;
}

/** How far the blurred cover runs past the stage, so the blur's soft edge is never on it. */
const GLOW_SPILL = 60;
const GLOW_BLUR = 44;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

type ZoomHref = ReturnType<typeof useZoomHref>;

/** The front series' cover out of focus, as the stage's colour. */
function PosterGlow({ entry, index, position }: { entry: HomeHeroEntry; index: number; position: SharedValue<number> }) {
  const theme = useTheme();
  const uri = useResolvedAsset(entry.thumbnailUrl);
  const style = useAnimatedStyle(() => ({ opacity: layerOpacity(index, position.get()) }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background }, style]}>
      {uri !== undefined && <Image source={{ uri }} style={styles.glow} contentFit="cover" blurRadius={GLOW_BLUR} cachePolicy="memory-disk" />}
    </Animated.View>
  );
}

function PosterBook({
  entry,
  index,
  position,
  direct,
  layout,
  box,
  left,
  top,
  front,
  passed,
  count,
  testID,
  zoom,
  onPressIn,
  onPress,
  onStep,
}: {
  entry: HomeHeroEntry;
  index: number;
  position: SharedValue<number>;
  direct: boolean;
  layout: HeroLayout;
  box: { width: number; height: number };
  left: number;
  top: number;
  front: boolean;
  /** Before the front one beside the hero's words, where it is not drawn and lies over them. */
  passed: boolean;
  count: number;
  testID: string;
  /** The front book's part in the zoom the series page opens with: the view its rect is read off,
   *  whether its copy is in the air, and on iOS the system zoom's source over it. */
  zoom?: { sourceRef: RefObject<ViewInstance | null>; flying: boolean; href: ZoomHref; onId: (id: string | null) => void };
  onPressIn: () => void;
  onPress: () => void;
  onStep: (by: number) => void;
}) {
  const uri = useResolvedAsset(entry.thumbnailUrl);
  const [aspect, setAspect] = useState<number>(HERO_COVER_ASPECT);
  const book = useBookCover({
    bridgeId: entry.bridgeId,
    seriesId: entry.seriesId,
    direct,
    aspect,
    coverForm: entry.coverForm,
    readingDirection: entry.readingDirection,
  });
  const { width, height } = box;
  const step = posterStep(width);
  const style = useAnimatedStyle(() => {
    const away = index - position.get();
    const place = posterPlace(away, layout, step);
    return {
      opacity: place.opacity,
      // Scaled about its foot, so the row stands on one line.
      transform: [{ translateX: place.x * width }, { translateY: ((1 - place.scale) * height) / 2 }, { scale: place.scale }],
    };
  });
  const fitted = fitCover(aspect, box);
  const picture =
    uri === undefined ? null : (
      <Image
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        cachePolicy="memory-disk"
        onLoad={({ source }) => {
          if (source.width > 0 && source.height > 0) setAspect(clamp(source.width / source.height, 0.5, 1.6));
        }}
      />
    );
  return (
    <Animated.View
      pointerEvents={passed ? 'none' : 'box-none'}
      style={[styles.book, { left, top, width, height, zIndex: front ? 1 : 0 }, style]}>
      <Pressable
        ref={zoom?.sourceRef}
        collapsable={false}
        testID={testID}
        onPressIn={onPressIn}
        onPress={onPress}
        style={[fitted, zoom?.flying && styles.unseen]}
        {...(front
          ? {
              accessibilityRole: 'adjustable' as const,
              accessibilityLabel: `${entry.title}, details`,
              accessibilityValue: { text: `${index + 1} of ${count}` },
              accessibilityActions: [{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }],
              onAccessibilityAction: ({ nativeEvent }: { nativeEvent: { actionName: string } }) => {
                if (nativeEvent.actionName === 'increment') onStep(1);
                else if (nativeEvent.actionName === 'decrement') onStep(-1);
                else onPress();
              },
            }
          : { accessibilityRole: 'button' as const, accessibilityLabel: entry.title })}>
        {zoom?.href && (
          <View pointerEvents="none" style={styles.zoomAt}>
            <ZoomSource href={zoom.href} onId={zoom.onId} style={{ ...fitted, borderRadius: largeCoverRadius(book) }} />
          </View>
        )}
        <BookCoverArt book={book} aspect={aspect} cover={uri} recyclingKey={entry.key} picture={picture} />
      </Pressable>
    </Animated.View>
  );
}

/**
 * Comical Home's poster: what you are reading, the series in front as its cover whole, as the book
 * it is, over that cover's own colours out of focus, and the others smaller and fainter to either
 * side, a drag running along them. The series are `useHomeHeroEntries`': the History and Activity
 * tabs' own rows, what matters most in the middle, where the poster opens. Where the book stands
 * and where its words do is the feed's `heroLayout`.
 * `bleed` is how far the colours run up past the feed's content, under the bar, and `pulled` how
 * far the page is pulled down past its top, which they stretch up to fill: left where they were,
 * they ended in a hard edge over the page's own colour. Sideways they run on under a glass sidebar
 * (`useLeadBleed`), for the same reason.
 */
export function HomePoster({
  entries,
  width,
  bleed,
  pulled,
}: {
  entries: readonly HomeHeroEntry[];
  width: number;
  bleed: number;
  pulled?: SharedValue<number>;
}) {
  const testID = 'home-poster';
  const theme = useTheme();
  const dark = useActiveColorScheme() === 'dark';
  const { directOf } = useBridgeMap();
  const stage = useHeroStage(width);
  const leadBleed = useLeadBleed();
  const { height: windowHeight } = useWindowSize();
  const layout = heroLayout(width, useSidebarListsScopes());
  const beside = layout === 'beside';
  const { height: stageHeight, box } = posterStage(layout, width, windowHeight);
  const inset = heroInset(stage);
  const column = stage.width - inset.left - inset.right;
  const captionWidth = beside ? Math.min(440, column * 0.42) : layout === 'centred' ? Math.min(CENTRED_CAPTION_WIDTH, column) : column;
  // The front book's middle: the column's, or beside the words with the row running on from it.
  const frontX = beside ? inset.left + captionWidth + Spacing.five + box.width / 2 : inset.left + column / 2;
  const keys = useMemo(() => entries.map((entry) => entry.key), [entries]);
  const pager = useHeroPager({ keys, opens: heroMiddle(entries.length), pitch: box.width * posterStep(box.width), reach: 3 });
  const shown = entries[pager.index];
  // The front book's corner, for the zoom's copy of it: the book its card draws, at a volume's shape
  // until its picture says otherwise.
  const frontBook = useBookCover({
    bridgeId: shown?.bridgeId,
    seriesId: shown?.seriesId ?? '',
    direct: shown ? directOf(shown.bridgeId) : false,
    aspect: HERO_COVER_ASPECT,
    coverForm: shown?.coverForm,
    readingDirection: shown?.readingDirection,
  });
  const frontRef = useRef<ViewInstance>(null);
  const open = useHeroOpen(shown, frontRef, largeCoverRadius(frontBook));
  const backdropHeight = stageHeight + bleed;
  const stretch = useAnimatedStyle(() => ({
    transform: [{ scaleY: 1 + Math.max(0, pulled?.get() ?? 0) / backdropHeight }],
  }));
  if (!shown || !open) return null;

  const { opening, read, details } = open;
  const reach = posterReach(layout);
  const press = (index: number) => {
    if (!pager.tapped()) return;
    if (index === pager.index) details();
    else pager.goTo(index);
  };

  return (
    <View style={{ height: stageHeight + PAGE_DOTS_HEIGHT + UNDER_DOTS }} testID={testID}>
      <GestureDetector gesture={pager.pan}>
        <View style={{ width: stage.width, height: stageHeight, marginLeft: -stage.lead }}>
          <Animated.View pointerEvents="none" style={[styles.backdrop, { top: -bleed, left: -leadBleed }, stretch]}>
            {entries.map((entry, index) =>
              Math.abs(index - pager.index) <= 1 ? <PosterGlow key={entry.key} entry={entry} index={index} position={pager.position} /> : null,
            )}
            <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background, opacity: dark ? 0.35 : 0.5 }]} />
            <HeroFades foot={Math.round(stageHeight * 0.55)} />
          </Animated.View>
          {entries.map((entry, index) =>
            Math.abs(index - pager.index) <= reach ? (
              <PosterBook
                key={entry.key}
                entry={entry}
                index={index}
                position={pager.position}
                direct={directOf(entry.bridgeId)}
                layout={layout}
                box={box}
                left={frontX - box.width / 2}
                top={beside ? WIDE_BOOK_MARGIN : HEAD}
                front={index === pager.index}
                passed={beside && index < pager.index}
                count={entries.length}
                testID={testId(`${testID}.book`, entry.key)}
                zoom={index === pager.index ? { sourceRef: frontRef, flying: open.flying, href: open.zoomHref, onId: open.onZoomId } : undefined}
                onPressIn={index === pager.index ? () => open.pressIn('details') : noop}
                onPress={() => press(index)}
                onStep={(by) => pager.goTo(pager.index + by)}
              />
            ) : null,
          )}
          <HeroCaption
            entry={shown}
            opening={opening}
            size={beside ? 'wide' : layout === 'centred' ? 'centred' : 'poster'}
            onPressIn={open.pressIn}
            onRead={read}
            onDetails={details}
            testID={testID}
            style={
              beside
                ? [styles.caption, { left: inset.left, width: captionWidth, bottom: WIDE_BOOK_MARGIN }]
                : [styles.caption, { left: frontX - captionWidth / 2, width: captionWidth, top: HEAD + box.height + UNDER_BOOK }]
            }
          />
          <HeroArrows
            pager={pager}
            count={entries.length}
            lead={stage.lead}
            trail={stage.trail}
            over={beside ? WIDE_BOOK_MARGIN + WIDE_CAPTION_HEIGHT : undefined}
            middle={layout === 'centred' ? HEAD + box.height / 2 : undefined}
            testID={testID}
          />
        </View>
      </GestureDetector>
      <PageDots count={entries.length} page={pager.index} onPage={pager.goTo} />
    </View>
  );
}

const noop = () => {};

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden', transformOrigin: 'bottom' },
  glow: { position: 'absolute', left: -GLOW_SPILL, right: -GLOW_SPILL, top: -GLOW_SPILL, bottom: -GLOW_SPILL },
  book: { position: 'absolute', alignItems: 'center', justifyContent: 'flex-end' },
  zoomAt: { position: 'absolute', left: 0, top: 0 },
  unseen: { opacity: 0 },
  caption: { position: 'absolute' },
});
