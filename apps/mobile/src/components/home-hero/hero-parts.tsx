import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import type { HeroOpening } from './opening';
import { AboutIcon, ChevronLeftIcon, ChevronRightIcon, ReadingIcon } from '@/components/icons/ui-icons';
import { ThemedText } from '@/components/themed-text';
import { Motion, Shape } from '@/constants/material';
import { Spacing, TopLevelGutter } from '@/constants/theme';
import { useCenterInset, useSideInsets } from '@/hooks/use-content-width';
import type { HomeHeroEntry } from '@/hooks/use-home-hero';
import { usePointerFine } from '@/hooks/use-responsive';
import { useRipple } from '@/hooks/use-ripple';
import { useTheme } from '@/hooks/use-theme';
import { historyProgress } from '@/lib/history-sub';
import { useScrollbarGutter } from '@/lib/scrollbar-gutter';
import { useTitleFontFor } from '@/lib/title-font';

import type { HeroPager } from './use-hero-pager';

/** The poster's stage: it runs edge to edge of the pane, under the safe area's sides and
 *  the web's centring margins, while what is read on it stands in the feed's column. */
export function useHeroStage(width: number): { width: number; lead: number; trail: number } {
  const sides = useSideInsets();
  const centre = useCenterInset(sides);
  const gutter = useScrollbarGutter();
  return useMemo(
    () => ({ width: width + sides.left + sides.right - gutter, lead: sides.left + centre, trail: sides.right + centre }),
    [width, sides.left, sides.right, centre, gutter],
  );
}

const BUTTON = 48;
const MATERIAL = Platform.OS === 'android';

type CaptionSize = 'poster' | 'wide';

/** A poster's words under its book, from the title's top to the button's foot: given, so the
 *  hero's height is known before any of it is laid out. */
export const POSTER_CAPTION_HEIGHT = 16 + 6 + 30 + 4 + 20 + 8 + 3 + 14 + BUTTON;

/**
 * What a hero says of the series in front and the buttons that open it: whether it is being read or
 * has chapters waiting, its title, where reading it goes, how far through that chapter it was left,
 * and Resume (or Read) beside its details.
 */
