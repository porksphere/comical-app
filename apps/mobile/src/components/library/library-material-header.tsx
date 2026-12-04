import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { CollectionThumb } from '@/components/collections/collection-thumb';
import { HoldActionTarget } from '@/components/hold-action-target';
import { LibrarySavedControls } from '@/components/library/library-saved-view';
import { LibrarySeriesControls } from '@/components/library/library-series-view';
import { MaterialOptionMenu, type MaterialOptionSection } from '@/components/overlay/material-option-menu';
import { useSubtitleSelectorStyle } from '@/components/selector';
import { type TabFilter, TabFilterField, TabFilterTrigger } from '@/components/tab-filter';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import {
  ITEM_KIND_LABELS,
  type ItemKind,
  libraryViews,
  setSelectedCollection,
  setSelectedItemKind,
} from '@/data/selected-collection';
import type { Collection } from '@/data/types';
import { useContentWidth } from '@/hooks/use-content-width';
import { useMenuMount } from '@/hooks/use-menu-mount';
import { useRipple } from '@/hooks/use-ripple';
import { useMaterialHeader } from '@/lib/material-stack';
import { useRouter } from '@/lib/nav';

// The bar's own insets, set rather than left to the theme, so the title's room can be worked out.
const INSET_START = Spacing.three;
const INSET_END = Spacing.one;
const MARK = 32;

type Props = {
  collection: string | null;
  collections: Collection[];
  viewName: string;
  kind: ItemKind;
  kinds: ItemKind[];
  railNav: boolean;
  filter: TabFilter;
};

/**
 * The Library's Material app bar on Android (`material-stack`), in the iOS bar's shape: "<view>
 * <kind>" as the title at the leading edge, the NSFW hold target, the kind only while the view holds
 * more than one; the search, the filter, the sort and the view's mark trailing, the mark opening
 * what the tab shows (the views and "Manage collections…", then the kinds), as the iOS bar's does.
 * The bar is native, so it slides away with the grid and lifts over it by itself; what stands in it
 * is React Native, the controls the custom bar had, with their Material dropdowns. The filter takes
 * the title's place while it is open, as there.
 *
 * The bar lays its two slots out natively, each at the size React Native gives it, so the title is
 * given the room the trailing controls leave it.
 */
export function LibraryMaterialHeader({ collection, collections, viewName, kind, kinds, railNav, filter }: Props) {
  const width = useContentWidth();
  const title = kinds.length > 1 ? `${viewName} ${ITEM_KIND_LABELS[kind]}` : viewName;
  const type = useSubtitleSelectorStyle(title);
  const mark = !filter.open && (!railNav || kinds.length > 1);
  const [trailing, setTrailing] = useState(0);
  const room = Math.max(0, width - INSET_START - INSET_END - trailing - Spacing.two);
  useMaterialHeader({
    android: {
      contentInsetStart: INSET_START,
      contentInsetEnd: INSET_END,
      leadingSubview: {
        render: () =>
          filter.open ? (
            <View style={[styles.field, { width: room }]}>
              <TabFilterField filter={filter} testID="library.search" placeholder="Filter library…" />
            </View>
          ) : (
            <View style={{ maxWidth: room }}>
              <HoldActionTarget testID="library.nsfw-hold">
                <ThemedText numberOfLines={1} style={type.label}>
                  {title}
                </ThemedText>
              </HoldActionTarget>
            </View>
          ),
      },
      trailingSubview: {
        render: () => (
          <View style={styles.actions} onLayout={(e) => setTrailing(e.nativeEvent.layout.width)}>
            <TabFilterTrigger filter={filter} testID="library.search" placeholder="Filter library…" />
            {kind === 'series' ? (
              <LibrarySeriesControls collection={collection} />
            ) : (
              <LibrarySavedControls collection={collection} kind={kind} />
            )}
            {mark ? (
              <CollectionMark
                collection={collection}
                collections={collections}
                viewName={viewName}
                kind={kind}
                kinds={kinds}
                railNav={railNav}
              />
            ) : null}
          </View>
        ),
      },
    },
  });
  return null;
}

/** The view's mark, the way an account's picture ends a Material bar, opening the views and kinds. */
function CollectionMark({
  collection,
  collections,
  viewName,
  kind,
  kinds,
  railNav,
}: Omit<Props, 'filter'>) {
  const menu = useMenuMount();
  const router = useRouter();
  const ripple = useRipple({ borderless: true, radius: MARK / 2 + Spacing.one });
  const sections: MaterialOptionSection[] = [];
  if (!railNav) {
    sections.push(
      {
        rows: libraryViews(collections).map((v) => ({
          testID: `library.collection.${v.testKey}`,
          label: v.name,
          selected: v.id === collection,
          onPress: () => setSelectedCollection(v.id),
        })),
      },
      {
        rows: [
          {
            testID: 'library.collection.manage',
            label: 'Manage collections…',
            onPress: () => router.push('/manage-collections'),
          },
        ],
      },
    );
  }
  if (kinds.length > 1) {
    sections.push({
      label: 'Show',
      rows: kinds.map((option) => ({
        testID: `library.kind-selector.option.${option}`,
        label: ITEM_KIND_LABELS[option],
        selected: option === kind,
        onPress: () => setSelectedItemKind(option),
      })),
    });
  }
  return (
    <Pressable
      testID="library.collection-selector"
      onPress={menu.show}
      hitSlop={Spacing.one}
      android_ripple={ripple}
      accessibilityRole="button"
      accessibilityLabel={`${viewName}, collection`}
      style={styles.mark}>
      <CollectionThumb view={collection} name={viewName} size={MARK} style={styles.markThumb} />
      {menu.mounted ? <MaterialOptionMenu expanded={menu.expanded} onClose={menu.close} sections={sections} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingLeft: Spacing.two,
  },
  mark: {
    padding: Spacing.one,
  },
  markThumb: {
    borderRadius: MARK / 2,
  },
});
