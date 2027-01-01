import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SheetScroll } from '@/components/catalog-search';
import { HighlighterIcon } from '@/components/icons/ui-icons';
import { useOverlay } from '@/components/overlay/overlay';
import { inReadingOrder } from '@/components/reader/text-marks';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import type { ApiCollectionPassageItem } from '@/data/api';
import { collectionItemsQuery } from '@/data/queries';
import { useDataSource, useMockActive } from '@/data/source';
import { useTheme } from '@/hooks/use-theme';

/** The colour a highlight is painted in on the page, for the mark beside a passage listed here. */
const MARK = 'rgba(255, 212, 0, 0.9)';
const NOTED = 'rgba(214, 140, 0, 0.95)';

/**
 * Everything the reader marked in one book, as the book is read: under each chapter, its passages
 * in their order, each with the note kept with it. A passage pressed is where the reader goes.
 */
export function PassageList({
  bridgeId,
  seriesId,
  chapters,
  onOpen,
}: {
  bridgeId: string;
  seriesId: string;
  /** The book's chapters in reading order, for the order of the list and each chapter's name now. */
  chapters: readonly { id: string; name: string }[];
  onOpen: (passage: ApiCollectionPassageItem) => void;
}) {
  const ds = useDataSource();
  const mock = useMockActive();
  const theme = useTheme();
  const { closeTop } = useOverlay();
  const { data, isPending } = useQuery(collectionItemsQuery(ds, mock, { type: 'passage', series: `${bridgeId}:${seriesId}` }));
  const passages = useMemo(
    () =>
      inReadingOrder(
        (data ?? []).filter((item): item is ApiCollectionPassageItem => item.type === 'passage'),
        chapters.map((c) => c.id),
      ),
    [data, chapters],
  );
  const names = useMemo(() => new Map(chapters.map((c) => [c.id, c.name])), [chapters]);

  return (
    <View style={styles.body}>
      <ThemedText type="subtitle">Highlights</ThemedText>
      <SheetScroll>
        {passages.length === 0 ? (
          <ThemedText testID="passage-list.empty" themeColor="textSecondary" style={styles.empty}>
            {isPending ? 'Loading…' : 'Nothing highlighted in this book yet. Select some text and choose Highlight.'}
          </ThemedText>
        ) : (
          passages.map((passage, i) => {
            const opensChapter = i === 0 || passages[i - 1]!.chapterId !== passage.chapterId;
            return (
              <View key={passage.id}>
                {opensChapter ? (
                  <ThemedText type="smallBold" themeColor="textSecondary" numberOfLines={1} style={styles.chapter}>
                    {names.get(passage.chapterId) ?? passage.chapterName ?? 'Chapter'}
                  </ThemedText>
                ) : null}
                <Pressable
                  testID={`passage-list.row.${i}`}
                  accessibilityRole="button"
                  accessibilityHint="Opens the book at this passage"
                  onPress={() => {
                    closeTop();
                    onOpen(passage);
                  }}
                  style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.backgroundSelected }]}>
                  <View style={[styles.bar, { backgroundColor: passage.note ? NOTED : MARK }]} />
                  <View style={styles.words}>
                    <ThemedText numberOfLines={4}>{passage.text}</ThemedText>
                    {passage.note ? (
                      <ThemedText type="small" themeColor="textSecondary" numberOfLines={3}>
                        {passage.note}
                      </ThemedText>
                    ) : null}
                  </View>
                </Pressable>
              </View>
            );
          })
        )}
      </SheetScroll>
    </View>
  );
}

/** The reader bar's button for the list, where the bar is the app's own. */
export function HighlightsControl({ onPress, color = '#fff' }: { onPress: () => void; color?: string }) {
  return (
    <Pressable
      testID="reader.highlights.open"
      hitSlop={12}
      onPress={(e) => {
        // Web: the list hands focus back to what opened it, and a focused button takes the keys
        // that turn the page. A passage picked is read with them, so the button lets go first.
        (e.currentTarget as unknown as { blur?: () => void }).blur?.();
        onPress();
      }}
      style={styles.control}
      accessibilityRole="button"
      accessibilityLabel="Highlights">
      <HighlighterIcon color={color} size={20} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { gap: Spacing.three },
  empty: { paddingVertical: Spacing.four },
  chapter: { paddingTop: Spacing.three, paddingBottom: Spacing.one },
  row: { flexDirection: 'row', gap: Spacing.three, paddingVertical: Spacing.two, paddingRight: Spacing.two, borderRadius: 8 },
  bar: { width: 3, borderRadius: 2 },
  words: { flex: 1, gap: Spacing.one },
  control: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
});