export function HeroCaption({
  entry,
  opening,
  size,
  onPressIn,
  onRead,
  onDetails,
  testID,
  style,
}: {
  entry: HomeHeroEntry;
  opening: HeroOpening;
  size: CaptionSize;
  /** As the finger comes down on either button: what warms its fetch and measures its zoom. */
  onPressIn: (what: 'read' | 'details') => void;
  onRead: () => void;
  onDetails: () => void;
  /** The hero's own id: its buttons are `<testID>.resume` and `<testID>.details`. */
  testID: string;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const titleFont = useTitleFontFor(entry.title);
  const centred = size === 'poster';
  const progress = entry.history ? historyProgress(entry.history) : undefined;
  const verb = opening.resumes ? 'Resume' : 'Read';
  return (
    <View style={[centred && styles.centred, style]}>
      <View style={styles.eyebrow}>
        {entry.unread > 0 && (
          <View style={[styles.badge, { backgroundColor: theme.badgeNew }]}>
            <ThemedText style={[styles.badgeText, { color: theme.badgeNewOn }]}>{entry.unread > 99 ? '99+' : entry.unread} NEW</ThemedText>
          </View>
        )}
        <ThemedText themeColor="textSecondary" style={styles.eyebrowText}>
          {opening.resumes ? 'CONTINUE READING' : 'NEW CHAPTERS'}
        </ThemedText>
      </View>
      <ThemedText
        numberOfLines={centred ? 1 : 2}
        style={[TITLE[size], centred && styles.centredText, titleFont ? { fontFamily: titleFont } : undefined]}>
        {entry.title}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={[styles.meta, centred && styles.centredText]}>
        {[opening.bridgeName, opening.detail].filter(Boolean).join(' · ')}
      </ThemedText>
      <View style={[styles.track, centred && styles.centredTrack, progress !== undefined && { backgroundColor: theme.hairline }]}>
        {progress !== undefined && <View style={[styles.fill, { width: `${Math.round(progress * 100)}%`, backgroundColor: theme.text }]} />}
      </View>
      <View style={styles.buttons}>
        <HeroButton
          testID={`${testID}.resume`}
          accessibilityLabel={`${verb} ${entry.title}`}
          onPressIn={() => onPressIn('read')}
          onPress={onRead}
          fill={theme.text}
          ink={theme.background}
          style={styles.read}>
          <ReadingIcon color={theme.background} size={MATERIAL ? 20 : 19} />
          <ThemedText style={[MATERIAL ? styles.materialReadLabel : styles.readLabel, { color: theme.background }]}>{verb}</ThemedText>
        </HeroButton>
        <HeroButton
          testID={`${testID}.details`}
          accessibilityLabel={`${entry.title}, details`}
          onPressIn={() => onPressIn('details')}
          onPress={onDetails}
          fill={MATERIAL ? theme.chipFill : theme.backgroundSelected}
          ink={MATERIAL ? theme.chipText : theme.text}
          style={styles.details}>
          <AboutIcon color={MATERIAL ? theme.chipText : theme.text} size={21} />
        </HeroButton>
      </View>
    </View>
  );
}

/** A caption's button. On Android it presses as the series page's actions do: round at rest,
 *  squaring off under the finger on the spatial spring, with the ripple where elsewhere it dims. */
function HeroButton({
  testID,
  fill,
  ink,
  style,
  children,
  onPressIn,
  ...press
}: Pick<PressableProps, 'accessibilityLabel' | 'onPress' | 'onPressIn'> & {
  testID: string;
  fill: string;
  ink: string;
  style: ViewStyle;
  children: ReactNode;
}) {
  const pressed = useSharedValue(0);
  const corner = useAnimatedStyle(() => ({ borderRadius: BUTTON / 2 - pressed.value * (BUTTON / 2 - Shape.large) }));
  const ripple = useRipple({ on: ink });
  if (!MATERIAL) {
    return (
      <Pressable
        {...press}
        testID={testID}
        onPressIn={onPressIn}
        accessibilityRole="button"
        style={({ pressed: down }) => [style, { backgroundColor: fill }, down && styles.pressed]}>
        {children}
      </Pressable>
    );
  }
  return (
    <Animated.View style={[styles.clip, corner]}>
      <Pressable
        {...press}
        testID={testID}
        accessibilityRole="button"
        onPressIn={(e) => {
          pressed.set(withSpring(1, Motion.spatial.fast));
          onPressIn?.(e);
        }}
        onPressOut={() => pressed.set(withSpring(0, Motion.spatial.default))}
        android_ripple={ripple}
        style={[style, styles.square, { backgroundColor: fill }]}>
        {children}
      </Pressable>
    </Animated.View>
  );
}

/** The poster's colours going into the page under them, in the page's own colour. Out of focus
 *  they are even enough to read the bar's title and selectors on as they are. */
export function HeroFades({ foot }: { foot: number }) {
  const { background } = useTheme();
  return (
    <LinearGradient
      pointerEvents="none"
      style={[styles.fadeFoot, { height: foot }]}
      colors={[`${background}00`, `${background}8C`, `${background}E6`, background]}
      locations={[0, 0.4, 0.7, 1]}
    />
  );
}

/** The next and the previous series, for a mouse: a finger drags the hero, and a wheel scrolls the
 *  feed under it. */
export function HeroArrows({ pager, count, lead, trail, testID }: { pager: HeroPager; count: number; lead: number; trail: number; testID: string }) {
  const theme = useTheme();
  const fine = usePointerFine();
  if (!fine || count < 2) return null;
  const arrow = (to: number, side: ViewStyle, id: string, label: string, Icon: typeof ChevronLeftIcon) =>
    to < 0 || to >= count ? null : (
      <Pressable
        testID={`${testID}.${id}`}
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => pager.goTo(to)}
        style={({ pressed }) => [styles.arrow, side, { backgroundColor: theme.backgroundSelected }, pressed && styles.pressed]}>
        <Icon color={theme.text} size={20} strokeWidth={2.4} />
      </Pressable>
    );
  return (
    <>
      {arrow(pager.index - 1, { left: lead + Spacing.two }, 'previous', 'Previous series', ChevronLeftIcon)}
      {arrow(pager.index + 1, { right: trail + Spacing.two }, 'next', 'Next series', ChevronRightIcon)}
    </>
  );
}

/** How far a hero's words stand in from the stage's edges: the feed's column, and its gutter. */
export const heroInset = (stage: { lead: number; trail: number }) => ({ left: stage.lead + TopLevelGutter, right: stage.trail + TopLevelGutter });

const TITLE = StyleSheet.create({
  poster: { fontSize: 24, lineHeight: 30 },
  wide: { fontSize: 40, lineHeight: 48 },
});

const styles = StyleSheet.create({
  centred: { alignItems: 'center' },
  centredText: { textAlign: 'center' },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, height: 16, marginBottom: 6 },
  eyebrowText: { fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 1 },
  badge: { paddingHorizontal: 6, borderRadius: 5, height: 16, justifyContent: 'center' },
  badgeText: { fontSize: 11, lineHeight: 14, fontWeight: '900', letterSpacing: 0.4 },
  meta: { marginTop: 4 },
  track: { height: 3, borderRadius: 1.5, marginTop: Spacing.two, alignSelf: 'stretch', overflow: 'hidden' },
  centredTrack: { alignSelf: 'center', width: 200 },
  fill: { height: '100%', borderRadius: 1.5 },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  read: {
    height: BUTTON,
    borderRadius: BUTTON / 2,
    paddingHorizontal: Spacing.four + Spacing.one,
    minWidth: 150,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  readLabel: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  // Material's title medium, the series page's Read.
  materialReadLabel: { fontSize: 16, lineHeight: 24, fontWeight: '500', letterSpacing: 0.15 },
  details: { width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.72 },
  clip: { overflow: 'hidden' },
  square: { borderRadius: 0 },
  fadeFoot: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  arrow: {
    position: 'absolute',
    top: '38%',
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? { cursor: 'pointer' as const } : {}),
  },
});
