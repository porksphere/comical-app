import { observable } from '@legendapp/state';
import { use$ } from '@legendapp/state/react';
import { StyleSheet } from 'react-native';

import { ReservedRegionsProbe, type ReservedRegion } from '../../modules/reserved-regions';

const NONE: readonly ReservedRegion[] = [];

const seen$ = observable<{ width: number; height: number; regions: readonly ReservedRegion[] } | undefined>(undefined);

/**
 * The parts of a full-screen page of this size that the device covers (a camera set in the
 * screen), as the system says them, in the page's points. None until a reporter of this size has
 * said: before iOS 27.1, off iOS, and for the first frames of the first page of a size. What one
 * page was told is kept for the next of its size.
 */
export function useOcclusions(width: number, height: number): readonly ReservedRegion[] {
  const seen = use$(seen$);
  return seen && Math.abs(seen.width - width) < 1 && Math.abs(seen.height - height) < 1 ? seen.regions : NONE;
}

/** The probe, filling the page the answer is for. */
export function OcclusionReporter() {
  if (!ReservedRegionsProbe) return null;
  return <ReservedRegionsProbe style={StyleSheet.absoluteFill} pointerEvents="none" onRegions={(e) => seen$.set(e.nativeEvent)} />;
}
