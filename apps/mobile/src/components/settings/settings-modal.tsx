/**
 * Settings as a modal with its own two panes — categories on the left, the chosen one on the right.
 *
 * WEB ONLY, and it exists because a settings screen is not a destination: it's a place you go, do
 * one thing, and leave. As a pushed route it covered the whole window, took the rail with it, and
 * made you navigate back out. As a modal it sits over whatever you were doing and hands it back.
 *
 * The panes are the real settings SCREENS, not copies. They're route components, so they take no
 * props — `SettingsPaneContext` is what tells their `TopBar` to stand down, which is the only thing
 * about them that has to differ in here.
 *
 * Native is untouched: nothing renders this, and the rail keeps its Settings row there.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';

import AboutScreen from '@/app/settings-about';
import BridgesScreen from '@/app/bridges';
import CustomPagesScreen from '@/app/custom-pages';
import DiagnosticsScreen from '@/app/diagnostics';
import DownloadsScreen from '@/app/downloads';
import GeneralScreen from '@/app/settings-general';
import NotificationsScreen from '@/app/settings-notifications';
import RegistriesScreen from '@/app/registries';
import ShortcutsScreen from '@/app/settings-shortcuts';
import StorageScreen from '@/app/storage';
import SyncScreen from '@/app/settings-sync';
import TrackersScreen from '@/app/trackers';
import { ChevronLeftIcon } from '@/components/icons/chevron-left';
import {
  AboutIcon,
  BridgesIcon,
  ClearIcon,
  CustomPagesIcon,
  DiagnosticsIcon,
  DownloadsIcon,
  GeneralSettingsIcon,
  KeyboardIcon,
  NotificationsIcon,
  RegistriesIcon,
  StorageIcon,
  SyncIcon,
  TrackersIcon,
} from '@/components/icons/ui-icons';
import { TabBadge } from '@/components/tab-badge';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useAppUpdateCheck } from '@/data/use-app-update';
import { useRegistryUpdateCounts } from '@/data/use-settings-badge';
import { ContentWidthProvider } from '@/hooks/use-content-width';
import { useHover } from '@/hooks/use-hover';
import { useTheme } from '@/hooks/use-theme';
import { closeSettingsModal, setSettingsCategory, useSettingsModal } from '@/lib/settings-modal';
import { PaneNavContext, PaneParamsContext, type PaneNav, type PaneParams } from '@/lib/pane';
import { SettingsPaneActionsContext, SettingsPaneContext, SettingsPaneTopInset } from '@/lib/settings-pane';

import AddRegistryScreen from '@/app/add-registry';
import BridgeSettingsScreen from '@/app/bridge-settings';
import CustomPageEditorScreen from '@/app/custom-page-editor';
import CustomSectionEditorScreen from '@/app/custom-section-editor';
import GestureTraceScreen from '@/app/gesture-trace';
import LicenseTextScreen from '@/app/license-text';
import LicensesScreen from '@/app/licenses';
import RegistryBrowseScreen from '@/app/registry-browse';
import SeriesDownloadsScreen from '@/app/series-downloads';
import TextPageTestScreen from '@/app/text-page-test';
import TrackerSettingsScreen from '@/app/tracker-settings';
import WhatsNewScreen from '@/app/settings-whats-new';

/** Every screen the settings pane can push to. A push to anything NOT in here falls through to the
 *  router — which is how something that genuinely does leave settings still can. */
const SUB_PAGES: Record<
  string,
  { title: string; titleOf?: (params: PaneParams) => string | undefined; Screen: () => React.ReactNode }
> = {
  '/bridge-settings': { title: 'Bridge', Screen: BridgeSettingsScreen },
  '/registries': { title: 'Registries', Screen: RegistriesScreen },
  '/registry-browse': { title: 'Registry', Screen: RegistryBrowseScreen },
  '/add-registry': { title: 'Add registry', Screen: AddRegistryScreen },
  '/custom-page-editor': { title: 'Page', Screen: CustomPageEditorScreen },
  '/custom-section-editor': { title: 'Section', Screen: CustomSectionEditorScreen },
  '/tracker-settings': { title: 'Tracker', Screen: TrackerSettingsScreen },
  '/downloads': { title: 'Downloads', Screen: DownloadsScreen },
  '/series-downloads': { title: 'Downloads', Screen: SeriesDownloadsScreen },
  '/gesture-trace': { title: 'Gesture trace', Screen: GestureTraceScreen },
  '/text-page-test': { title: 'Text page test', Screen: TextPageTestScreen },
  '/settings-whats-new': { title: "What's new", Screen: WhatsNewScreen },
  '/licenses': { title: 'Open-source licenses', Screen: LicensesScreen },
  '/license-text': { title: 'License', titleOf: (params) => params.name, Screen: LicenseTextScreen },
};

