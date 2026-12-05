import { Image } from 'expo-image';
import { type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useActiveColorScheme, useTheme } from '@/hooks/use-theme';
import { tonalTile } from '@/lib/material-colors';

/** Side of the rounded artwork/glyph tile that leads a settings list row. Sized to sit inside the
 *  row's `RowHeight` without growing it. Android's is Material's 40dp leading avatar, a circle, as
 *  Android's own Settings leads its rows. */
const MATERIAL = Platform.OS === 'android';
const ICON_SIZE = MATERIAL ? 40 : 28;
const GLYPH = MATERIAL ? 20 : 16;

/**
 * The leading tile on a Bridges/Trackers/Registries row: a bridge's own icon where it has one
 * (`BridgeSummary.info.iconUrl`), and otherwise a glyph on a tinted rounded square.
 *
 * The fallback is not optional decoration — it's what keeps the column aligned. A list where only
 * SOME rows carry artwork would have the rest of its labels start at a different x, which reads as
 * broken rather than as sparse.
 */
export function RowIcon({
  uri,
  fallback,
  bare,
  tint,
}: {
  uri?: string | undefined;
  fallback: (color: string, size: number) => ReactNode;
  /** The glyph without its tile, at the tile's size (a state, not a picture). */
  bare?: boolean;
  /** The tile's colour, the glyph white on it (`SettingsIcon.tint`). */
  tint?: string | undefined;
}) {
  const theme = useTheme();
  const scheme = useActiveColorScheme();
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={[styles.tile, { backgroundColor: theme.tileWash }]}
        contentFit="cover"
        // Icons are tiny and near-always cached; a transition here just makes the list flicker on
        // every scroll-back.
        transition={0}
        accessibilityIgnoresInvertColors
      />
    );
  }
  if (bare) return <View style={[styles.tile, styles.fallback]}>{fallback(theme.textSecondary, MATERIAL ? 24 : 20)}</View>;
  const tonal = tint ? tonalTile(tint, scheme) : null;
  return (
    <View style={[styles.tile, styles.fallback, { backgroundColor: tonal?.fill ?? tint ?? theme.tileWash }]}>
      {fallback(tonal?.ink ?? (tint ? '#FFFFFF' : theme.textSecondary), GLYPH)}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    borderRadius: MATERIAL ? ICON_SIZE / 2 : Spacing.two,
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
