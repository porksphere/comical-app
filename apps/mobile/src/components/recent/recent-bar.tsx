import { MaterialTabHeader } from '@/components/material-tab-header';
import { NativeTabHeader } from '@/components/native-tab-header';
import { TabFilterField, TabFilterTrigger, type TabFilter } from '@/components/tab-filter';
import { TabTitleBar } from '@/components/tab-title-bar';
import { useSidebarListsScopes } from '@/hooks/use-content-width';
import { NATIVE_HEADER } from '@/hooks/use-native-header';
import { recentViewLabel, type RecentView } from '@/hooks/use-recent-view';
import { useUnderMaterialBar } from '@/lib/material-stack';

/** Each view's test ids, kept from when the views were tabs of their own. */
const IDS: Record<RecentView, { id: string; placeholder: string }> = {
  history: { id: 'history', placeholder: 'Filter history…' },
  new: { id: 'activity', placeholder: 'Filter new chapters…' },
};

/**
 * The Recent tab's bar. Titled "Recent", the tab's name, where the screen switches between the
 * views itself; the view's own name where the sidebar lists the views and is the switch.
 */
export function RecentBar({ view, filter }: { view: RecentView; filter: TabFilter }) {
  const listed = useSidebarListsScopes();
  const title = listed ? recentViewLabel(view) : 'Recent';
  const { id, placeholder } = IDS[view];
  const materialBar = useUnderMaterialBar();
  if (materialBar) {
    return (
      <MaterialTabHeader
        title={title}
        holdTestID={`${id}.nsfw-hold`}
        filter={{ filter, testID: `${id}.search`, placeholder }}
      />
    );
  }
  if (NATIVE_HEADER) return <NativeTabHeader title={title} filter={filter} placeholder={placeholder} />;
  return (
    <TabTitleBar
      title={title}
      holdTestID={`${id}.nsfw-hold`}
      titleSlot={filter.open ? <TabFilterField filter={filter} testID={`${id}.search`} placeholder={placeholder} /> : undefined}
      right={<TabFilterTrigger filter={filter} testID={`${id}.search`} placeholder={placeholder} />}
    />
  );
}
