import { startTransition, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SheetScroll, SourceTabs } from '@/components/catalog-search';
import { ListIcon } from '@/components/icons/ui-icons';
import { useOverlay } from '@/components/overlay/overlay';
import { PassageList } from '@/components/reader/passage-list';
import { SavedList } from '@/components/reader/saved-list';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import type { ApiCollectionPassageItem, ApiSavedItem } from '@/data/api';
import type { Chapter } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';

/** A row's height. Fixed, so that where the chapter being read lies is known before anything is
 *  laid out, and the list opens on it. */
const ROW_H = 52;
/** How many rows either side of the chapter being read are in the list as it opens; the rest
 *  follow once it is up. A serial runs to a thousand chapters and more. */
const FIRST_ROWS = 40;

type Tab = 'chapters' | 'saved' | 'highlights';
const TABS: readonly { id: Tab; name: string }[] = [
  { id: 'chapters', name: 'Chapters' },
  { id: 'saved', name: 'Saved' },
  { id: 'highlights', name: 'Highlights' },
];
const PICTURE_TABS = TABS.filter((tab) => tab.id !== 'highlights');

/**
 * What is in the series being read, from the reader itself: its chapters, the one being read
 * marked among them; the pages and chapters the reader saved; and, for a book of prose, what the
 * reader highlighted in it. Whichever is pressed is where the reader goes.
 */
export function ReaderContents({
  title,
  chapters,
  currentId,
  onOpenChapter,
  saved,
  passages,
}: {
  title: string;
  /** In reading order (`chaptersAsRead`). */
  chapters: readonly Chapter[];
  currentId?: string;
  onOpenChapter: (chapter: Chapter) => void;
  saved: { bridgeId: string; seriesId: string; onOpen: (item: ApiSavedItem) => void };
  /** A book of prose: what was marked in it is listed too. */
  passages?: { bridgeId: string; seriesId: string; onOpen: (passage: ApiCollectionPassageItem) => void };
}) {
  const theme = useTheme();
  const { closeTop } = useOverlay();
  const [tab, setTab] = useState<Tab>('chapters');
  const at = Math.max(
    0,
    chapters.findIndex((c) => c.id === currentId),
  );

  // The rows near the chapter being read first, with room kept for the others at their height;
  // then all of them.
  const [all, setAll] = useState(chapters.length <= FIRST_ROWS * 2);
  useEffect(() => {
    if (all) return;
    const frame = requestAnimationFrame(() => startTransition(() => setAll(true)));
    return () => cancelAnimationFrame(frame);
  }, [all]);
  const first = all ? 0 : Math.max(0, at - FIRST_ROWS);
  const last = all ? chapters.length : Math.min(chapters.length, at + FIRST_ROWS);
  const rows = useMemo(() => chapters.slice(first, last), [chapters, first, last]);

  return (
    <View style={styles.body}>
      <View style={styles.head}>
        <ThemedText type="smallBold" numberOfLines={1}>
          {title}
        </ThemedText>
        {chapters[at] ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {chapters[at].name}
          </ThemedText>
        ) : null}
      </View>
      <SourceTabs
        sources={passages ? TABS : PICTURE_TABS}
        activeId={tab}
        onSelect={(id) => setTab(id as Tab)}
        testIDFor={(id) => `reader-contents.tab.${id}`}
      />
      {tab === 'highlights' && passages ? (
        <PassageList bridgeId={passages.bridgeId} seriesId={passages.seriesId} chapters={chapters} onOpen={passages.onOpen} />
      ) : tab === 'saved' ? (
        <SavedList bridgeId={saved.bridgeId} seriesId={saved.seriesId} chapters={chapters} onOpen={saved.onOpen} />
      ) : (
        // Two rows of the book above the chapter being read: it is seen where it stands.
        <SheetScroll gap={0} openAt={Math.max(0, (at - 2) * ROW_H)}>
          {first > 0 ? <View style={{ height: first * ROW_H }} /> : null}
          {rows.map((chapter, i) => {
            const current = chapter.id === currentId;
            return (
              <Pressable
                key={chapter.id}
                testID={`reader-contents.chapter.${first + i}`}
                accessibilityRole="button"
                accessibilityState={{ selected: current }}
                onPress={() => {
                  closeTop();
                  if (!current) onOpenChapter(chapter);
                }}
                style={({ pressed }) => [styles.row, (current || pressed) && { backgroundColor: theme.backgroundSelected }]}>
                <ThemedText
                  type={current ? 'smallBold' : 'small'}
                  numberOfLines={2}
                  style={[styles.name, chapter.read && !current && { color: theme.textSecondary }]}>
                  {chapter.name}
                </ThemedText>
                {chapter.pageCount ? (
                  <ThemedText type="small" themeColor="textSecondary" style={styles.count}>
                    {chapter.pageCount}
                  </ThemedText>
                ) : null}
                {current || chapters[first + i + 1]?.id === currentId || first + i === chapters.length - 1 ? null : (
                  <View style={[styles.rule, { backgroundColor: theme.textSecondary }]} />
                )}
              </Pressable>
            );
          })}
          {last < chapters.length ? <View style={{ height: (chapters.length - last) * ROW_H }} /> : null}
        </SheetScroll>
      )}
    </View>
  );
}

/** The reader bar's button for the contents, where the bar is the app's own. */
export function ContentsControl({ onPress, color = '#fff' }: { onPress: () => void; color?: string }) {
  return (
    <Pressable
      testID="reader.contents.open"
      hitSlop={12}
      onPress={(e) => {
        // Web: the sheet hands focus back to what opened it, and a focused button takes the keys
        // that turn the page. What is picked is read with them, so the button lets go first.
        (e.currentTarget as unknown as { blur?: () => void }).blur?.();
        onPress();
      }}
      style={styles.control}
      accessibilityRole="button"
      accessibilityLabel="Contents">
      <ListIcon color={color} size={20} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { gap: Spacing.three },
  head: { alignItems: 'center', gap: 2, paddingHorizontal: Spacing.four },
  row: {
    height: ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    borderRadius: 12,
  },
  name: { flex: 1 },
  rule: { position: 'absolute', left: Spacing.three, right: Spacing.three, bottom: 0, height: StyleSheet.hairlineWidth, opacity: 0.35 },
  count: { fontVariant: ['tabular-nums'] },
  control: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
});
