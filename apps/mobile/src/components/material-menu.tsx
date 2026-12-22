import type { ReactNode } from 'react';

import type { MenuRowSpec } from '@/components/context-menu-material';

export { MENU_EXIT_MS } from '@/hooks/use-menu-mount';

/** What the menu draws of a row: a `MenuRowSpec` is one. */
export type MaterialMenuRow = Pick<MenuRowSpec, 'testID' | 'label' | 'onPress'> &
  Partial<Pick<MenuRowSpec, 'symbol' | 'active' | 'primary' | 'destructive' | 'disabled' | 'loading'>>;

export type MaterialMenuSection = { label?: string; rows: MaterialMenuRow[] };

export type MaterialMenuProps = {
  rows?: MenuRowSpec[];
  /** The rows already in sections, each under its label, in place of `rows`. */
  sections?: MaterialMenuSection[];
  /** What the menu is of, above its rows. */
  title?: string;
  expanded: boolean;
  onClose: () => void;
  /** A row's press leaves the menu up. */
  staysOpen?: boolean;
};

export type MaterialMenuPanelProps = {
  rows?: MaterialMenuRow[];
  sections?: MaterialMenuSection[];
  title?: string;
  width: number;
};

/** Material's menu item, in dp. */
export const MATERIAL_MENU_ROW_HEIGHT: number = 0;

/** The height of a `MaterialMenuPanel` of `rows` items in `sections` groups. */
export const materialMenuPanelHeight: (rows: number, sections?: number) => number = () => 0;

/** Android's dropdown menu, and its items drawn in place (material-menu.android). Both are
 *  Compose's, which a web bundle cannot hold, so every other platform gets these. */
export const MaterialMenu: (props: MaterialMenuProps) => ReactNode = () => null;
export const MaterialMenuPanel: (props: MaterialMenuPanelProps) => ReactNode = () => null;
