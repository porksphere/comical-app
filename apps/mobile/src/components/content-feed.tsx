import type { LegendListRef } from '@legendapp/list/react-native';
import { useCallback, useMemo, useState, type ReactElement, type RefObject } from 'react';
import { Platform, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import type { LegacyComposedGesture as ComposedGesture } from 'react-native-gesture-handler';
import Animated, { type AnimatedRef, type SharedValue } from 'react-native-reanimated';

import { FeedBackdrop, type FeedBand } from '@/components/feed-backdrop';
import { HomeGridBlock } from '@/components/home-grid-block';
import { SkeletonCard, useSkeletonRows } from '@/components/grid-skeleton';
import {
  Rail,
  RailSkeleton,
  SECTION_HEAD_HEIGHT,
  SectionHead,
  sectionHeadHeight,
  railRowHeight,
  railStripHeight,
} from '@/components/rail';
import { RecyclerList } from '@/components/recycler-list';
import { RetryBlock } from '@/components/retry-block';
import { estimatedCardHeight, SeriesCard } from '@/components/series-card';
import {
  StickySectionHeader,
  useInlineHeadingStyle,
  type InlineHeadingPin,
  type StickySection,
} from '@/components/sticky-section-header';
import { useBridgeMap } from '@/hooks/use-bridges';
import { useLeadBleed } from '@/hooks/use-content-width';
import { BottomTabInset, Spacing, TopLevelGutter, topLevelCenterInset } from '@/constants/theme';
import { contentRowType, type ContentRow, type FeedCardEntry, type SeeAllTarget } from '@/data/content-rows';
import { DEFAULT_THUMB_ASPECT, rowCoverAspect } from '@/lib/aspect-ratio';
import { useZoomSurfaceKey, useZoomSurfaceMembership } from '@/lib/series-zoom';
import { columnPlacement, rowColumnGap, rowPad, useGridLayout } from '@/hooks/use-grid-layout';
import { useCompactType, useIsDesktop } from '@/hooks/use-responsive';
import { useRouter } from '@/lib/nav';

// The two knobs for the vertical rhythm now that EVERY heading is a shared standalone `sectionHead`
// row: SECTION_GAP separates one section from the previous (the head's top pad), HEADING_GAP is the gap
// from a heading to its own body (the head's bottom pad). Tune here in one place.
// A rail reserves room for its fullest card (two title lines and a subtitle), so SECTION_GAP is the
// whole gap under a rail whose card fills it. It was 1px once, tuned against rails of short titles,
// whose empty reserve read as plenty: a full card then ran almost into the next heading. Rails now
// clamp titles to two lines (RAIL_TITLE_LINES), which keeps the empty reserve under a short card
// small enough for a real gap here.
const SECTION_GAP = 12;
const HEADING_GAP = Spacing.two;
export const SECTION_HEAD_ROW_HEIGHT = SECTION_HEAD_HEIGHT + SECTION_GAP + HEADING_GAP;
// iOS draws the ambient colour inside the list's own content, behind its rows. The screen holding
// the navigation bar finds the list to put its scroll-edge effect on by walking each first subview
// down from itself, and a backdrop laid first, behind the list, is where that walk stops.
const BACKDROP_IN_LIST = Platform.OS === 'ios';

/** A rail's See-all target → `/results` route params (expo-router params are strings). Omits absent
 *  fields; `direct` becomes '1' only when true; `listId` (home rail), `query` (search rail), or
 *  `favorites` ('1', the consolidated Favorites page) picks the drill kind on the results page. */
function seeAllParams(t: SeeAllTarget): Record<string, string> {
  const p: Record<string, string> = { title: t.title, bridgeId: t.bridgeId };
  if (t.bridge) p.bridge = t.bridge;
  if (t.direct) p.direct = '1';
  if (t.listId) p.listId = t.listId;
  if (t.query != null) p.query = t.query;
  if (t.favorites) p.favorites = '1';
  return p;
}

/** A section's heading row, inline in the list — the one the pinned copy stands in for. It drops its
 *  CONTENT, never its space, so nothing reflows when the pinned copy takes over: at the pin line the
 *  two are exactly superimposed, and one heading is never drawn twice. `useInlineHeadingStyle` owns
 *  the timing of that swap, in both directions. */
function SectionHeadRow({
  title,
  hidden,
  pin,
  onSeeAll,
}: {
  title: string;
  hidden: boolean;
  pin: InlineHeadingPin;
  onSeeAll?: () => void;
}) {
  const hide = useInlineHeadingStyle(hidden, pin);
  return (
    <Animated.View style={[styles.sectionHead, hide]} pointerEvents={hidden ? 'none' : 'auto'}>
      <SectionHead title={title} {...(onSeeAll ? { onSeeAll } : {})} />
    </Animated.View>
  );
}

/** A section's heading as the feed sets one, for what stands in the feed without being a row of it. */
export function FeedHeading({ title }: { title: string }) {
  return (
    <View style={styles.sectionHead}>
      <SectionHead title={title} />
    </View>
  );
}

/**
 * THE heterogeneous content feed: rails, non-terminal grid blocks, section headings, and the terminal
 * infinite-scroll grid rows all live as typed `ContentRow` items in ONE virtualized list, so off-screen
 * rails actually UNMOUNT (vs. every rail being live at once in a never-virtualized header). It's the
 * `getItemType`/mixed-height skin over `RecyclerList`; the uniform card grid is the OTHER skin,
 * `SeriesGrid`. Both share `RecyclerList`'s single copy of the LegendList config.
 *
 * Currently Browse's composed Home is the only caller (it supplies `ContentRow[]` via `buildHomeRows`),
 * but the component itself is surface-agnostic — any screen that needs mixed rails+grids in one list
 * can build its own `ContentRow[]` and render it here. `numColumns` is 1: the terminal grid is
 * flattened into full-width `gridRow` items so rails and grid cells share one vertical axis; card
 * layout still comes from `useGridLayout`, so terminal cards read identically to the results grid.
 */
export function ContentFeed({
  rows,
  scopeKey,
  listRef,
  scrollRef,
  header,
  banner,
  hero,
  terminalLoading,
  paddingTop,
  paddingBottom,
  bridge,
  bridgeId,
  direct,
  crossfading,
  stickyHeaderTop,
  stickyBarOffset,
  stickyPinned,
  onSectionChange,
  ambient,
  sharedValues,
  onScroll,
  onEndReached,
  onScrollEndDrag,
  wrapperStyle,
  scrollGesture,
  scrollEnabled,
  keyboardInsets,
  systemInsets,
}: {
  rows: ContentRow[];
  /** Feeds the list `key` and the terminal cards' recycle `cohort` (reset on scope change). */
  scopeKey: string;
  listRef?: RefObject<LegendListRef | null>;
  /** Passed through to `RecyclerList` — see the doc there (the sliding bar's lockstep scroll). */
  scrollRef?: AnimatedRef<Animated.ScrollView>;
  /**
   * What the page opens on, above the first row and of a height known ahead of it. It is the list's
   * header, which the list never unmounts, so it suits a thing that is costly to start again (the
   * home bookshelf's renderer); and unlike `header` its height is given, so the sticky heading and
   * the tint bands below it keep their offsets. No band is laid behind it.
   */
  hero?: { element: ReactElement; height: number } | null;
  /** Above the first row — the error-retry block (the back banner never shows on composed Home). */
  header?: ReactElement | null;
  /** The very top of the page, above the hero — a notice that matters more than what the page opens on. */
  banner?: ReactElement | null;
  /** Render the terminal-grid first-load skeleton as the list footer (rows padded to match cells). */
  terminalLoading?: boolean;
  paddingTop: number;
  paddingBottom?: number;
  bridge?: string;
  bridgeId?: string;
  direct?: boolean;
  crossfading?: boolean;
  /** Screen-relative y where the sticky section heading pins — the top bar's bottom edge AT REST.
   *  Omit to disable the sticky (headings then simply scroll away inline). */
  stickyHeaderTop?: number;
  /** The top bar's slide (useSlidingBar's `offset`, 0 → −barHeight) — the sticky rides it, so the
   *  pinned heading stays glued to the bar's bottom edge as the bar hides and returns. */
  stickyBarOffset?: SharedValue<number>;
  /** Written by the sticky: 1 while a heading is pinned. The screen drops its top bar's own rule
   *  off this, on the same frame — see StickySectionHeader's `pinnedValue`. */
  stickyPinned?: SharedValue<number>;
  /** The section whose heading is pinned, by label — null above the first. The iOS bar shows it
   *  as its title, since nothing pins under the native bar (see StickySectionHeader). */
  onSectionChange?: (label: string | null) => void;
  /** Tint the page behind each section — see `FeedBackdrop`. Needs `sharedValues`, which is what
   *  moves it. */
  ambient?: boolean;
  sharedValues?: { scrollOffset: SharedValue<number> };
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onEndReached?: () => void;
  onScrollEndDrag?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  wrapperStyle?: Parameters<typeof Animated.View>[0]['style'];
  /** Passed through to `RecyclerList` — see the doc there (an over-the-list back-swipe's iOS interop). */
  scrollGesture?: ComposedGesture;
  /** Passed through to `RecyclerList` — false while a back-swipe is dragging this surface away. */
  scrollEnabled?: boolean;
  /** Passed through to `RecyclerList` — the bottom inset follows the keyboard. */
  keyboardInsets?: boolean;
  /** Passed through to `RecyclerList` — the system insets the list by the bars. */
  systemInsets?: boolean;
}) {
  const { numColumns, cardWidth, columnGap, rowGap, books, railViewport, width, gutter, insets } = useGridLayout();
  // A terminal cell reserves its row gap the way a results-grid cell does (see `SeriesGrid`), so a home
  // terminal row sits at exactly the height of a results row and of the fixed `cellHeight`.
  const cellPad = rowPad(rowGap);
  const wide = useIsDesktop();
  // The breakpoint `SectionHead` itself reads — the sticky sizes its band from the head's real
  // height. A DIFFERENT breakpoint from `wide` above.
  const compact = useCompactType();
  const router = useRouter();
  // Per-bridge `cardSubtitles` flags: each rail reserves the sub line only if ITS bridge sends one
  // (aggregate rails mix bridges), and the terminal grid follows the feed's own bridge.
  const { subOf, byId } = useBridgeMap();
  const bridgeOrder = useMemo(() => new Map([...byId.keys()].map((id, i) => [id, i] as const)), [byId]);

  const cellHeight = estimatedCardHeight(cardWidth, subOf(bridgeId)) + rowGap;
  // A terminal row is laid out to its tallest cover — the 2:3 maximum unless every card in it says
  // otherwise (see `rowCoverAspect`).
  const gridRowHeight = useCallback(
    (items: FeedCardEntry[]) => estimatedCardHeight(cardWidth, subOf(bridgeId), rowCoverAspect(items)) + rowGap,
    [cardWidth, subOf, bridgeId, rowGap],
  );

  // Centre content to MaxTopLevelWidth. Unlike SeriesGrid (whose `sidePad` = centering +
  // TopLevelGutter, with grid cells sitting directly in it), every ContentFeed row self-pads
  // TopLevelGutter (rails via STRIP_PAD, heads/blocks via their own paddingHorizontal, and the
  // terminal `gridRow` via `styles.row`). So the container carries ONLY the centering inset, and
  // each row's own gutter lands its content at the same x as a results-grid cell.
  const centerPad = topLevelCenterInset(width);
  const leadBleed = useLeadBleed();

  // Which series this feed still holds, for a page collapsing back into it — see zoomSourceHolds.
  // RAIL rows are deliberately excluded: each rail is its own zoom surface with its own key (see
  // rail.tsx), so its cards never captured against this one and answering for them here would have
  // this feed vouch for a card that belongs to a surface it can't see. What is left is everything
  // that DOES capture under RecyclerList's key below — the terminal grid's rows and any non-terminal
  // grid block. Positions stay unanswerable (a heterogeneous feed has no index into `rows` that
  // means a card), which is exactly the split membership exists for.
  useZoomSurfaceMembership(
    useZoomSurfaceKey(scopeKey),
    useCallback(
      (seriesId: string) =>
        rows.some((row) =>
          row.type === 'gridRow'
            ? row.items.some((i) => String(i.id) === seriesId)
            : row.type === 'gridBlock'
              ? row.section.items.some((i) => String(i.id) === seriesId)
              : false,
        ),
      [rows],
    ),
  );

  // Row-type sizing. gridRow is EXACT (its row's height), so the many terminal rows never re-measure.
  // Headings and rails are fixed upper-bound heights; non-terminal grid BLOCKS are variable (arbitrary
  // "Load more" pages) so they return undefined and get measured.
  const getFixedItemSize = useCallback(
    (row: ContentRow): number | undefined => {
      switch (row.type) {
        case 'gridRow':
          return gridRowHeight(row.items);
        case 'sectionHead':
          return SECTION_HEAD_ROW_HEIGHT;
        case 'rail':
          // Strip only — the heading is its own preceding `sectionHead` row now. The rail's own
          // bridge (aggregate rails carry an override) decides whether the sub line is reserved.
          return railStripHeight(
            row.section.kind,
            railViewport,
            wide,
            subOf(row.bridgeId ?? bridgeId),
            gutter,
            books,
            row.section.items,
          );
        case 'railSkeleton':
          // Self-headed (still renders its own title), so it's the whole head+strip height.
          return railRowHeight('regular', railViewport, wide, subOf(bridgeId), gutter, books);
        default:
          return undefined; // gridBlock / gridBlockSkeleton — measured
      }
    },
    [gridRowHeight, railViewport, wide, subOf, bridgeId, gutter, books],
  );

  // ── The sticky heading's offsets ────────────────────────────────────────────
  // Most rows have KNOWN heights (getFixedItemSize), so section-heading offsets are mostly pure
  // arithmetic — but grid BLOCKS are measured. Each mounted block reports its height here (the same
  // number LegendList measures off the same view), and the offset walk below uses it. Sections past
  // a block that hasn't measured yet are simply omitted: an unmounted block is at least a
  // drawDistance below the viewport, so its sections were nowhere near the pin line anyway.
  const [measuredHeights, setMeasuredHeights] = useState<Record<string, number>>({});
  const onRowMeasured = useCallback((key: string, h: number) => {
    setMeasuredHeights((m) => (Math.abs((m[key] ?? -1) - h) < 0.5 ? m : { ...m, [key]: h }));
  }, []);
  type FeedSection = StickySection & { seeAll?: SeeAllTarget };
  const { sections, bands } = useMemo(() => {
    const out: FeedSection[] = [];
    const bands: FeedBand[] = [];
    if (stickyHeaderTop === undefined && !ambient) return { sections: out, bands };
    // A list header (the error-retry block) or banner sits above the rows and shifts every offset by
    // its unmeasured height — no sticky while one is up; a pinned heading matters least then.
    if (header || banner) return { sections: out, bands };
    let y = paddingTop + (hero?.height ?? 0);
    for (const row of rows) {
      // A band is a heading and everything under it, up to the next heading. A loading rail is
      // self-headed, so it opens one too — the colours are there before the covers are.
      if (row.type === 'sectionHead') {
        bands.push({ top: y, bodyTop: y + SECTION_HEAD_ROW_HEIGHT, bottom: y, tint: bands.length });
      }
      // The heading `railRowHeight` puts inside the row.
      if (row.type === 'railSkeleton') {
        bands.push({ top: y, bodyTop: y + SECTION_HEAD_HEIGHT + Spacing.two, bottom: y, tint: bands.length });
      }
      // A bridge is one colour wherever it shows: its place among the installed ones, once a row
      // says whose the section is. Until one does the section keeps its own place in the feed.
      const owner = ('bridgeId' in row ? row.bridgeId : undefined) ?? bridgeId;
      const open = bands[bands.length - 1];
      if (open && owner !== undefined) open.tint = bridgeOrder.get(owner) ?? open.tint;
      // The HEAD's top (past the row's own top gap): the pinned copy is that head, so pinning it
      // there superimposes the two exactly at the hand-off — the band's padding is the band's, not
      // the row's. The row key rides along so that heading can hide itself while the pinned copy is
      // up, and the See-all target so the pinned chevron stays live.
      if (row.type === 'sectionHead' && stickyHeaderTop !== undefined) {
        out.push({
          key: row.key,
          label: row.title,
          top: y + SECTION_GAP,
          ...(row.seeAll ? { seeAll: row.seeAll } : {}),
        });
      }
      const h = getFixedItemSize(row) ?? measuredHeights[row.key];
      if (h === undefined) break;
      y += h;
      const band = bands[bands.length - 1];
      if (band) band.bottom = y;
    }
    return { sections: out, bands };
  }, [rows, header, banner, hero?.height, stickyHeaderTop, ambient, paddingTop, getFixedItemSize, measuredHeights, bridgeId, bridgeOrder]);

  // The heading the pinned copy is currently standing in for — that row keeps its space but drops
  // its content, so one heading is never drawn twice.
  const [pinnedKey, setPinnedKey] = useState<string | null>(null);
  const onActiveChange = useCallback(
    (key: string | null) => {
      setPinnedKey(key);
      onSectionChange?.(key === null ? null : (sections.find((s) => s.key === key)?.label ?? null));
    },
    [onSectionChange, sections],
  );
  // What each heading row needs to time its own swap with the band's — see `useInlineHeadingStyle`.
  const pin: InlineHeadingPin = useMemo(
    () => ({
      firstTop: sections[0]?.top,
      stickyTop: stickyHeaderTop,
      bandPadding: HEADING_GAP,
      scrollOffset: sharedValues?.scrollOffset,
      barOffset: stickyBarOffset,
    }),
    [sections, stickyHeaderTop, sharedValues, stickyBarOffset],
  );

  // Terminal-grid first-load skeleton — rows self-pad Spacing.four (via styles.row), matching the real
  // gridRow's inset (ContentFeed's container is centering-only, unlike GridSkeleton's SeriesGrid shape).
  const skeletonRows = useSkeletonRows();
  const footer = terminalLoading ? (
    <View style={styles.skelFooter}>
      {Array.from({ length: skeletonRows }).map((_, r) => (
        <View key={r} style={[styles.row, styles.gridRow, { gap: columnGap }]}>
          {Array.from({ length: numColumns }).map((_, c) => (
            <SkeletonCard key={c} />
          ))}
        </View>
      ))}
    </View>
  ) : null;

  const backdrop =
    ambient && sharedValues ? (
      <FeedBackdrop
        bands={bands}
        // Under the safe area's sides as well, which the list's content is padded past.
        width={width + insets.left + insets.right}
        scrollOffset={sharedValues.scrollOffset}
        // Below the pinned heading's band when there is one: it is as opaque as the bar it rides.
        chromeBottom={
          stickyHeaderTop === undefined ? paddingTop : stickyHeaderTop + sectionHeadHeight(compact) + HEADING_GAP * 2
        }
        barOffset={stickyBarOffset}
        // In the list: from the content's origin, which is outside the header's padding, and the
        // list's own shift and dim already apply. Behind it: that shift and dim, so the colour is
        // pulled and faded with the rows over it.
        {...(BACKDROP_IN_LIST
          ? { inList: true, style: { top: -paddingTop, left: -centerPad - insets.left } }
          : { style: wrapperStyle })}
      />
    ) : null;

  return (
    <View style={styles.fill}>
    {!BACKDROP_IN_LIST && backdrop}
    <RecyclerList
      data={rows}
      scopeKey={scopeKey}
      listRef={listRef}
      scrollRef={scrollRef}
      keyExtractor={contentRowKey}
      // Pool recycled views per row-type so a rail never recycles into a grid row (and vice versa).
      getItemType={(row) => contentRowType(row)}
      // `renderItem` hides the heading the pinned copy stands in for — see RecyclerList's extraData.
      extraData={pinnedKey}
      getFixedItemSize={getFixedItemSize}
      estimatedItemSize={cellHeight}
      numColumns={1}
      // Rails eagerly load their cover images the moment they mount, so keep a tighter mount window
      // than the default 250 — fewer off-screen rails alive at once = fewer simultaneous image loads.
      drawDistance={120}
      header={
        (BACKDROP_IN_LIST && backdrop) || hero || banner ? (
          <>
            {BACKDROP_IN_LIST && backdrop}
            {banner}
            {hero?.element}
            {header}
          </>
        ) : (
          header
        )
      }
      footer={footer}
      paddingTop={paddingTop}
      // Below the pinned heading too, which covers the track just as the bar does.
      scrollbarInsetTop={
        stickyHeaderTop === undefined
          ? paddingTop
          : Math.max(paddingTop, stickyHeaderTop + sectionHeadHeight(compact) + HEADING_GAP * 2)
      }
      paddingBottom={paddingBottom ?? BottomTabInset + Spacing.five}
      sidePad={centerPad}
      leadBleed={hero ? leadBleed : 0}
      sharedValues={sharedValues}
      onScroll={onScroll}
      onEndReached={onEndReached}
      onScrollEndDrag={onScrollEndDrag}
      wrapperStyle={wrapperStyle}
      scrollGesture={scrollGesture}
      scrollEnabled={scrollEnabled}
      keyboardInsets={keyboardInsets}
      systemInsets={systemInsets}
      renderItem={({ item }) => {
        switch (item.type) {
          case 'sectionHead':
            return (
              <SectionHeadRow
                title={item.title}
                hidden={item.key === pinnedKey}
                pin={pin}
                // Every rail's "See all" pushes the shared /results page for that one bridge (a list
                // drill or a search drill — see SeeAllTarget). Back returns here cleanly.
                {...(item.seeAll
                  ? { onSeeAll: () => router.push({ pathname: '/results', params: seeAllParams(item.seeAll!) }) }
                  : {})}
              />
            );
          case 'rail':
            return (
              <Rail
                key={item.section.id}
                section={item.section}
                viewportWidth={railViewport}
                headless
                bridge={item.bridge ?? bridge}
                bridgeId={item.bridgeId ?? bridgeId}
                direct={item.direct ?? direct}
              />
            );
          case 'railSkeleton':
            return <RailSkeleton viewportWidth={railViewport} title={item.title} />;
          case 'railError':
            // Shared error element (self-pads horizontally), shown in a failed rail's slot below its
            // sectionHead — so one bridge erroring in the aggregate feed offers a retry, not a gap.
            // Measured like a grid block: the offset walk stops at a row of unknown height.
            return (
              <View onLayout={(e) => onRowMeasured(item.key, e.nativeEvent.layout.height)}>
                <RetryBlock message={item.message} onRetry={item.onRetry} error={item.error} />
              </View>
            );
          case 'gridBlock':
            return (
              // The one variable-height row — its measured height feeds the sticky heading's
              // offset walk (see onRowMeasured above).
              <View onLayout={(e) => onRowMeasured(item.key, e.nativeEvent.layout.height)}>
                <HomeGridBlock
                  bridgeId={item.bridgeId ?? bridgeId}
                  section={item.section}
                  bridge={item.bridge ?? bridge}
                  direct={!!(item.direct ?? direct)}
                  numColumns={numColumns}
                  headless
                />
              </View>
            );
          case 'gridBlockSkeleton':
            return (
              <View
                style={styles.homeGridBlock}
                onLayout={(e) => onRowMeasured(item.key, e.nativeEvent.layout.height)}>
                <SectionHead title={item.title} />
                <View style={styles.homeGridRows}>
                  {Array.from({ length: skeletonRows }).map((_, r) => (
                    <View key={r} style={[styles.row, styles.gridRow, { gap: columnGap }]}>
                      {Array.from({ length: numColumns }).map((_, c) => (
                        <SkeletonCard key={c} />
                      ))}
                    </View>
                  ))}
                </View>
              </View>
            );
          case 'gridRow': {
            const rowAspect = rowCoverAspect(item.items);
            return (
              <View style={[styles.row, styles.gridRow, { gap: rowColumnGap(columnGap) }]}>
                {item.items.map((entry, column) => (
                  // The row's height fixed and the width its column's share (`columnPlacement`), so a short
                  // final row just ends, matching series-grid.tsx's cell exactly. Bridge-scope the key (like
                  // SeriesGrid's keyExtractor) so a cross-bridge row can't collide on a shared seriesId.
                  <View
                    key={entry.bridgeId ? `${entry.bridgeId}:${entry.id}` : entry.id}
                    style={[styles.cell, cellPad, { height: gridRowHeight(item.items) }, columnPlacement(column, numColumns, columnGap, cardWidth)]}>

                    <SeriesCard
                      entry={entry}
                      bridge={entry.bridge ?? bridge}
                      bridgeId={entry.bridgeId ?? bridgeId}
                      direct={entry.direct ?? direct}
                      cohort={scopeKey}
                      crossfading={crossfading}
                      rowAspect={rowAspect}
                      showSub={subOf(bridgeId)}
                    />
                  </View>
                ))}
              </View>
            );
          }
        }
      }}
    />
    {stickyHeaderTop !== undefined && sharedValues && (
      <StickySectionHeader
        sections={sections}
        stickyTop={stickyHeaderTop}
        contentHeight={sectionHeadHeight(compact)}
        // The feed's inline heading rows are deliberately lopsided (SECTION_GAP above,
        // HEADING_GAP below); the BAND pads evenly instead — see StickySectionHeader.
        bandPadding={HEADING_GAP}
        // The overlay carries only the centering inset, like the list container: the row's own
        // `SectionHead` self-pads the gutter, exactly as it does inline.
        sidePad={centerPad}
        resetKey={scopeKey}
        scrollOffset={sharedValues.scrollOffset}
        barOffset={stickyBarOffset}
        onActiveChange={onActiveChange}
        {...(stickyPinned && { pinnedValue: stickyPinned })}
        // The SAME row the list renders inline, drill chevron and all — see StickySectionHeader.
        renderHeader={(s) => {
          const seeAll = s.seeAll;
          return (
            <SectionHead
              title={s.label}
              {...(seeAll ? { onSeeAll: () => router.push({ pathname: '/results', params: seeAllParams(seeAll) }) } : {})}
            />
          );
        }}
      />
    )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  row: {
    paddingHorizontal: TopLevelGutter,
  },
  // Terminal grid row: full-width, cards laid out horizontally with the shared column gap. Matches
  // series-grid.tsx's columnWrapper gap + cell width so home terminal cards align with results cells.
  gridRow: {
    flexDirection: 'row',
  },
  // NO flex: 1 — pinned to cardWidth at the call site so a short last row ends rather than stretching.
  cell: {
    justifyContent: 'flex-start',
  },
  // Shared standalone heading row for every section — SECTION_GAP above, HEADING_GAP below.
  sectionHead: {
    paddingTop: SECTION_GAP,
    paddingBottom: HEADING_GAP,
  },
  // Non-terminal grid skeleton block (mirrors HomeGridBlock's own layout).
  homeGridBlock: {
    paddingTop: Spacing.two,
    gap: Spacing.three,
  },
  homeGridRows: {
    gap: Spacing.three,
  },
  skelFooter: {
    gap: Spacing.three,
  },
});

/**
 * A grid row's key carries its cover shape. Terminal rows are keyed by POSITION (`grow:3`), and
 * LegendList caches a fixed size per key, so a refetch that put shorter covers in row 3 would
 * otherwise be laid out at the old row's height wherever it isn't on screen to be re-measured.
 * Rows at the 2:3 maximum keep their plain key — a feed with no cover shapes is keyed as before.
 */
function contentRowKey(row: ContentRow): string {
  if (row.type !== 'gridRow') return row.key;
  const aspect = rowCoverAspect(row.items);
  return aspect === DEFAULT_THUMB_ASPECT ? row.key : `${row.key}@${aspect.toFixed(3)}`;
}
