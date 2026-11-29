import { describe, expect, mock, test } from 'bun:test';

import type { SettingsField } from '@/components/settings/settings-form';

import type { FilterOptions } from './filter-form';
import type { FilterDef, FilterValue } from './filter-types';

// It pulls in React Native, which no test here can load for real.
mock.module('@/constants/theme', () => ({ RowHeight: 44, Spacing: { three: 16 } }));

const { filterFields, filterOptionSections, filterSearchable, filterSummary } = await import('./filter-form');

const genres: FilterDef = {
  id: 'genre',
  label: 'Genres',
  type: 'includeExclude',
  options: [
    { value: 'action', label: 'Action' },
    { value: 'horror', label: 'Horror' },
  ],
};
const status: FilterDef = {
  id: 'status',
  label: 'Status',
  type: 'multi',
  single: true,
  options: [{ value: 'ongoing', label: 'Ongoing' }],
};
const year: FilterDef = { id: 'year', label: 'Year', type: 'number', min: 0, max: 9999 };
const chapters: FilterDef = { id: 'ch', label: 'Chapters', type: 'number', min: 0, max: 50 };

function fieldOf(def: FilterDef, value?: FilterValue, onChange = (_id: string, _v: FilterValue) => {}, open = (_d: FilterDef) => {}) {
  return filterFields([def], value === undefined ? {} : { [def.id]: value }, onChange, open)[0]!;
}

const staticOptions = (def: FilterDef): FilterOptions => ({
  options: 'options' in def && def.options ? def.options : [],
  labelOf: (v) => v,
  query: '',
});

const checks = (sections: ReturnType<typeof filterOptionSections>) =>
  sections.flatMap((s) => s.fields) as Extract<SettingsField, { kind: 'check' }>[];

describe('filterFields', () => {
  test('each kind takes its settings field', () => {
    expect(fieldOf({ id: 'q', label: 'Author', type: 'string' }).kind).toBe('text');
    expect(fieldOf({ id: 't', label: 'Completed', type: 'toggle' }).kind).toBe('toggle');
    expect(fieldOf(chapters).kind).toBe('stepper');
    expect(fieldOf(year).kind).toBe('text');
    expect(fieldOf(status).kind).toBe('select');
    expect(fieldOf(genres).kind).toBe('link');
  });

  test('a one-of filter is a picker that can be set back to Any', () => {
    const changes: FilterValue[] = [];
    const field = fieldOf(status, ['ongoing'], (_id, v) => changes.push(v)) as Extract<SettingsField, { kind: 'select' }>;
    expect(field.value).toBe('ongoing');
    expect(field.options[0]).toEqual({ value: '', label: 'Any' });
    field.onChange('');
    field.onChange('ongoing');
    expect(changes).toEqual([[], ['ongoing']]);
  });

  test('a wide number applies once it is in bounds, and clears to unset', () => {
    const changes: FilterValue[] = [];
    const field = fieldOf({ ...year, min: 1900 }, undefined, (_id, v) => changes.push(v)) as Extract<SettingsField, { kind: 'text' }>;
    expect(field.value).toBe('');
    field.onChange('2');
    field.onChange('2024');
    field.onChange('');
    expect(changes).toEqual([2024, 1900]);
  });

  test('a list filter opens its checklist', () => {
    const opened: string[] = [];
    const field = fieldOf(genres, {}, undefined, (d) => opened.push(d.id)) as Extract<SettingsField, { kind: 'link' }>;
    field.onPress?.();
    expect(opened).toEqual(['genre']);
  });
});

describe('filterSummary', () => {
  test('names the chosen and the excluded', () => {
    expect(filterSummary(genres, {})).toBe('Any');
    expect(filterSummary(genres, { action: 'include', horror: 'exclude' })).toBe('Action, not Horror');
  });
});

