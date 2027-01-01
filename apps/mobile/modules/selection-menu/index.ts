/**
 * `selection-menu` — the app's own items in the menu the system raises over selected text, ahead
 * of the system's (Copy, Look Up, Translate), for any text inside the view: a web view's, whose
 * library can only replace that menu outright. On iOS the view also hands its `tint` down, the
 * colour the system draws the selection and its handles in.
 *
 * `onItem` says which item was picked; what was selected is for the text's owner to say.
 *
 * Null where the module isn't linked (web, a build from before it existed).
 */
import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import type { ColorValue, NativeSyntheticEvent, ViewProps } from 'react-native';

export type SelectionMenuItem = { key: string; label: string };

export type SelectionMenuViewProps = ViewProps & {
  /** Four at most. */
  items: SelectionMenuItem[];
  /** iOS. */
  tint?: ColorValue;
  onItem?: (event: NativeSyntheticEvent<{ key: string }>) => void;
};

export const SelectionMenuView: ComponentType<SelectionMenuViewProps> | null = requireOptionalNativeModule('SelectionMenu')
  ? requireNativeView<SelectionMenuViewProps>('SelectionMenu')
  : null;
