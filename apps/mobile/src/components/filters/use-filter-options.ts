import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { queryKeys } from '@/data/queries';
import { useDebouncedValue } from '@/hooks/use-debounced-value';

import type { FilterOptions } from './filter-form';
import { labelFor, type FilterDef, type Option } from './filter-types';

/**
 * A filter's options for its checklist, narrowed by `query`. A static list narrows as it is
 * typed; a bridge's tag filter has no list and asks the bridge (`def.search`), debounced and cached
 * per source and query, the last results staying up while the next arrive. Every label a search
 * has returned is remembered, so a chosen tag keeps its name once the results move on.
 */
export function useFilterOptions(def: FilterDef, query: string): FilterOptions {
  const q = query.trim();
  const debounced = useDebouncedValue(q, 300);
  const search = def.type === 'tags' && !def.options ? def.search : undefined;
  const statics = def.type === 'multi' || def.type === 'includeExclude' || def.type === 'tags' ? def.options : undefined;
  const hints = def.type === 'tags' ? def.labelHints : undefined;
  const live = useQuery({
    queryKey: queryKeys.tagSearch(def.type === 'tags' ? (def.searchKey ?? def.id) : def.id, debounced),
    queryFn: () => search!(debounced),
    enabled: !!search,
    placeholderData: keepPreviousData,
  });
  // Folded in during render off the previous result's identity (AGENTS.md's pattern): each page of
  // results merges once, and the next render sees it merged and does nothing.
  const [known, setKnown] = useState<Option[]>([]);
  const [mergedFrom, setMergedFrom] = useState<Option[] | undefined>(undefined);
  if (live.data && live.data !== mergedFrom) {
    setMergedFrom(live.data);
    setKnown((prev) => {
      const map = new Map(prev.map((o) => [o.value, o.label]));
      for (const o of live.data!) map.set(o.value, o.label);
      return Array.from(map, ([value, label]) => ({ value, label }));
    });
  }
  const options = useMemo(() => {
    if (search) return live.data ?? [];
    const lower = q.toLowerCase();
    return (statics ?? []).filter((o) => o.label.toLowerCase().includes(lower));
  }, [search, live.data, statics, q]);
  return { options, labelOf: (v) => labelFor(statics ?? known, v, hints), query: q };
}