/** The same categories, in the same order, with the same ICONS as the Settings tab's own list — this
 *  is a second way in to one set of screens, never a second set, so a row that reads differently in
 *  the two places is a bug rather than a variation. */
/** Stable identity so the params context doesn't hand every consumer a new object per render. */
const EMPTY_PARAMS: PaneParams = {};

const CATEGORIES: { id: string; label: string; Icon: SettingsIcon; Screen: () => React.ReactNode }[] = [
  { id: 'general', label: 'General', Icon: GeneralSettingsIcon, Screen: GeneralScreen },
  { id: 'notifications', label: 'Notifications', Icon: NotificationsIcon, Screen: NotificationsScreen },
  { id: 'sync', label: 'Sync', Icon: SyncIcon, Screen: SyncScreen },
  { id: 'shortcuts', label: 'Keyboard', Icon: KeyboardIcon, Screen: ShortcutsScreen },
  { id: 'bridges', label: 'Bridges', Icon: BridgesIcon, Screen: BridgesScreen },
  { id: 'trackers', label: 'Trackers', Icon: TrackersIcon, Screen: TrackersScreen },
  { id: 'registries', label: 'Registries', Icon: RegistriesIcon, Screen: RegistriesScreen },
  { id: 'custom-pages', label: 'Custom pages', Icon: CustomPagesIcon, Screen: CustomPagesScreen },
  { id: 'downloads', label: 'Downloads', Icon: DownloadsIcon, Screen: DownloadsScreen },
  { id: 'storage', label: 'Storage', Icon: StorageIcon, Screen: StorageScreen },
  { id: 'diagnostics', label: 'Diagnostics', Icon: DiagnosticsIcon, Screen: DiagnosticsScreen },
  { id: 'about', label: 'About', Icon: AboutIcon, Screen: AboutScreen },
];

type SettingsIcon = (props: { color: string; size?: number }) => React.ReactNode;

export function SettingsModal() {
  const { open, opened } = useSettingsModal();
  // Mounted only while open, so the pane's sub-page stack goes with it: reopening lands on the
  // category's own page, not on whatever was pushed over it last time.
  return open ? <SettingsPanel key={opened} /> : null;
}

