import { Stack } from 'expo-router';

import { filterFields } from '@/components/filters/filter-form';
import { filterValueToApi, type FilterDef } from '@/components/filters/filter-types';
import { SettingsList } from '@/components/settings/settings-list';
import { useFilterSheetSession } from '@/data/filter-sheet';
import { useRouter } from '@/lib/nav';

/**
 * The search filters as a system form sheet (iOS), fed by the Search screen through
 * `data/filter-sheet`: the filters as settings fields (`filterFields`), drawn as the settings
 * screens are. Edits apply live, as the bar's do — Done only closes the sheet. Reset clears every
 * filter.
 */
export default function SearchFiltersScreen() {
  const router = useRouter();
  const session = useFilterSheetSession();
  const anySet = !!session && session.defs.some((d) => filterValueToApi(d, session.values[d.id]) !== null);
  const open = (def: FilterDef) => router.push({ pathname: '/search-filters/editor', params: { id: def.id } });
  const fields = session ? filterFields(session.defs, session.values, session.onChange, open) : [];
  return (
    <>
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button accessibilityLabel="Reset filters" disabled={!anySet} onPress={() => session?.onReset()}>
          Reset
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon="checkmark" variant="done" accessibilityLabel="Done" onPress={() => router.back()} />
      </Stack.Toolbar>
      <SettingsList sections={[{ fields }]} />
    </>
  );
}
