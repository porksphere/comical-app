import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, View } from 'react-native';

import { filterFields, filterOptionSections, filterSearchable } from '@/components/filters/filter-form';
import { filterValueToApi, type FilterDef, type FilterValue } from '@/components/filters/filter-types';
import { useFilterOptions } from '@/components/filters/use-filter-options';
import { ChevronLeftIcon } from '@/components/icons/ui-icons';
import { SearchField } from '@/components/search-field';
import { SettingsList } from '@/components/settings/settings-list';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useFilterSheetSession } from '@/data/filter-sheet';
import { useTheme } from '@/hooks/use-theme';
import { useRouter } from '@/lib/nav';
import { SettingsPaneContext } from '@/lib/settings-pane';

/**
 * The search filters as a Material bottom sheet (Android), fed by the Search screen through
 * `data/filter-sheet`: the iOS sheet's settings fields (`filterFields`), drawn by the app's settings
 * renderer. An Android sheet can't hold a stack (react-native-screens' `formSheet`), so a
 * checklist takes the sheet's place, the back arrow and the system back returning to the filters,
 * where iOS pushes it inside the sheet. Edits apply live; Done only closes the sheet.
 */
export default function FilterSheetScreen() {
  const router = useRouter();
  const theme = useTheme();
  const session = useFilterSheetSession();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = openId ? session?.defs.find((d) => d.id === openId) : undefined;
  useFocusEffect(
    useCallback(() => {
      if (!openId) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        setOpenId(null);
        return true;
      });
      return () => sub.remove();
    }, [openId]),
  );
  if (!session) return null;
  const anySet = session.defs.some((d) => filterValueToApi(d, session.values[d.id]) !== null);
  return (
    <SettingsPaneContext value>
      <View style={styles.sheet}>
        <View style={styles.header}>
          {open ? (
            <Pressable
              testID="filter-sheet.back"
              onPress={() => setOpenId(null)}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Back to filters"
              style={styles.side}>
              <ChevronLeftIcon color={theme.text} />
            </Pressable>
          ) : (
            <Pressable
              testID="filter-sheet.reset"
              onPress={session.onReset}
              disabled={!anySet}
              hitSlop={12}
              accessibilityRole="button"
              style={styles.side}>
              <ThemedText type="small" style={{ color: anySet ? theme.accent : theme.textSecondary }}>
                Reset
              </ThemedText>
            </Pressable>
          )}
          <ThemedText type="smallBold" numberOfLines={1} style={styles.title}>
            {open ? open.label : 'Filters'}
          </ThemedText>
          <Pressable
            testID="filter-sheet.done"
            onPress={() => router.back()}
            hitSlop={12}
            accessibilityRole="button"
            style={[styles.side, styles.trailing]}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Done
            </ThemedText>
          </Pressable>
        </View>
        {open ? (
          <Checklist key={open.id} def={open} value={session.values[open.id]} onChange={(v) => session.onChange(open.id, v)} />
        ) : (
          <SettingsList sections={[{ fields: filterFields(session.defs, session.values, session.onChange, (d) => setOpenId(d.id)) }]} />
        )}
      </View>
    </SettingsPaneContext>
  );
}

/** A several-of-a-list filter's options, with a field over a tag search or a long list. */
function Checklist({ def, value, onChange }: { def: FilterDef; value: FilterValue; onChange: (v: FilterValue) => void }) {
  const [query, setQuery] = useState('');
  const options = useFilterOptions(def, query);
  return (
    <View style={styles.sheet}>
      {filterSearchable(def) && (
        <View style={styles.search}>
          <SearchField
            testID={`filter-sheet.search.${def.id}`}
            value=""
            placeholder={def.type === 'tags' ? 'Search tags' : 'Search'}
            onChangeText={setQuery}
            onSubmit={setQuery}
            onClear={() => setQuery('')}
          />
        </View>
      )}
      <SettingsList sections={filterOptionSections(def, value, onChange, options)} />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.two,
  },
  side: {
    minWidth: 64,
    justifyContent: 'center',
  },
  trailing: {
    alignItems: 'flex-end',
  },
  title: {
    flex: 1,
    textAlign: 'center',
  },
  search: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
  },
});
