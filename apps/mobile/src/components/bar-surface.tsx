import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, type ViewProps } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
  type AnimatedProps,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBarScrolled, useManagesBar } from '@/components/bar-scrolled';
import { useLeadBleed } from '@/hooks/use-content-width';
import { useTheme } from '@/hooks/use-theme';
import { focusMarks } from '@/lib/focus-nav';
import { windowDragRegion } from '@/lib/window-controls';

// The bare bar's fade, as (share of the bar's height, share of the page's colour): eased out at the
// foot. A straight ramp stopped dead at the bar's bottom edge, and over a poster's colour that
// corner in the brightness read as a line across the page. A tint and no more: from the page's
// whole colour at the top it was a dark band the covers scrolled into.
const BARE_FADE = [
  [0, 0.4],
  [0.2, 0.34],
  [0.4, 0.24],
  [0.6, 0.13],
  [0.8, 0.04],
  [1, 0],
] as const;
const alphaHex = (alpha: number) =>
  Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0');

/**
 * Android's bars are Material's top app bar: no rule under them, the page's surface over the top
 * of the page and the container tone once content is under them (`bar-scrolled`).
 */
export const MATERIAL_BARS = Platform.OS === 'android';

/** The fill of a Material bar with content under it, and of a heading pinned beneath one. */
export function useRaisedBarFill(): string {
  return useTheme().backgroundElement;
}

/**
 * The shell every top bar in the app is built on: the safe-area top padding, the hairline bottom
 * border, and the bar's background — a flat, fully opaque `theme.background`, the same colour as the
 * page itself, so a bar reads as the page continuing rather than as a surface laid over it.
 *
 * It exists so the bars can't drift. They used to each hand-roll this, and the Search screen's bars
 * came out visibly different from Browse's. Anything that changes how a bar reads — its fill, the
 * divider — changes here once and every top bar inherits it. The one bar that isn't a `BarSurface`
 * is the bottom tab bar (it can't be — see `app-tabs`), which paints the same `theme.background`.
 *
 * These bars were frosted until recently: a real blur (iOS `UIVisualEffectView` / web
 * `backdrop-filter`) under a partial scrim of the bar's own colour, with a solid fallback on Android,
 * so content scrolled under them and showed through. That's gone, deliberately — the bars are now
 * plainly opaque, and content that passes behind one is simply hidden. (One bar gives its surface
 * up for a while: Browse's, over a flat hero at the top of Comical Home, by a style of its own.)
 *
 * Deliberately NOT opinionated about layout: bars differ genuinely (an overlaid bar the content
 * scrolls under vs. an in-flow one; a title row vs. selectors vs. a search field), so positioning and
 * content stay with the caller via `style` + `children`. An Animated.View, so a caller can hand it a
 * Reanimated style for a collapsing/sliding bar (Browse, Search) without a second wrapper.
 *
 * `bare` is the desktop's bar (`useGlassChrome`): no fill and no rule, since its title and controls
 * stand in glass capsules of their own. The page fades out under it instead, a soft edge that keeps
 * what scrolls past from reading against the capsules and the window's own buttons. `fadeStyle` is
 * that fade's, for a screen that goes without it for a while: Home's, over its poster.
 */
export function BarSurface({
  children,
  style,
  safeAreaTop = true,
  bare = false,
  surface,
  fadeStyle,
}: {
  children?: ReactNode;
  /** Positioning + any animated transform/border for this particular bar. Accepts Reanimated styles
   *  (a collapsing bar's translate, an animated hairline/shadow), hence Animated.View's own style type. */
  style?: AnimatedProps<ViewProps>['style'];
  /** Pads the status bar out of the content's way. True for a bar at the top of the SCREEN; pass
   *  false for a secondary bar stacked BELOW one (e.g. Search's filter bar), which would otherwise
   *  add the inset a second time and sit too tall. */
  safeAreaTop?: boolean;
  bare?: boolean;
  /** How much of its surface a Material bar has, 0 to 1: Browse's, bare over a flat hero at the
   *  top of the page. Elsewhere the caller's `style` takes the fill away. */
  surface?: SharedValue<number>;
  fadeStyle?: AnimatedProps<ViewProps>['style'];
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const raisedFill = useRaisedBarFill();
  const scrolled = useBarScrolled();
  // A bar stacked under another follows the one above; only that one asks the list to report.
  useManagesBar(MATERIAL_BARS && safeAreaTop);
  const raise = useDerivedValue(() => withTiming(scrolled ? 1 : 0, { duration: BAR_FILL_MS }), [scrolled]);
  const materialFill = useAnimatedStyle(() => {
    const fill = interpolateColor(raise.value, [0, 1], [theme.background, raisedFill]);
    return {
      backgroundColor: surface ? interpolateColor(surface.value, [0, 1], [`${theme.background}00`, fill]) : fill,
    };
  }, [theme.background, raisedFill, surface]);
  const leadBleed = useLeadBleed();
  return (
    <Animated.View
      {...chromeMark}
      // A bar at the top of the window is what moves it, where the window has no title bar.
      {...(safeAreaTop ? windowDragRegion : {})}
      // box-none so the bar's own controls stay tappable while taps outside them fall through.
      pointerEvents="box-none"
      style={[
        styles.bar,
        {
          // On the bar's own view rather than an absolute-fill layer behind it: a flat colour needs
          // nothing to sample, so the extra view the frosted version required (a blur that had to
          // sit UNDER the content) buys nothing now.
          backgroundColor: bare ? 'transparent' : theme.background,
          paddingTop: safeAreaTop ? insets.top : 0,
          // `barHairline`, not the generic `hairline`: with the bar painted the page's own colour
          // this line is the only thing marking it off, so it carries more weight than a card edge.
          // The bottom tab bar draws its top edge with the same token — one divider, one value.
          // A caller's `style` lands after this, so a bar that has to YIELD its rule (a pinned
          // section heading sits flush beneath and carries the edge for the pair) overrides the
          // colour from an animated style rather than toggling a prop through React state — see
          // StickySectionHeader's `pinnedValue`.
          borderBottomColor: bare ? 'transparent' : theme.barHairline,
        },
        MATERIAL_BARS && !bare && materialFill,
        style,
        MATERIAL_BARS && styles.unruled,
      ]}>
      {bare ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { left: -leadBleed }, fadeStyle]}>
          <LinearGradient
            colors={BARE_FADE.map(([, alpha]) => `${theme.background}${alphaHex(alpha)}`) as [string, string, ...string[]]}
            locations={BARE_FADE.map(([at]) => at) as [number, number, ...number[]]}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
      {children}
    </Animated.View>
  );
}

const chromeMark = focusMarks('chrome');

const BAR_FILL_MS = 200;

const styles = StyleSheet.create({
  bar: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  unruled: {
    borderBottomWidth: 0,
  },
});
