import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SheetScroll } from '@/components/catalog-search';
import { ChapterItemIcon, PageItemIcon } from '@/components/icons/collection-icons';
import { useOverlay } from '@/components/overlay/overlay';
import { savedInReadingOrder } from '@/components/reader/saved-order';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import type { ApiSavedItem } from '@/data/api';
import { collectionItemsQuery } from '@/data/queries';
import { useDataSource, useMockActive } from '@/data/source';
import { useCollectedPageUris } from '@/hooks/use-collected-page-uris';
import { useResolvedAsset } from '@/hooks/use-resolved-asset';
import { useTheme } from '@/hooks/use-theme';

const THUMB_W = 40;
const THUMB_H = 56;

/**
 * The pages and chapters of one series the reader saved, as the series is read, each under its
 * chapter's name. One pressed is where the reader goes. One the library can no longer place is
 * listed and says so, and goes nowhere.
 */
export function SavedList({
  bridgeId,
  seriesId,
  chapters,
  onOpen,
}: {
  bridgeId: string;
  seriesId: string;
  /** The series' chapters in reading order, for the order of the list and each chapter's name now. */
  chapters: readonly { id: string; name: string }[];
  onOpen: (item: ApiSavedItem) => void;
}) {
  const ds = useDataSource();
  const mock = useMockActive();
  const { closeTop } = useOverlay();
  const { data, isPending } = useQuery(collectionItemsQuery(ds, mock, { series: `${bridgeId}:${seriesId}` }));
  const saved = useMemo(
    () =>
      savedInReadingOrder(
        (data ?? []).filter((item): item is ApiSavedItem => item.type === 'page' || item.type === 'chapter'),
        chapters.map((c) => c.id),
      ),
    [data, chapters],
  );
  const names = useMemo(() => new Map(chapters.map((c) => [c.id, c.name])), [chapters]);
  const uris = useCollectedPageUris(saved);

  return (
    <SheetScroll gap={0}>
      {saved.length === 0 ? (
        <ThemedText testID="saved-list.empty" themeColor="textSecondary" style={styles.empty}>
          {isPending ? 'Loading…' : 'Nothing saved from this series yet. Save a page from the reader, or a chapter from the chapter list.'}
        </ThemedText>
      ) : (
        saved.map((item, i) => (
          <SavedRow
            key={item.id}
            index={i}
            item={item}
            uri={uris.get(item.id)}
            chapterName={names.get(item.chapterId) ?? item.chapterName ?? 'Chapter'}
            onPress={() => {
              closeTop();
              onOpen(item);
            }}
          />
        ))
      )}
    </SheetScroll>
  );
}

function SavedRow({
  index,
  item,
  uri,
  chapterName,
  onPress,
}: {
  index: number;
  item: ApiSavedItem;
  uri?: string;
  chapterName: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const source = useResolvedAsset(item.type === 'page' ? uri : undefined);
  const [failed, setFailed] = useState<string | null>(null);
  const pictured = !!source && failed !== source;
  const Icon = item.type === 'chapter' ? ChapterItemIcon : PageItemIcon;
  const what = item.type === 'chapter' ? 'Chapter' : `Page ${item.pageIndex + 1}`;
  return (
    <Pressable
      testID={`saved-list.row.${index}`}
      accessibilityRole="button"
      accessibilityLabel={`${chapterName}, ${what}`}
      accessibilityHint={item.stale ? undefined : 'Opens the reader here'}
      disabled={!!item.stale}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.backgroundSelected }, item.stale && styles.stale]}>
      <View style={[styles.thumb, { backgroundColor: theme.backgroundElement }]}>
        {pictured ? (
          <Image
            source={{ uri: source }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
            onError={() => setFailed(source)}
          />
        ) : (
          <Icon color={theme.textSecondary} size={18} />
        )}
      </View>
      <View style={styles.words}>
        <ThemedText type="small" numberOfLines={2}>
          {chapterName}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {item.stale ? `${what} · may no longer be available` : what}
        </ThemedText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  empty: { paddingVertical: Spacing.four },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: 12,
  },
  stale: { opacity: 0.5 },
  thumb: { width: THUMB_W, height: THUMB_H, borderRadius: 6, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, gap: 2 },
});
