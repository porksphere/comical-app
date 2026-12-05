import { CONTRACT_VERSION, parseBridgeId } from '@comical/contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useLocalSearchParams } from '@/lib/nav';
import { Pressable, StyleSheet, View } from 'react-native';

import { RetryBlock } from '@/components/retry-block';
import { ScreenScrollView } from '@/components/screen-scroll-marker';
import { SettingsRow, SettingsSection } from '@/components/settings/settings-row';
import { Spinner } from '@/components/spinner';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TopBar } from '@/components/top-bar';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useSettingsScrollPadding } from '@/hooks/use-settings-scroll-padding';
import { scrollbarInset } from '@/lib/scrollbar-inset';
import type { AvailableBridge, AvailableTracker } from '@/data/api';
import { bumpDataEpoch } from '@/data/data-epoch';
import { queryKeys } from '@/data/queries';
import { useDataSource, useHideNsfw } from '@/data/source';
import { testId } from '@/lib/test-id';

export default function RegistryBrowseScreen() {
  const { url } = useLocalSearchParams<{ url?: string }>();
  const ds = useDataSource();
  const contentPadding = useSettingsScrollPadding(MaxContentWidth);
  const queryClient = useQueryClient();
  const hideNsfw = useHideNsfw();

  const bridgesQuery = useQuery({
    queryKey: queryKeys.registryBridges(url ?? ''),
    queryFn: ({ signal }) => ds.browseRegistryBridges(url ?? '', signal),
    enabled: !!url,
  });
  const trackersQuery = useQuery({
    queryKey: queryKeys.registryTrackers(url ?? ''),
    queryFn: ({ signal }) => ds.browseRegistryTrackers(url ?? '', signal),
    enabled: !!url,
  });

  const invalidateBrowse = async () => {
    bumpDataEpoch();
    // Broad invalidate (not just this screen's own queries) — installing/updating a bridge or
    // tracker here also changes the Settings bridge list, the Browse bridge selector, and
    // Library/History/Activity's bridge map, all of which are react-query-backed too.
    await queryClient.invalidateQueries();
  };

  const loading = bridgesQuery.isLoading || trackersQuery.isLoading;
  const error = bridgesQuery.error || trackersQuery.error;

  // Hide NSFW bridge entries while Hide NSFW is on — same rule the installed Bridges list applies, so
  // browsing a registry to install/update doesn't expose NSFW sources the rest of the app is hiding.
  // (Trackers carry no NSFW flag, so they're unaffected.) Reveal NSFW to see and update them here.
  const visibleBridges = (bridgesQuery.data ?? []).filter((b) => !hideNsfw || !b.entry.nsfw);

  return (
    <ThemedView style={styles.container}>
      <TopBar title="Browse registry" />
      <ScreenScrollView
        style={scrollbarInset(contentPadding.paddingTop)}
        contentContainerStyle={[styles.content, contentPadding]}>
        <ThemedText type="small" themeColor="textSecondary">
          {url}
        </ThemedText>

        {loading ? (
          <Spinner page />
        ) : error ? (
          <RetryBlock
            message={(error as Error).message || 'Failed to browse registry'}
            onRetry={() => {
              bridgesQuery.refetch();
              trackersQuery.refetch();
            }}
          />
        ) : (
          <>
            <SettingsSection title="Bridges">
              {visibleBridges.length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  No bridges in this registry.
                </ThemedText>
              ) : (
                visibleBridges.map((b) => (
                  <BridgeRow key={b.entry.id} bridge={b} url={url ?? ''} onDone={invalidateBrowse} />
                ))
              )}
            </SettingsSection>

            <SettingsSection title="Trackers">
              {(trackersQuery.data ?? []).length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  No trackers in this registry.
                </ThemedText>
              ) : (
                trackersQuery.data!.map((t) => (
                  <TrackerRow key={t.entry.id} tracker={t} url={url ?? ''} onDone={invalidateBrowse} />
                ))
              )}
            </SettingsSection>
          </>
        )}
      </ScreenScrollView>
    </ThemedView>
  );
}

/**
 * Row subtitle for a browsable bridge/tracker: surfaces the id's **publisher scope** as provenance
 * (`<publisher> · v0.1.3`) so two registries offering a same-named bridge are told apart at a glance.
 * Unscoped (legacy) ids have no scope, so they read exactly as before — just the description/version.
 */
function entrySubtitle(id: string, version: string, description?: string): string {
  const { scope } = parseBridgeId(id);
  const base = description ?? `v${version}`;
  return scope ? `${scope} · ${base}` : base;
}