describe('filterOptionSections', () => {

  test('an excludable option: each tap cycles include, exclude, neither', () => {
    const changes: FilterValue[] = [];
    const [action, horror] = checks(filterOptionSections(genres, { action: 'include', horror: 'exclude' }, (v) => changes.push(v), staticOptions(genres)));
    expect(action!.mark).toBe('checked');
    expect(horror!.mark).toBe('excluded');
    action!.onPress();
    horror!.onPress();
    expect(changes).toEqual([{ action: 'exclude', horror: 'exclude' }, { action: 'include' }]);
  });

  test('an option nothing has chosen is included by a tap', () => {
    const changes: FilterValue[] = [];
    const [action] = checks(filterOptionSections(genres, {}, (v) => changes.push(v), staticOptions(genres)));
    expect(action!.mark).toBeUndefined();
    action!.onPress();
    expect(changes).toEqual([{ action: 'include' }]);
  });

  test('a plain list toggles checks', () => {
    const def: FilterDef = { ...status, single: false };
    const changes: FilterValue[] = [];
    const [ongoing] = checks(filterOptionSections(def, ['ongoing'], (v) => changes.push(v), staticOptions(def)));
    expect(ongoing!.mark).toBe('checked');
    ongoing!.onPress();
    expect(changes).toEqual([[]]);
  });

  test('a live tag search keeps what is chosen above its results', () => {
    const tags: FilterDef = { id: 'tag', label: 'Tags', type: 'tags', search: async () => [] };
    const sections = filterOptionSections(tags, { isekai: 'include' }, () => {}, {
      options: [
        { value: 'isekai', label: 'Isekai' },
        { value: 'magic', label: 'Magic' },
      ],
      labelOf: (v) => (v === 'isekai' ? 'Isekai' : v),
      query: 'i',
    });
    expect(sections[0]!.fields.map((f) => (f as { label: string }).label)).toEqual(['Isekai']);
    expect(sections[1]!.fields.map((f) => (f as { label: string }).label)).toEqual(['Magic']);
  });

  test('a search that finds nothing says so', () => {
    const sections = filterOptionSections(genres, {}, () => {}, { options: [], labelOf: (v) => v, query: 'zz' });
    expect(sections[1]!.fields[0]).toMatchObject({ kind: 'value', label: 'Nothing matches “zz”' });
  });
});

test('a tag search or a long list can be searched', () => {
  expect(filterSearchable({ id: 't', label: 'Tags', type: 'tags' })).toBe(true);
  expect(filterSearchable(genres)).toBe(false);
});

describe('a tag filter that does not exclude', () => {
  test('is only excludable where the bridge says so', async () => {
    const { filterDefFromApi, filterExcludes } = await import('./filter-types');
    expect(filterExcludes(filterDefFromApi({ type: 'tag-multiselect', key: 't', label: 'Tags' }))).toBe(false);
    expect(filterExcludes(filterDefFromApi({ type: 'tag-multiselect', key: 't', label: 'Tags', excludable: true }))).toBe(true);
  });

  test('toggles a tag in and out, with no exclude step and no hint', () => {
    const tags: FilterDef = { id: 'tag', label: 'Tags', type: 'tags', options: [{ value: 'isekai', label: 'Isekai' }] };
    const changes: FilterValue[] = [];
    const sections = filterOptionSections(tags, { isekai: 'include' }, (v) => changes.push(v), staticOptions(tags));
    const [isekai] = checks(sections);
    isekai!.onPress();
    expect(changes).toEqual([{}]);
    expect(sections.every((s) => s.footer === undefined)).toBe(true);
  });

  test('goes to the bridge as the tags kept', async () => {
    const { filterValueToApi } = await import('./filter-types');
    const tags: FilterDef = { id: 'tag', label: 'Tags', type: 'tags' };
    expect(filterValueToApi(tags, { isekai: 'include' })).toEqual({ key: 'tag', value: ['isekai'] });
    expect(filterValueToApi({ ...tags, excludable: true }, { isekai: 'include', gore: 'exclude' })).toEqual({
      key: 'tag',
      value: { include: ['isekai'], exclude: ['gore'] },
    });
  });
});