function SettingsPanel() {
  const theme = useTheme();
  const { category, page } = useSettingsModal();
  const current = CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[0]!;
  const updates = useCategoryUpdates();
  // Sub-pages pushed from within the pane. A stack, not a single slot: bridges → registries →
  // registry-browse is three deep, and each step has to come back to the one before it.
  const [stack, setStack] = useState<{ pathname: string; params: PaneParams }[]>(() =>
    page && SUB_PAGES[page] ? [{ pathname: page, params: EMPTY_PARAMS }] : [],
  );
  const top = stack[stack.length - 1];
  const [paneWidth, setPaneWidth] = useState(0);
  const [actionsSlot, setActionsSlot] = useState<Element | null>(null);
  // Stable, or React detaches and re-attaches the ref every render. On web the View's ref IS its DOM node.
  const actionsRef = useCallback((node: ViewInstance | null) => setActionsSlot(node as unknown as Element | null), []);
  // Read by `nav.canGoBack`, which is built once and must not go stale as the stack moves.
  const stackDepth = useRef(stack.length);
  useEffect(() => {
    stackDepth.current = stack.length;
  }, [stack.length]);

  const nav = useMemo<PaneNav>(
    () => ({
      push: (pathname, params) => {
        if (!SUB_PAGES[pathname]) return false;
        setStack((s) => [...s, { pathname, params }]);
        return true;
      },
      back: () => {
        let popped = false;
        setStack((s) => {
          popped = s.length > 0;
          return s.slice(0, -1);
        });
        return popped;
      },
      canGoBack: () => stackDepth.current > 0,
    }),
    [],
  );

  // `Modal` gave Escape for free; an in-tree panel has to ask for it.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      closeSettingsModal();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    // An absolutely-positioned View, NOT `Modal`. A `Modal` renders in a layer above the whole app
    // tree — including `OverlayProvider`, which sits at the root and paints its stack after its
    // children — so every selector opened from a settings row appeared UNDERNEATH this panel. In the
    // tree, the ordering comes out right on its own: the panel is inside the provider's children, so
    // the provider's overlays are painted over it, which is what a dropdown from a row in here
    // should do.
    <View style={styles.scrim} pointerEvents="auto">
        {/* BEHIND the panel, not around it: a scrim that wrapped the panel made one button the child
            of another, which is invalid HTML — the browser says so out loud — and made the whole
            dialog one press target for a screen reader. */}
        <Pressable
          testID="settings.modal.scrim"
          accessibilityLabel="Close settings"
          accessibilityRole="button"
          onPress={closeSettingsModal}
          // Not a stop for the keyboard: the panel's close button and Escape already close it, and a
          // focused scrim is the whole screen lit up.
          tabIndex={-1}
          style={StyleSheet.absoluteFill}
        />
        <View
          testID="settings.modal.panel"
          style={[styles.panel, { backgroundColor: theme.background, borderColor: theme.barHairline }]}>
          <View style={[styles.categories, { borderRightColor: theme.barHairline }]}>
            <ScrollView contentContainerStyle={styles.categoryList} showsVerticalScrollIndicator={false}>
              {CATEGORIES.map((c) => (
                <CategoryRow
                  key={c.id}
                  id={c.id}
                  label={c.label}
                  Icon={c.Icon}
                  updates={updates[c.id]}
                  active={c.id === current.id}
                  // A category is a top-level destination, the current one included: whatever was
                  // pushed over the last one doesn't follow you to it.
                  onPress={() => {
                    setStack([]);
                    setSettingsCategory(c.id);
                  }}
                />
              ))}
            </ScrollView>
          </View>
          <View style={styles.pane} onLayout={(e) => setPaneWidth(e.nativeEvent.layout.width)}>
            {/* OUTSIDE the scroller, so it stays put while the pane's content moves under it. Its
                height is `SettingsPaneTopInset`. The category list does NOT match it: nothing sits
                above those rows, so anything reserved on that side is an empty band. */}
            <View style={[styles.paneHeader, { borderBottomColor: theme.barHairline }]}>
              {top ? <PaneBackButton onPress={() => setStack((s) => s.slice(0, -1))} /> : null}
              <ThemedText type="smallBold" numberOfLines={1} style={styles.paneTitle}>
                {top ? (SUB_PAGES[top.pathname]?.titleOf?.(top.params) ?? SUB_PAGES[top.pathname]?.title) : current.label}
              </ThemedText>
              {/* The screen's own top-bar actions portal in here (see `SettingsPaneActionsContext`). */}
              <View ref={actionsRef} style={styles.paneActions} />
              <CloseButton />
            </View>
            {/* Keyed so switching category remounts the screen rather than handing the next one the
                previous one's state — these are route components, written expecting a fresh mount. */}
            <View style={styles.paneBody} key={top ? `${stack.length}:${top.pathname}` : current.id}>
              {/* A screen that lays out against a width does it against the one it is told it has, and
                  untold that is the window's: a layout worked out for the window, spent inside the
                  pane, overruns it. Held back until measured, so no screen lays out once against a
                  width of 0. */}
              {paneWidth > 0 ? (
                <ContentWidthProvider width={paneWidth} sidebar={false}>
                  <SettingsPaneContext.Provider value={true}>
                    <SettingsPaneActionsContext.Provider value={actionsSlot}>
                      <PaneNavContext.Provider value={nav}>
                        <PaneParamsContext.Provider value={top?.params ?? EMPTY_PARAMS}>
                          {top ? <SubPage pathname={top.pathname} /> : <current.Screen />}
                        </PaneParamsContext.Provider>
                      </PaneNavContext.Provider>
                    </SettingsPaneActionsContext.Provider>
                  </SettingsPaneContext.Provider>
                </ContentWidthProvider>
              ) : null}
            </View>
          </View>
        </View>
    </View>
  );
}

