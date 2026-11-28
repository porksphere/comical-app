import { StyleSheet, View } from 'react-native';

import { SourceCards } from '@/components/source-cards';
import { Spacing } from '@/constants/theme';
import { COMICAL_BRIDGE_ID } from '@/data/selected-bridge';
import type { Bridge } from '@/data/types';
import { useContentWidth } from '@/hooks/use-content-width';

/**
 * The search tab's landing, before anything is typed: what the search can look in, as cards
 * (`SourceCards`), the way Music opens its search on categories. The scope menu in the bar does the
 * same; this is where it can be seen. It shows while the search is on Everything, which its card
 * says.
 */
export function SearchSources({ bridges, onSelect }: { bridges: readonly Bridge[]; onSelect: (id: string) => void }) {
  const width = useContentWidth();
  if (bridges.length === 0) return null;
  return (
    <View style={styles.section}>
      <SourceCards sources={bridges} selectedId={COMICAL_BRIDGE_ID} onSelect={onSelect} columns={columnsFor(width)} />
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
