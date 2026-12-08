import { useQuery } from '@tanstack/react-query';

import { queryKeys } from '@/data/queries';
import type { CoverGlow } from '@/lib/cover-glow';
import { readCoverGlow } from '@/lib/cover-glow-reader';

/** A cover's dark-mode glow tints: `undefined` until they're read, `null` where they can't be.
 *  `uri` undefined asks for nothing: light mode has no use for them. */
export function useCoverGlow(uri: string | undefined): CoverGlow | null | undefined {
  const { data, isError } = useQuery({
    queryKey: queryKeys.coverGlow(uri ?? ''),
    queryFn: () => readCoverGlow(uri ?? ''),
    enabled: !!uri,
    staleTime: Infinity,
    retry: false,
  });
  return isError ? null : data;
}