function SubPage({ pathname }: { pathname: string }) {
  const entry = SUB_PAGES[pathname];
  return entry ? <entry.Screen /> : null;
}

/** The pane's own back. The pushed screen's `TopBar` is suppressed in here, so this is the only way
 *  out of a sub-page — mirrored against the close, in the corner content runs under. */
function PaneBackButton({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  const { hovered, handlers } = useHover();
  return (
    <Pressable
      {...handlers}
      testID="settings.modal.back"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Back"
      style={[styles.close, { backgroundColor: hovered ? theme.backgroundElement : 'transparent' }]}>
      <ChevronLeftIcon color={theme.textSecondary} size={18} />
    </Pressable>
  );
}

/** The same pips, on the same rows, as the Settings tab's list — together they add up to the one on
 *  the sidebar's Settings button. */
function useCategoryUpdates(): Partial<Record<string, number>> {
  const registry = useRegistryUpdateCounts();
  const app = useAppUpdateCheck();
  return { bridges: registry.bridges, trackers: registry.trackers, about: app.status === 'update-available' ? 1 : 0 };
}

function CategoryRow({
  id,
  label,
  Icon,
  updates = 0,
  active,
  onPress,
}: {
  id: string;
  label: string;
  Icon: SettingsIcon;
  updates?: number;
  active: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { hovered, handlers } = useHover();
  return (
    <Pressable
      {...handlers}
      testID={`settings.modal.category.${id}`}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      style={[
        styles.categoryRow,
        { backgroundColor: active ? theme.backgroundSelected : hovered ? theme.backgroundElement : 'transparent' },
      ]}>
      <View>
        <Icon color={active ? theme.text : theme.textSecondary} size={20} />
        <TabBadge count={updates} />
      </View>
      <ThemedText numberOfLines={1} themeColor={active ? 'text' : 'textSecondary'}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

function CloseButton() {
  const theme = useTheme();
  const { hovered, handlers } = useHover();
  return (
    <Pressable
      {...handlers}
      testID="settings.modal.close"
      onPress={closeSettingsModal}
      accessibilityRole="button"
      accessibilityLabel="Close settings"
      style={[styles.close, { backgroundColor: hovered ? theme.backgroundElement : 'transparent' }]}>
      <ClearIcon color={theme.textSecondary} size={16} />
    </Pressable>
  );
}

const CATEGORY_WIDTH = 200;
// Also how long a settings row gets: in the pane a row runs the pane's whole width (see
// `useSettingsScrollPadding`), so there is no narrower column inside this to stop it.
const PANEL_MAX_WIDTH = 1200;
const PANEL_MAX_HEIGHT = 960;

const styles = StyleSheet.create({
  scrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 50,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    padding: Spacing.five,
  },
  // The panel sits above the scrim's own press target purely by document order.
  panel: {
    flexDirection: 'row',
    // A hairline all the way round, not just the divider between the panes: on the dark theme the
    // panel is painted the same `background` as the page it floats over, so without an edge it read
    // as a hole rather than a surface. The scrim alone wasn't enough to separate them.
    borderWidth: StyleSheet.hairlineWidth,
    width: '100%',
    maxWidth: PANEL_MAX_WIDTH,
    height: '100%',
    maxHeight: PANEL_MAX_HEIGHT,
    borderRadius: Spacing.three,
    overflow: 'hidden',
  },
  categories: {
    width: CATEGORY_WIDTH,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  // Tucked right into the corner. Content runs beneath it by design, but at the pane's own inset it
  // landed exactly on the first row's chevron, which reads as a glyph drawn twice rather than a
  // control over a list.
  paneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    height: SettingsPaneTopInset,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  paneTitle: {
    flex: 1,
  },
  paneActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  // Nothing HEADER-shaped above the list — no heading, and no block standing in for the pane's
  // header, which on this side would just be an empty band. The list still gets the same inset off
  // the panel corner that it has off the panel's left edge; without it the first row sat flush in
  // the corner while every other edge around it was padded.
  categoryList: {
    padding: Spacing.two,
    paddingBottom: Spacing.three,
    gap: Spacing.half,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    height: 36,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.two,
  },
  pane: {
    flex: 1,
  },
  paneBody: {
    flex: 1,
  },
  close: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
  },
});
