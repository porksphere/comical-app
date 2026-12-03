import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { filterFields, filterOptionSections, filterSearchable } from '@/components/filters/filter-form';
import { filterValueToApi, type FilterDef, type FilterValue } from '@/components/filters/filter-types';
import { useFilterOptions } from '@/components/filters/use-filter-options';
import { ArrowLeftIcon } from '@/components/icons/ui-icons';
import { MaterialButton } from '@/components/material-button';
import { SearchField } from '@/components/search-field';
import { SettingsList } from '@/components/settings/settings-list';
import { ThemedText } from '@/components/themed-text';
import { SettingsGutter, Spacing } from '@/constants/theme';
import { useFilterSheetSession } from '@/data/filter-sheet';
import { useRipple } from '@/hooks/use-ripple';
import { useTheme } from '@/hooks/use-theme';
import { addBackPress } from '@/lib/back-press';
import { useRouter } from '@/lib/nav';
import { SettingsPaneContext } from '@/lib/settings-pane';

/**
 * The search filters as a Material bottom sheet (Android), fed by the Search screen through
 * `data/filter-sheet`: the iOS sheet's settings fields (`filterFields`), drawn by the app's settings
 * renderer. An Android sheet can't hold a stack (react-native-screens' `formSheet`), so a
 * checklist takes the sheet's place, the back arrow and the system back returning to the filters,
 * where iOS pushes it inside the sheet. Edits apply live; Done only closes the sheet. It is drawn as
 * Material's: the drag handle the system sheet leaves out, then the back arrow, the title at the
 * start, and the buttons at the end, lined up with the list's cards.
 */
export default function FilterSheetScreen() {
  const router = useRouter();
  const theme = useTheme();
  const ripple = useRipple({ borderless: true, radius: ICON_BUTTON / 2 });
  const session = useFilterSheetSession();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = openId ? session?.defs.find((d) => d.id === openId) : undefined;
  useFocusEffect(
    useCallback(() => {
      if (!openId) return;
      const sub = addBackPress(() => {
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
        <View style={styles.handleSlot}>
          <View style={[styles.handle, { backgroundColor: theme.textSecondary }]} />
        </View>
        <View style={styles.header}>
          {open && (
            <Pressable
              testID="filter-sheet.back"
              onPress={() => setOpenId(null)}
              android_ripple={ripple}
              accessibilityRole="button"
              accessibilityLabel="Back to filters"
              style={styles.iconButton}>
              <ArrowLeftIcon color={theme.text} size={24} />
            </Pressable>
          )}
          <ThemedText numberOfLines={1} style={[styles.title, !open && styles.titleAlone]}>
            {open ? open.label : 'Filters'}
          </ThemedText>
          {!open && (
            <MaterialButton
              testID="filter-sheet.reset"
              label="Reset"
              variant="text"
              onPress={session.onReset}
              disabled={!anySet}
            />
          )}
          <MaterialButton testID="filter-sheet.done" label="Done" variant="filled" onPress={() => router.back()} />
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

/** Material's icon button: a 48dp target. */
const ICON_BUTTON = 48;

const styles = StyleSheet.create({
  sheet: {
    flex: 1,
  },
  // Material's drag handle: 32 by 4, in a 48dp band.
  handleSlot: {
    height: 48 - Spacing.two,
    paddingTop: 22,
    alignItems: 'center',
  },
  handle: {
    width: 32,
    height: 4,
    borderRadius: 2,
    opacity: 0.4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingLeft: Spacing.one,
    paddingRight: SettingsGutter,
    paddingBottom: Spacing.two,
    minHeight: 56,
  },
  iconButton: {
    width: ICON_BUTTON,
    height: ICON_BUTTON,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Material's title large.
  title: {
    flex: 1,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '400',
  },
  titleAlone: {
    paddingLeft: SettingsGutter - Spacing.one,
  },
  search: {
    paddingHorizontal: SettingsGutter,
    paddingBottom: Spacing.two,
  },
});
