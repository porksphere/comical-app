import type { ImageStyle, StyleProp } from 'react-native';

import { BridgeThumb } from '@/components/bridge-thumb';

/**
 * A Library view's tile — the letter tile a bridge with no art gets, so Library's scopes are marked
 * the way Browse's are wherever either is listed. `view` is the selection (`null` for All, or a
 * collection id); only a collection takes an initial, from `name`.
 */
export function CollectionThumb({
  view,
  name,
  size,
  style,
}: {
  view: string | null;
  name: string;
  size: number;
  style?: StyleProp<ImageStyle>;
}) {
  return <BridgeThumb label={name} all={view === null} size={size} style={style} />;
}
