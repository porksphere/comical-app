import { Stack } from 'expo-router';
import { useState } from 'react';

import { filterOptionSections, filterSearchable } from '@/components/filters/filter-form';
import { useFilterOptions } from '@/components/filters/use-filter-options';
import type { FilterDef, FilterValue } from '@/components/filters/filter-types';
import { SettingsList } from '@/components/settings/settings-list';
import { useFilterSheetSession } from '@/data/filter-sheet';
import { useLocalSearchParams } from '@/lib/nav';

/**
 * A several-of-a-list filter's checklist, pushed inside the filters sheet and titled by it: its
 * options as `check` rows (`filterOptionSections`), with the bar's search field over a tag search
 * or a long list.
 */
export default function SearchFilterEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useFilterSheetSession();
  const def = session?.defs.find((d) => d.id === id);
  if (!session || !def) return null;
  return <Checklist def={def} value={session.values[def.id]} onChange={(v) => session.onChange(def.id, v)} />;
}

function Checklist({ def, value, onChange }: { def: FilterDef; value: FilterValue; onChange: (v: FilterValue) => void }) {
  const [query, setQuery] = useState('');
  const options = useFilterOptions(def, query);
  return (
    <>
      <Stack.Screen options={{ title: def.label }} />
      {filterSearchable(def) && (
        <Stack.SearchBar
          placeholder={def.type === 'tags' ? 'Search tags' : 'Search'}
          placement="stacked"
          hideWhenScrolling={false}
          obscureBackground={false}
          autoCapitalize="none"
          onChangeText={(e) => setQuery(e.nativeEvent.text)}
          onCancelButtonPress={() => setQuery('')}
        />
      )}
      <SettingsList sections={filterOptionSections(def, value, onChange, options)} />
    </>
  );
}
