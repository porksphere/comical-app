import { SourceTabs } from '@/components/catalog-search';

export type ContentsTab = { id: string; name: string };

/** The switch between the lists of the reader's contents. The system's segmented control on iOS
 *  (`contents-tabs.ios`); the app's own elsewhere. */
export function ContentsTabs({ tabs, active, onChange }: { tabs: readonly ContentsTab[]; active: string; onChange: (id: string) => void }) {
  return <SourceTabs sources={tabs} activeId={active} onSelect={onChange} testIDFor={(id) => `reader-contents.tab.${id}`} />;
}
