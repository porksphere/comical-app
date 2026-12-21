import { StyleSheet, View, type ViewProps, type ViewStyle } from 'react-native';

import { GLASS_BLUR } from '@/hooks/use-glass-chrome';
import { useTheme } from '@/hooks/use-theme';

/** The bar capsules' height, and so their corner. */
export const GLASS_CONTROL_HEIGHT = 36;
/** The search field the shell stands at the trailing end of every tab's bare bar (`ShellSearchField`). */
export const SHELL_SEARCH_WIDTH = 240;
/** What a bar's row keeps clear at its trailing end for that field. */
export const SHELL_SEARCH_RESERVE = SHELL_SEARCH_WIDTH + 12;

const blur = (px: number, saturate: number) =>
  GLASS_BLUR ? ({ backdropFilter: `blur(${px}px) saturate(${saturate})` } as ViewStyle) : null;
// Barely saturated: at the panel's 1.8 a capsule over a cover took on its colours.
const CAPSULE_BLUR = blur(20, 1.2);
const PANEL_BLUR = blur(40, 1.8);

/**
 * A surface of the desktop chrome, over a blur of whatever is behind it. `panel` is the sidebar's:
 * a wash with a hairline edge, heavier and shadowed. A capsule is plainer: a flat fill, a hairline
 * and a shadow of a pixel or two. Lit from above, with a gradient, a highlight along its top and a
 * deep shadow, it read as imitation glass. Without a blur to stand on (Android) either is the
 * opaque panel colour, since a wash alone would leave its rows over the page's own content.
 */
export function GlassSurface({ panel, style, ...props }: ViewProps & { panel?: boolean }) {
  const theme = useTheme();
  const capsule = GLASS_BLUR && !panel;
  return (
    <View
      {...props}
      style={[
        styles.glass,
        capsule
          ? {
              backgroundColor: theme.glassFill,
              borderColor: theme.glassCapsuleEdge,
              boxShadow: `0 1px 3px ${theme.glassShadow}`,
            }
          : { backgroundColor: GLASS_BLUR ? theme.glassPanel : theme.backgroundPanel, borderColor: theme.glassEdge },
        panel ? PANEL_BLUR : CAPSULE_BLUR,
        panel && styles.panel,
        style,
      ]}
    />
  );
}

/**
 * A bare bar's capsule: its title, or a control. `art` is for one that leads with a picture, which
 * sits in the capsule's end the way a picture sits in a round button, the same margin all round.
 */
export function GlassCapsule({ art, round, style, ...props }: ViewProps & { art?: boolean; round?: boolean }) {
  return (
    <GlassSurface {...props} style={[styles.capsule, art && styles.capsuleWithArt, round && styles.round, style]} />
  );
}

const styles = StyleSheet.create({
  glass: {
    borderWidth: 1,
  },
  // Shrinks before the bar's trailing controls do.
  capsule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
    height: GLASS_CONTROL_HEIGHT,
    paddingHorizontal: 14,
    borderRadius: GLASS_CONTROL_HEIGHT / 2,
  },
  capsuleWithArt: {
    paddingLeft: 3,
  },
  // A capsule that is one icon: a circle.
  round: {
    width: GLASS_CONTROL_HEIGHT,
    paddingHorizontal: 0,
    justifyContent: 'center',
    flexShrink: 0,
  },
  panel: {
    boxShadow: '0 8px 32px rgba(0,0,0,0.28)',
  },
});
