import { useState } from 'react';

import { CollectionThumb } from '@/components/collections/collection-thumb';
import { collectedSortSections } from '@/components/collections/collected-sort-button';
import { MoreVerticalIcon } from '@/components/icons/ui-icons';
import { libraryFilterNarrowing, libraryFilterSections, useLibraryFilterState } from '@/components/library-filter-button';
import { librarySortSections } from '@/components/library-sort-button';
import { useLibrarySavedPresent } from '@/components/library/library-saved-view';
import { useLibrarySeriesPresent } from '@/components/library/library-series-view';
import { MATERIAL_MARK, MaterialMark, materialMarkStyles } from '@/components/material-mark';
import { MaterialTabHeader } from '@/components/material-tab-header';
import { materialChoiceSections } from '@/components/overlay/choice-menu';
import {
  MaterialOptionMenu,
  type MaterialMenuState,
  type MaterialOptionSection,
} from '@/components/overlay/material-option-menu';
import { OptionMenuButton } from '@/components/overlay/option-menu';
import type { TabFilter } from '@/components/tab-filter';
import { useCollectedView } from '@/data/collected-view';
import {
  ITEM_KIND_LABELS,
  type ItemKind,
  libraryViews,
  type SavedKind,
  setSelectedCollection,
  setSelectedItemKind,
} from '@/data/selected-collection';
import type { Collection } from '@/data/types';
import { useLibraryGrouping, useLibrarySort } from '@/hooks/use-library-sort';
import { useTheme } from '@/hooks/use-theme';
import { useRouter } from '@/lib/nav';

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
 * The Library's Material app bar on Android (`MaterialTabHeader`), in the iOS bar's shape: "<view>
 * <kind>" as the title, the kind only while the view holds more than one; then the search, the
 * arranging menu and the view's mark, the iOS bar's three, the mark at the end where Material puts an
 * account's picture, opening what the tab shows (the views and "Manage collections…", then the
 * kinds), as the iOS bar's does.
 */
export function LibraryMaterialHeader({ collection, collections, viewName, kind, kinds, railNav, filter }: Props) {
  const mark = !filter.open && (!railNav || kinds.length > 1);
  return (
    <MaterialTabHeader
      title={kinds.length > 1 ? `${viewName} ${ITEM_KIND_LABELS[kind]}` : viewName}
      holdTestID="library.nsfw-hold"
      filter={{ filter, testID: 'library.search', placeholder: 'Filter library…' }}
      trailing={
        <>
          {kind === 'series' ? <SeriesArrange collection={collection} /> : <SavedArrange collection={collection} kind={kind} />}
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
        </>
      }
    />
  );
}

function SeriesArrange({ collection }: { collection: string | null }) {
  const [sort, setSort] = useLibrarySort(collection);
  const [grouping, setGrouping] = useLibraryGrouping();
  const filter = useLibraryFilterState(useLibrarySeriesPresent(collection, sort));
  return (
    <ArrangeMenu
      narrowing={libraryFilterNarrowing({ withShow: true, ...filter })}
      filter={libraryFilterSections({ withShow: true, ...filter })}
      sort={materialChoiceSections(librarySortSections({ value: sort, onChange: setSort, grouping, onGroupingChange: setGrouping }))}
      sortTestID="library.sort"
    />
  );
}

function SavedArrange({ collection, kind }: { collection: string | null; kind: SavedKind }) {
  const [view, setView] = useCollectedView(collection, kind);
  const filter = useLibraryFilterState(useLibrarySavedPresent(collection, kind, view));
  return (
    <ArrangeMenu
      narrowing={libraryFilterNarrowing({ withShow: false, ...filter })}
      filter={libraryFilterSections({ withShow: false, ...filter })}
      sort={materialChoiceSections(collectedSortSections({ value: view, onChange: setView }))}
      sortTestID="collected.sort"
    />
  );
}

type ArrangeProps = {
  narrowing: boolean;
  filter: MaterialOptionSection[];
  sort: MaterialOptionSection[];
  /** The Sort row's id: the id the sort button it stands in for had. */
  sortTestID: string;
};

/**
 * What the tab shows and how it is arranged, one overflow menu as the iOS bar's `⋯` is: Filter and
 * Sort, each opening its rows in the menu's place, a back row over them. A dot on the button while
 * a filter narrows the listing, since the filter's own icon is inside it.
 */
function ArrangeMenu({ narrowing, ...pages }: ArrangeProps) {
  const theme = useTheme();
  return (
    <OptionMenuButton
      testID="library.arrange"
      accessibilityLabel={narrowing ? 'Arrange, filtered' : 'Arrange'}
      icon={<MoreVerticalIcon color={theme.text} size={22} />}
      badge={narrowing}
      // Only Android draws this bar, and there the dropdown stands in for the overlay's menu.
      render={() => null}
      material={(menu) => <ArrangeDropdown {...menu} {...pages} />}
    />
  );
}

function ArrangeDropdown({ filter, sort, sortTestID, ...menu }: MaterialMenuState & Omit<ArrangeProps, 'narrowing'>) {
  const [page, setPage] = useState<'filter' | 'sort' | null>(null);
  if (page === null) {
    return (
      <MaterialOptionMenu
        {...menu}
        staysOpen
        sections={[
          {
            rows: [
              { testID: 'library.filter', label: 'Filter', symbol: 'line.3.horizontal.decrease', onPress: () => setPage('filter') },
              { testID: sortTestID, label: 'Sort', symbol: 'arrow.up.arrow.down', onPress: () => setPage('sort') },
            ],
          },
        ]}
      />
    );
  }
  const back = {
    rows: [{ testID: 'library.arrange.back', label: page === 'filter' ? 'Filter' : 'Sort', symbol: 'arrow.left' as const, onPress: () => setPage(null) }],
  };
  // A sort is one pick, as the sort button's menu is; the filter's rows toggle, several in a visit.
  const rows =
    page === 'filter'
      ? filter
      : sort.map((section) => ({
          ...section,
          rows: section.rows.map((row) => ({
            ...row,
            onPress: () => {
              row.onPress();
              menu.onClose();
            },
          })),
        }));
  return <MaterialOptionMenu {...menu} staysOpen sections={[back, ...rows]} />;
}

/** The view's mark (`MaterialMark`), opening the views and kinds. */
function CollectionMark({
  collection,
  collections,
  viewName,
  kind,
  kinds,
  railNav,
}: Omit<Props, 'filter'>) {
  const router = useRouter();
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
    <MaterialMark testID="library.collection-selector" accessibilityLabel={`${viewName}, collection`} sections={sections}>
      <CollectionThumb view={collection} name={viewName} size={MATERIAL_MARK} style={materialMarkStyles.picture} />
    </MaterialMark>
  );
}
