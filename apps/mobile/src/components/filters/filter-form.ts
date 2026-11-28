import { CheckIcon, ExcludedIcon } from '@/components/icons/ui-icons';
import type { SettingsField, SettingsFormSection } from '@/components/settings/settings-form';
import { testId } from '@/lib/test-id';

import {
  emptyText,
  initialValue,
  summarize,
  type FilterDef,
  type FilterValue,
  type Option,
  type TriState,
} from './filter-types';

/**
 * A search's filters as settings fields (`settings-form.ts`), the way a bridge's setting
 * descriptors are (`useDescriptorFields`), so the filters sheet is drawn by the settings
 * renderers: the system's text field, switch, stepper and menu picker on iOS. A filter whose value
 * is several of a list is a row naming what is chosen, and `open` shows its options as a checklist
 * of their own (`filterOptionSections`). The filter kinds map onto fields here and nowhere else.
 */
export function filterFields(
  defs: readonly FilterDef[],
  values: Record<string, FilterValue>,
  onChange: (id: string, value: FilterValue) => void,
  open: (def: FilterDef) => void,
): SettingsField[] {
  return defs.map((def) => {
    const value = values[def.id] ?? initialValue(def);
    const testID = testId('filter', def.id);
    switch (def.type) {
      case 'string':
        return {
          kind: 'text',
          label: def.label,
          value: value as string,
          placeholder: def.placeholder ?? 'Any',
          onChange: (v) => onChange(def.id, v),
          testID,
        };
      case 'toggle':
        return { kind: 'toggle', label: def.label, value: !!value, onChange: (v) => onChange(def.id, v), testID };
      case 'number':
        if (def.max - def.min <= STEPPER_RANGE) {
          return { kind: 'stepper', label: def.label, value: value as number, min: def.min, max: def.max, onChange: (v) => onChange(def.id, v), testID };
        }
        return {
          kind: 'text',
          label: def.label,
          value: value === initialValue(def) ? '' : String(value),
          placeholder: 'Any',
          keyboard: 'numeric',
          // Applied once it is a number in bounds; cleared, the filter is unset. A number part-typed
          // on its way to a bound ("2" of 2024 over a minimum of 1900) waits rather than clamps.
          onChange: (text) => {
            if (!text.trim()) return onChange(def.id, initialValue(def));
            const n = Number(text);
            if (Number.isFinite(n) && n >= def.min && n <= def.max) onChange(def.id, n);
          },
          testID,
        };
      case 'multi':
        if (def.single) {
          return {
            kind: 'select',
            label: def.label,
            value: (value as string[])[0] ?? '',
            options: [{ value: '', label: emptyText(def) }, ...def.options],
            onChange: (v) => onChange(def.id, v ? [v] : []),
            testID,
          };
        }
        return { kind: 'link', label: def.label, value: filterSummary(def, value), onPress: () => open(def), testID };
      case 'includeExclude':
      case 'tags':
        return { kind: 'link', label: def.label, value: filterSummary(def, value), onPress: () => open(def), testID };
    }
  });
}

/** What a filter is set to, as a row's value: the chosen labels, the excluded ones as "not …". */
export function filterSummary(def: FilterDef, value: FilterValue): string {
  const chips = summarize(def, value);
  if (chips.length === 0) return emptyText(def);
  return chips.map((c) => (c.tone === 'exclude' ? `not ${c.label}` : c.label)).join(', ');
}

/**
 * The checklist a several-of-a-list filter opens: a row per option, checked while chosen. An
 * excludable filter's tap includes and clears, and its swipe excludes, the red mark trailing;
 * cycling a tap through the three was a rule a row could not show. A live tag search keeps what
 * is chosen in a section above its results, since the results move on with every query.
 */
export function filterOptionSections(
  def: FilterDef,
  value: FilterValue,
  onChange: (value: FilterValue) => void,
  { options, labelOf, query }: FilterOptions,
): SettingsFormSection[] {
  const optionTestID = (v: string) => testId('filter', def.id, 'option', v);
  if (def.type === 'multi') {
    const chosen = (value as string[] | undefined) ?? [];
    const toggle = (v: string) => onChange(chosen.includes(v) ? chosen.filter((x) => x !== v) : [...chosen, v]);
    return [
      {
        fields: options.map((o) => ({
          kind: 'check',
          label: o.label,
          mark: chosen.includes(o.value) ? 'checked' : undefined,
          onPress: () => toggle(o.value),
          testID: optionTestID(o.value),
        })),
      },
    ];
  }
  if (def.type !== 'includeExclude' && def.type !== 'tags') return [];
  const tri = (value as TriState | undefined) ?? {};
  const set = (v: string, state: 'include' | 'exclude' | undefined) => {
    const next = { ...tri };
    if (state) next[v] = state;
    else delete next[v];
    onChange(next);
  };
  const row = (v: string, label: string): SettingsField => {
    const state = tri[v];
    return {
      kind: 'check',
      label,
      mark: state === 'include' ? 'checked' : state === 'exclude' ? 'excluded' : undefined,
      onPress: () => set(v, state ? undefined : 'include'),
      actions: [
        state === 'exclude'
          ? { label: 'Include', symbol: 'checkmark', glyph: CheckIcon, onPress: () => set(v, 'include') }
          : { label: 'Exclude', symbol: 'minus.circle', glyph: ExcludedIcon, destructive: true, onPress: () => set(v, 'exclude') },
      ],
      testID: optionTestID(v),
    };
  };
  const live = def.type === 'tags' && !def.options;
  const chosen = live ? Object.keys(tri) : [];
  const results = options.filter((o) => !chosen.includes(o.value));
  return [
    { title: 'Chosen', fields: chosen.map((v) => row(v, labelOf(v))) },
    {
      title: chosen.length > 0 ? def.label : undefined,
      footer: 'Swipe an option to exclude it.',
      fields:
        results.length > 0
          ? results.map((o) => row(o.value, o.label))
          : query
            ? [{ kind: 'value', label: `Nothing matches “${query}”`, testID: testId('filter', def.id, 'empty') }]
            : [],
    },
  ];
}

/** Over this many steps, a number filter is typed rather than stepped. */
const STEPPER_RANGE = 100;

/** A static list this long can be searched. */
const SEARCHABLE_FROM = 12;

/** Whether a filter's checklist has a search field: a live tag search, or a long list. */
export function filterSearchable(def: FilterDef): boolean {
  if (def.type === 'tags') return true;
  return (def.type === 'multi' || def.type === 'includeExclude') && def.options.length >= SEARCHABLE_FROM;
}

export type FilterOptions = {
  options: Option[];
  /** An option's label, for a value no longer among `options` (a live search has moved on). */
  labelOf: (value: string) => string;
  query: string;
};
