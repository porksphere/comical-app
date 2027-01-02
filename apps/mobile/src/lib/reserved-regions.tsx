import { observable } from '@legendapp/state';
import { use$ } from '@legendapp/state/react';
import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';

import { ReservedRegionsProbe, type ReservedRegion } from '../../modules/reserved-regions';

type Seen = { width: number; height: number; regions: readonly ReservedRegion[] };

const NONE: readonly ReservedRegion[] = [];

const seen$ = observable<Seen | undefined>(undefined);

const same = (a: Seen | undefined, b: Seen): boolean =>
  !!a &&
  a.width === b.width &&
  a.height === b.height &&
  a.regions.length === b.regions.length &&
  a.regions.every((r, i) => {
    const o = b.regions[i];
    return !!o && r.x === o.x && r.y === o.y && r.width === o.width && r.height === o.height;
  });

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

/**
 * The probe, filling the page the answer is for. While `hold` (the reader's bars are up) what it
 * reports is kept back: with its status bar showing the system counts that as covering the page
 * too, and a page set around it would be set anew each time the bars came and went.
 */
export function OcclusionReporter({ hold }: { hold: boolean }) {
  const latest = useRef<Seen | null>(null);
  const held = useRef(hold);
  useEffect(() => {
    held.current = hold;
    if (!hold && latest.current && !same(seen$.peek(), latest.current)) seen$.set(latest.current);
  }, [hold]);
  if (!ReservedRegionsProbe) return null;
  return (
    <ReservedRegionsProbe
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onRegions={(e) => {
        latest.current = e.nativeEvent;
        if (!held.current && !same(seen$.peek(), e.nativeEvent)) seen$.set(e.nativeEvent);
      }}
    />
  );
}
