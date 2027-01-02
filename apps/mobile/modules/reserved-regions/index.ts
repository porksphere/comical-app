/**
 * `reserved-regions` reports the parts of a view the device covers, as UIKit gives them
 * (`UIView.reservedRegions(kind: .occlusion)`, iOS 27.1): a camera set in the screen, the Dynamic
 * Island. Each is a rectangle in the view's own points, of the hardware alone: a region's frame less
 * the room the system keeps around it for touches (`margins`). Only those over the view are given. With them comes the size the
 * view had when they were read.
 *
 * Null where the module isn't linked (Android, web, a build from before it existed). It reports
 * nothing before iOS 27.1.
 */
import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';

export type ReservedRegion = { x: number; y: number; width: number; height: number };

export type ReservedRegionsProbeProps = ViewProps & {
  onRegions?: (event: { nativeEvent: { width: number; height: number; regions: ReservedRegion[] } }) => void;
};

export const ReservedRegionsProbe: ComponentType<ReservedRegionsProbeProps> | null = requireOptionalNativeModule(
  'ReservedRegions',
)
  ? requireNativeView<ReservedRegionsProbeProps>('ReservedRegions')
  : null;
