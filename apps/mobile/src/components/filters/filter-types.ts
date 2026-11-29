// Reusable filter definitions + value helpers. These are data-only so the same
// filters can be declared once and rendered anywhere (e.g. a search page, a
// per-source config, etc.).

import { RowHeight, Spacing } from '@/constants/theme';
import type { ApiFilter } from '@/data/api';

// Shared layout knobs so every control on the filter bar — filters, the Sort
// pill, and the overflow chip — reads as one family (same height + corner
// radius). Tune here to resize the whole row at once.
export const CONTROL_HEIGHT = RowHeight;
export const CONTROL_RADIUS = Spacing.three;

export type TriValue = 'include' | 'exclude';
export type TriState = Record<string, TriValue>;

/** An option's `value` (sent to the API, used as the selection key) can differ
 *  from its `label` (shown to the user) — e.g. a bridge's genre filter may use
 *  opaque numeric ids as values with human-readable names as labels. */
export type Option = { value: string; label: string };

export type FilterDef =
  | { id: string; label: string; type: 'string'; placeholder?: string }
  | { id: string; label: string; type: 'toggle' }
  | { id: string; label: string; type: 'number'; min: number; max: number; step?: number; default?: number; unit?: string }
  /** `single: true` renders as a one-at-a-time picker (maps a contract `select` filter). */
  | { id: string; label: string; type: 'multi'; options: Option[]; selectAllByDefault?: boolean; single?: boolean }
  | { id: string; label: string; type: 'includeExclude'; options: Option[] }
  /** Static tag list when `options` is given; otherwise `search` drives a live async lookup
   *  (maps a contract `tag-multiselect` filter, whose tags come from `GET /bridges/:id/tags`).
   *  `labelHints` seeds id→label pairs for values selected out-of-band (a tapped tag chip on a
   *  series) so they render with their name before any live search has returned them — it never
   *  turns the filter into a static list (that's `options`'s job), it only aids label lookup. */
  | {
      id: string;
      label: string;
      type: 'tags';
      /** The bridge takes tags to leave out as well as tags to keep (the contract's `excludable`):
       *  then its value goes out as `{ include, exclude }`, otherwise as the tags kept. */
      excludable?: boolean;
      options?: Option[];
      search?: (query: string) => Promise<Option[]>;
      /** Per-source cache token for the live `search` (e.g. the bridge id) — see queries.ts
       *  `tagSearch`, so one bridge's tag results don't collide with another's in the global cache. */
      searchKey?: string;
      labelHints?: Record<string, string>;
    };

export type FilterValue = string | number | boolean | string[] | TriState;

/** Look up an option's display label by value: the static `options` first, then
 *  any `hints` map (id→label pairs known out-of-band, e.g. a tapped tag chip),
 *  falling back to the value itself. */
export function labelFor(options: Option[] | undefined, value: string, hints?: Record<string, string>): string {
  return options?.find((o) => o.value === value)?.label ?? hints?.[value] ?? value;
}

/** The initial value for a filter (supports multi-select that starts fully selected). */
export function initialValue(def: FilterDef): FilterValue {
  switch (def.type) {
    case 'string':
      return '';
    case 'toggle':
      return false;
    case 'number':
      return def.default ?? def.min;
    case 'multi':
      return def.selectAllByDefault ? def.options.map((o) => o.value) : [];
    case 'includeExclude':
    case 'tags':
      return {};
  }
}

/** Adapt a bridge-advertised `@comical/contract` filter into this UI's `FilterDef`. */
export function filterDefFromApi(f: ApiFilter): FilterDef {
  switch (f.type) {
    case 'text':
      return { id: f.key, label: f.label, type: 'string' };
    case 'toggle':
      return { id: f.key, label: f.label, type: 'toggle' };
    case 'number':
      return { id: f.key, label: f.label, type: 'number', min: f.min ?? 0, max: f.max ?? 9999 };
    case 'select':
      return { id: f.key, label: f.label, type: 'multi', options: f.options, single: true };
    case 'multiselect':
      return f.excludable
        ? { id: f.key, label: f.label, type: 'includeExclude', options: f.options }
        : { id: f.key, label: f.label, type: 'multi', options: f.options, selectAllByDefault: f.defaultAll };
    case 'tag-multiselect':
      // Populated by the caller with a live `GET /bridges/:id/tags?q=` search — see index.tsx.
      return { id: f.key, label: f.label, type: 'tags', ...(f.excludable && { excludable: true }) };
  }
}

