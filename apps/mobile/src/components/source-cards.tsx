import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { BridgeThumb } from '@/components/bridge-thumb';
import { ThemedText } from '@/components/themed-text';
import { ContinuousCorner, Spacing } from '@/constants/theme';
import { COMICAL_BRIDGE_ID, COMICAL_ICON } from '@/data/selected-bridge';
import type { Bridge } from '@/data/types';
import { useCoverGlow } from '@/hooks/use-cover-glow';
import { useHovered } from '@/hooks/use-hovered';
import { useActiveColorScheme, useTheme } from '@/hooks/use-theme';
import { sourceTint } from '@/lib/source-tint';
import { useTitleFont } from '@/lib/title-font';

/** How much of a source's colour its card takes, over the page: dark grounds carry more of it. */
const TINT_SHARE = { dark: 0.24, light: 0.14 } as const;

/**
 * What a search can be pointed at, as cards: Everything, then each source, each card tinted from its
 * source's picture and the one being searched outlined. The iOS search tab's landing, and the panel
 * under the desktop's search field. `columns` is the caller's: a card's width is its column's, by
 * flex, so a fold resizes the cells and never the cards a render late.
 */
export function SourceCards({
  sources,
  selectedId,
  onSelect,
  columns,
  size = 'regular',
  title = 'Search a source',
  testIDPrefix = 'search.source',
}: {
  sources: readonly Bridge[];
  selectedId: string;
  onSelect: (id: string) => void;
  columns: number;
  /** `compact` for the desktop's panel: smaller cards, the same shape. */
  size?: 'regular' | 'compact';
  title?: string;
  testIDPrefix?: string;
}) {
  const titleFont = useTitleFont();
  const metrics = size === 'compact' ? COMPACT : REGULAR;
  const cell = { width: `${100 / columns}%` as const, padding: metrics.gap / 2 };
  return (
    <View style={styles.section}>
      <ThemedText style={[styles.title, { fontSize: metrics.title }, titleFont ? { fontFamily: titleFont } : null]}>
        {title}
      </ThemedText>
      <View style={[styles.grid, { margin: -metrics.gap / 2 }]}>
        <View style={cell}>
          <SourceCard
            id={COMICAL_BRIDGE_ID}
            name="Everything"
            icon={COMICAL_ICON}
            selected={selectedId === COMICAL_BRIDGE_ID}
            onPress={() => onSelect(COMICAL_BRIDGE_ID)}
            metrics={metrics}
            testID={`${testIDPrefix}.${COMICAL_BRIDGE_ID}`}
          />
        </View>
        {sources.map((b) => (
          <View key={b.id} style={cell}>
            <SourceCard
              id={b.id}
              name={b.name}
              thumbnail={b.thumbnail}
              selected={selectedId === b.id}
              onPress={() => onSelect(b.id)}
              metrics={metrics}
              testID={`${testIDPrefix}.${b.id}`}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

type Metrics = { height: number; icon: number; iconRadius: number; radius: number; pad: number; name: number; gap: number; title: number };
const REGULAR: Metrics = { height: 104, icon: 40, iconRadius: 10, radius: 18, pad: 12, name: 16, gap: Spacing.three - 4, title: 22 };
const COMPACT: Metrics = { height: 84, icon: 30, iconRadius: 8, radius: 14, pad: 10, name: 13, gap: 10, title: 17 };

function SourceCard({
  name,
  thumbnail,
  icon,
  selected,
  onPress,
  metrics,
  testID,
}: {
  id: string;
  name: string;
  thumbnail?: string;
  icon?: number;
  selected: boolean;
  onPress: () => void;
  metrics: Metrics;
  testID: string;
}) {
  const theme = useTheme();
  const scheme = useActiveColorScheme();
  const glow = useCoverGlow(thumbnail);
  const { hovered, onHoverIn, onHoverOut } = useHovered();
  const ground = glow ? sourceTint(glow.foot, theme.background, TINT_SHARE[scheme]) : theme.backgroundElement;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      onHoverIn={onHoverIn}
      onHoverOut={onHoverOut}
      accessibilityRole="button"
      accessibilityLabel={selected ? `${name}, searching` : `Search ${name}`}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.card,
        ContinuousCorner,
        {
          height: metrics.height,
          borderRadius: metrics.radius,
          padding: metrics.pad,
          backgroundColor: ground,
          borderColor: selected ? theme.accent : 'transparent',
        },
        hovered && styles.hovered,
        pressed && styles.pressed,
      ]}>
      <BridgeThumb
        uri={thumbnail}
        source={icon}
        label={name}
        size={metrics.icon}
        style={[ContinuousCorner, { borderRadius: metrics.iconRadius }]}
      />
      <ThemedText numberOfLines={1} style={[styles.name, { fontSize: metrics.name }]}>
        {name}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.three - 4,
  },
  title: {
    lineHeight: 30,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  card: {
    justifyContent: 'space-between',
    borderWidth: 1.5,
    overflow: 'hidden',
    ...(Platform.OS === 'web' ? { cursor: 'pointer' as const } : null),
  },
  name: {
    fontWeight: '600',
  },
  hovered: { opacity: 0.85 },
  pressed: { opacity: 0.6 },
});
