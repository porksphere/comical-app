/**
 * The width a screen actually has to lay content out in.
 *
 * The window's width is not that number once the sidebar exists. `app-tabs` reserves the rail with
 * a `paddingLeft` on `TabSlot` (it has to — the slot must stay a direct child of `Tabs`, so the rail
 * can't be a sibling column in a row), and padding is invisible to the descendants that size
 * themselves: a grid dividing `useWindowSize().width` into columns lays out cards for the
 * whole window and is then pushed right by the rail, overhanging the viewport by its width. That
 * was the bug — 224pt of the last column past the right edge at 1180.
 *
 * Why a context rather than `width - navInsetFor(width)` at each call site: whether a screen sits
 * inside the inset region is a fact about WHERE it is, not about how wide the window is. Only the
 * tab screens are inside it — search, results, series and the settings stack are siblings of
 * `(tabs)` in the root stack and cover the rail — so a width-only derivation would be wrong for
 * every one of them, and `useGridLayout` is shared by both kinds. The provider wraps exactly the
 * subtree that is inset, and the default is the window, so a screen outside it needs no opt-out.
 *
 * This is layout geometry read during render, not client state — it is not a fourth home for
 * preferences, and `ZoomSurfaceContext` is the same shape for the same reason.
 */
import { createContext, useContext, useMemo } from 'react';

import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { topLevelCenterInset } from '@/constants/theme';
import { useWindowSize } from '@/hooks/use-window-size';

type NavLayout = {
  /** The width left for content after the rail. */
  contentWidth: number;
  /** Whether the rail is the nav for this subtree — the same latch that reserved the space, never
   *  re-derived from width downstream (see `navInsetFor`). A screen asks this to decide whether a
   *  control of its own is now a duplicate of one the rail is already showing. */
  sidebar: boolean;
  /** A tab's own screen, as opposed to a pane laid over the content region beside the sidebar. */
  tabRoot: boolean;
  /** The nav lists each tab's scopes (Browse's bridges, Recent's views) as rows of their own: the
   *  labelled sidebar, not the icon rail, which shows the destinations alone. */
  listsScopes: boolean;
  /** How far past its leading edge a tab's own screen may paint: the width of the glass sidebar
   *  floating over that edge, which blurs whatever runs under it. 0 beside an opaque nav. */
  leadBleed: number;
};

const NavLayoutContext = createContext<NavLayout | null>(null);

export function ContentWidthProvider({
  width,
  sidebar,
  tabRoot = false,
  listsScopes = false,
  leadBleed = 0,
  children,
}: {
  width: number;
  sidebar: boolean;
  tabRoot?: boolean;
  listsScopes?: boolean;
  leadBleed?: number;
  children: React.ReactNode;
}) {
  const value = useMemo(
    () => ({ contentWidth: width, sidebar, tabRoot, listsScopes, leadBleed }),
    [width, sidebar, tabRoot, listsScopes, leadBleed],
  );
  return <NavLayoutContext.Provider value={value}>{children}</NavLayoutContext.Provider>;
}

/** The window's width outside a provider, the inset content column inside one. */
export function useContentWidth(): number {
  const { width } = useWindowSize();
  return useContext(NavLayoutContext)?.contentWidth ?? width;
}

/** True only where the rail is actually rendered — false on every screen that covers it. */
export function useHasSidebar(): boolean {
  return useContext(NavLayoutContext)?.sidebar ?? false;
}

/** True on a tab's own screen while the sidebar is the nav: where the desktop's bars are drawn
 *  (`useGlassChrome`). A pane over the content region keeps its own opaque bar. */
export function useIsSidebarTabRoot(): boolean {
  const layout = useContext(NavLayoutContext);
  return !!layout?.sidebar && layout.tabRoot;
}

/** Whether the nav beside this subtree lists the tabs' scopes, so a screen's own control for one
 *  would be a second control for the same choice. */
export function useSidebarListsScopes(): boolean {
  return useContext(NavLayoutContext)?.listsScopes ?? false;
}

/** See `leadBleed`: what a screen's backdrop adds to its leading edge to run under the sidebar. */
export function useLeadBleed(): number {
  return useContext(NavLayoutContext)?.leadBleed ?? 0;
}

export type SideInsets = { left: number; right: number };

function useCenterInsetWeb(sides: SideInsets): number {
  const width = useContentWidth();
  return topLevelCenterInset(width - sides.left - sides.right);
}

/**
 * `topLevelCenterInset` of the content column less `sides`: the web's centring of a capped column.
 * A device's content isn't capped, so there it is 0, and read without the width — a list that wants
 * nothing else of it (History, Activity) doesn't render again for every new window size.
 */
export const useCenterInset: (sides: SideInsets) => number = Platform.OS === 'web' ? useCenterInsetWeb : () => 0;

/**
 * The safe area's left and right edges for content in this subtree: the sensor housing's side of a
 * landscape iPhone, the vertical bar iOS 27 puts beside the content on the wide iPhones. Content
 * lays out inside them while its backgrounds run under them, so a screen pads its CONTENT by these
 * rather than its scroller or its root view. The left one is 0 where the rail is the nav: the rail
 * already sits on that edge.
 */
export function useSideInsets(): SideInsets {
  const { left, right } = useSafeAreaInsets();
  const sidebar = useHasSidebar();
  return { left: sidebar ? 0 : left, right };
}
