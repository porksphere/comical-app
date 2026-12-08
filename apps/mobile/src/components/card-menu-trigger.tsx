import { type MouseEvent, type ReactNode, useState } from 'react';
import { View, type ViewProps } from 'react-native';

import { openContextMenu, type ContextMenuRequest } from '@/components/context-menu-host';

/**
 * A card's menu on WEB: a right-click anywhere on the card opens the generic host's frosted panel
 * (context-menu-host.tsx) at the pointer, in place of the browser's own menu. Native cards open
 * theirs with a hold and never mount this. (A 3-dot button that faded in over the cover's corner
 * on hover opened the same menu, and was taken out: it sat on every cover the pointer crossed.)
 */
export function CardMenuTrigger({
  rows,
  children,
}: {
  rows: ContextMenuRequest['rows'];
  /** Told whether this card's menu is open: the pointer leaves the card for the menu, so a card that
   *  wants to stay marked as the one being acted on can't go by its own hover. */
  children: (menuOpen: boolean) => ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  // react-native-web forwards `onContextMenu` to the element; react-native's types don't know it.
  const rightClick = {
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault();
      setIsOpen(true);
      openContextMenu({ x: e.clientX, y: e.clientY, anchor: 'fixed', onClose: () => setIsOpen(false), rows });
    },
  } as ViewProps;

  return <View {...rightClick}>{children(isOpen)}</View>;
}
