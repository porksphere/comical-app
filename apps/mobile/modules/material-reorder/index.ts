/**
 * `material-reorder` — a Jetpack Compose column whose rows are held and dragged into order:
 * Compose has no reorderable list of its own yet (issuetracker b/181282427), so this one is ours
 * until it does. Its children are the rows, @expo/ui list items in the order of `keys`; the column
 * cuts them to Expressive's segmented list. Composed inside a `MaterialHost`. Android only;
 * `components/settings/settings-list.android.tsx` is what draws it.
 */
import { requireNativeView } from 'expo';
import type { ComponentType, ReactNode } from 'react';

export type MaterialReorderColumnProps = {
  /** Each row's key, in the order the children are given. */
  keys: string[];
  /** Off while another mode owns the rows (a screen's select mode). */
  dragEnabled?: boolean;
  /** Between rows, in dp. */
  gap?: number;
  /** The group's outer corners, and those between its rows. */
  outerCorner?: number;
  innerCorner?: number;
  /** How far the screen's bars reach over its scroll view, top and bottom: the edge scroll
   *  starts that far in. */
  edgeTop?: number;
  edgeBottom?: number;
  /** Every row's key in the new order, as a row is put down. */
  onReorder: (event: { nativeEvent: { keys: string[] } }) => void;
  children: ReactNode;
};

export const MaterialReorderColumn: ComponentType<MaterialReorderColumnProps> = requireNativeView(
  'MaterialReorder',
  'MaterialReorderColumn',
);
