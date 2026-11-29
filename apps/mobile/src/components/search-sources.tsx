import { StyleSheet, View } from 'react-native';

import { SourceCards } from '@/components/source-cards';
import { Spacing } from '@/constants/theme';
import type { Bridge } from '@/data/types';
import { useContentWidth } from '@/hooks/use-content-width';

/**
 * The search tab's landing, before anything is typed: what the search can look in, as cards
 * (`SourceCards`), the way Music opens its search on categories, the one being searched outlined.
 * The scope menu in the bar does the same; this is where it can be seen.
 */
export function SearchSources({
  bridges,
  selectedId,
  onSelect,
}: {
  bridges: readonly Bridge[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const width = useContentWidth();
  if (bridges.length === 0) return null;
  return (
    <View style={styles.section}>
      <SourceCards sources={bridges} selectedId={selectedId} onSelect={onSelect} columns={columnsFor(width)} />
    </View>
  );
}

/** Two across a phone, more as the window widens, each card about as wide as a phone's. */
function columnsFor(width: number): number {
  if (width >= 900) return 4;
  if (width >= 600) return 3;
  return 2;
}

const styles = StyleSheet.create({
  section: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.four,
  },
});