function BridgeRow({ bridge, url, onDone }: { bridge: AvailableBridge; url: string; onDone: () => Promise<void> }) {
  const ds = useDataSource();
  // `onDone` (a refetch) is folded into each mutationFn so `isPending` stays true through the
  // refresh, matching the old shared `busy`.
  const installMutation = useMutation({
    mutationFn: async () => {
      await ds.installRegistryBridge(url, bridge.entry.id);
      await onDone();
    },
  });
  const updateMutation = useMutation({
    mutationFn: async () => {
      await ds.updateBridge(bridge.entry.id);
      await onDone();
    },
  });
  const busy = installMutation.isPending || updateMutation.isPending;
  const error = installMutation.isError
    ? (installMutation.error as Error).message || 'Failed to install bridge'
    : updateMutation.isError
      ? (updateMutation.error as Error).message || 'Failed to update bridge'
      : null;
  const install = () => installMutation.mutate();
  const update = () => updateMutation.mutate();
  return (
    <View>
      <SettingsRow
        label={bridge.entry.name}
        description={entrySubtitle(bridge.entry.id, bridge.entry.version, bridge.entry.description)}
        right={<InstallButton state={bridge} onInstall={install} onUpdate={update} busy={busy} testID={testId('registry-browse.bridge', bridge.entry.id)} />}
      />
      <ContractNote state={bridge} contractVersion={bridge.entry.contractVersion} />
      {error && (
        <ThemedText type="small" themeColor="danger" style={styles.rowError}>
          {error}
        </ThemedText>
      )}
    </View>
  );
}

function TrackerRow({ tracker, url, onDone }: { tracker: AvailableTracker; url: string; onDone: () => Promise<void> }) {
  const ds = useDataSource();
  const installMutation = useMutation({
    mutationFn: async () => {
      await ds.installRegistryTracker(url, tracker.entry.id);
      await onDone();
    },
  });
  const updateMutation = useMutation({
    mutationFn: async () => {
      await ds.updateTracker(tracker.entry.id);
      await onDone();
    },
  });
  const busy = installMutation.isPending || updateMutation.isPending;
  const error = installMutation.isError
    ? (installMutation.error as Error).message || 'Failed to install tracker'
    : updateMutation.isError
      ? (updateMutation.error as Error).message || 'Failed to update tracker'
      : null;
  const install = () => installMutation.mutate();
  const update = () => updateMutation.mutate();
  return (
    <View>
      <SettingsRow
        label={tracker.entry.name}
        description={entrySubtitle(tracker.entry.id, tracker.entry.version, tracker.entry.description)}
        right={<InstallButton state={tracker} onInstall={install} onUpdate={update} busy={busy} testID={testId('registry-browse.tracker', tracker.entry.id)} />}
      />
      <ContractNote state={tracker} contractVersion={tracker.entry.contractVersion} />
      {error && (
        <ThemedText type="small" themeColor="danger" style={styles.rowError}>
          {error}
        </ThemedText>
      )}
    </View>
  );
}

/** What the registry told us about an entry, as far as the action affordance cares. */
type EntryState = { installedVersion: string | null; updateAvailable: boolean; compatible?: boolean };

/**
 * An entry this build can't load. Only an explicit `false` counts — a host-server predating the
 * compatibility guard omits the field entirely, and treating that as incompatible would grey out
 * every install against an older server.
 */
const isIncompatible = (state: EntryState): boolean => state.compatible === false;

function InstallButton({
  state,
  onInstall,
  onUpdate,
  busy,
  testID,
}: {
  state: EntryState;
  onInstall: () => void;
  onUpdate: () => void;
  busy: boolean;
  testID: string;
}) {
  if (busy) return <Spinner size="small" />;
  if (state.installedVersion && state.updateAvailable) {
    return (
      <Pressable testID={`${testID}.update`} onPress={onUpdate} hitSlop={8}>
        <View style={styles.actionBtn}>
          <ThemedText type="smallBold">Update</ThemedText>
        </View>
      </Pressable>
    );
  }
  // Checked before the incompatible case on purpose: what's installed is a DIFFERENT, working
  // version — it's only the registry's current one that can't be loaded. Calling the row
  // "Unsupported" would read as "the thing you're using is broken".
  if (state.installedVersion) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        Installed
      </ThemedText>
    );
  }
  if (isIncompatible(state)) {
    // Deliberately not a disabled-looking button: there is no action, and offering one that always
    // throws is how this looked before the registry started refusing it up front.
    return (
      <ThemedText testID={`${testID}.unsupported`} type="small" themeColor="textSecondary">
        Unsupported
      </ThemedText>
    );
  }
  return (
    <Pressable testID={`${testID}.install`} onPress={onInstall} hitSlop={8}>
      <View style={styles.actionBtn}>
        <ThemedText type="smallBold">Install</ThemedText>
      </View>
    </Pressable>
  );
}

/**
 * Why a row offers no Install/Update. Both contract versions are shown rather than a "the app is
 * too old"/"the bridge is too old" verdict: which side is behind is obvious from the two numbers,
 * and the app has no business re-deriving a judgement the registry already made.
 */
function ContractNote({ state, contractVersion }: { state: EntryState; contractVersion: string }) {
  if (!isIncompatible(state)) return null;
  return (
    <ThemedText type="small" themeColor="textSecondary" style={styles.rowNote}>
      {state.installedVersion
        ? `Newer version needs contract ${contractVersion} · this app has ${CONTRACT_VERSION}`
        : `Needs contract ${contractVersion} · this app has ${CONTRACT_VERSION}`}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    // Spacing BETWEEN sections (SettingsSection no longer carries a top margin — see settings-row).
    gap: Spacing.five,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  actionBtn: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
  },
  rowError: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
  },
  // Same inset as rowError, separate name: this one is a standing explanation, not a failed action.
  rowNote: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
  },
});