/**
 * Convert this UI's `FilterValue` back into the `@comical/contract` shape for a
 * query — `null` when the value is still at its untouched `initialValue`, so an
 * unset filter never counts as "active" (which is what decides whether Search
 * runs at all — see `scope` in `app/search.tsx`). A `number` filter's initial value
 * is its `default`/`min`, not empty, so it needs an explicit comparison rather
 * than a truthiness check; same for a `multi` filter that starts fully selected
 * (`selectAllByDefault`) — its initial value is a full, non-empty array.
 */
export function filterValueToApi(def: FilterDef, value: FilterValue): { key: string; value: unknown } | null {
  switch (def.type) {
    case 'string': {
      const s = value as string;
      return s ? { key: def.id, value: s } : null;
    }
    case 'toggle':
      return value ? { key: def.id, value: true } : null;
    case 'number': {
      const n = value as number;
      return n === initialValue(def) ? null : { key: def.id, value: n };
    }
    case 'multi': {
      const arr = (value as string[]) ?? [];
      const initial = initialValue(def) as string[];
      const atInitial = arr.length === initial.length && arr.every((v) => initial.includes(v));
      if (!arr.length || atInitial) return null;
      return { key: def.id, value: def.single ? arr[0] : arr };
    }
    case 'includeExclude':
    case 'tags': {
      const tri = (value as TriState) ?? {};
      const include = Object.keys(tri).filter((k) => tri[k] === 'include');
      const exclude = filterExcludes(def) ? Object.keys(tri).filter((k) => tri[k] === 'exclude') : [];
      if (!include.length && !exclude.length) return null;
      return { key: def.id, value: filterExcludes(def) ? { include, exclude } : include };
    }
  }
}

/** Whether a filter's options can be chosen against: an excludable multiselect always, a tag filter
 *  where its bridge says so. */
export function filterExcludes(def: FilterDef): boolean {
  return def.type === 'includeExclude' || (def.type === 'tags' && !!def.excludable);
}

/** An option tapped in a filter's checklist: cycled through included, excluded and neither where the
 *  filter excludes (`cycleTri`), toggled in and out where it doesn't. */
export function tapTri(def: FilterDef, tri: TriState, option: string): TriState {
  const next = { ...tri };
  const state = filterExcludes(def) ? cycleTri(tri[option]) : tri[option] ? undefined : 'include';
  if (state) next[option] = state;
  else delete next[option];
  return next;
}

/** What a tap does in a filter's checklist, said under it. */
export function tapHint(def: FilterDef): string | undefined {
  return filterExcludes(def) ? 'Tap to include, again to exclude, and again to clear.' : undefined;
}

export type ChipTone = 'include' | 'exclude' | 'neutral';
export type ChipItem = { key: string; label: string; tone: ChipTone };

/** Summarize a filter's value as chips for the trigger button. */
export function summarize(def: FilterDef, value: FilterValue): ChipItem[] {
  switch (def.type) {
    case 'string': {
      const s = (value as string) ?? '';
      return s ? [{ key: 's', label: `"${s}"`, tone: 'neutral' }] : [];
    }
    case 'toggle':
      return value ? [{ key: 't', label: 'On', tone: 'neutral' }] : [];
    case 'number': {
      const n = value as number;
      return n != null ? [{ key: 'n', label: `${n}${def.unit ?? ''}`, tone: 'neutral' }] : [];
    }
    case 'multi': {
      const arr = (value as string[]) ?? [];
      return arr.map((v) => ({ key: v, label: labelFor(def.options, v), tone: 'neutral' as ChipTone }));
    }
    case 'includeExclude':
    case 'tags': {
      // A live-search `tags` filter has no static `options`; its `labelHints` cover
      // values selected out-of-band (a tapped tag chip) so the chip shows the name.
      const hints = def.type === 'tags' ? def.labelHints : undefined;
      const tri = (value as TriState) ?? {};
      const inc = Object.keys(tri).filter((k) => tri[k] === 'include');
      const exc = Object.keys(tri).filter((k) => tri[k] === 'exclude');
      return [
        ...inc.map((v) => ({ key: `+${v}`, label: labelFor(def.options, v, hints), tone: 'include' as ChipTone })),
        ...exc.map((v) => ({ key: `-${v}`, label: labelFor(def.options, v, hints), tone: 'exclude' as ChipTone })),
      ];
    }
  }
}

export function emptyText(def: FilterDef): string {
  return def.type === 'string' ? 'None' : 'Any';
}

/** Cycle a tri-state value: off → include → exclude → off. */
export function cycleTri(current: TriValue | undefined): TriValue | undefined {
  if (!current) return 'include';
  if (current === 'include') return 'exclude';
  return undefined;
}
