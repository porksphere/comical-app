import { Image } from 'expo-image';
import { useState } from 'react';
import { ImageStyle, StyleProp, StyleSheet } from 'react-native';

import { AsteriskIcon } from '@/components/icons/ui-icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ContinuousCorner } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A bridge's thumbnail: the image if `uri` is set and loads, otherwise a
 *  fallback of the bridge name's first letter — so every bridge reads
 *  consistently (dropdown rows, the browse top bar, …) whether or not it has
 *  art, and a broken/unreachable thumbnail URL degrades the same way as
 *  having none.
 *
 *  `size` sets the box's width/height (and scales the fallback letter). Pass
 *  `fill` instead when the box's size is already controlled by an external
 *  (possibly animated) wrapper — e.g. the browse top bar sizes its thumbnail
 *  wrapper via a reanimated style, and an explicit width/height here would
 *  fight that: `StyleSheet.absoluteFill` has no width/height keys to
 *  override ours with, so both would apply at once, pinning the image at a
 *  fixed size anchored top-left inside the (larger) animated box instead of
 *  stretching to fill it. `size` still drives the fallback letter's scale. */
export function BridgeThumb({
  uri,
  label,
  all,
  size,
  fill,
  style,
}: {
  uri?: string;
  label: string;
  /** The mark for everything at once, an asterisk on the tile in place of an initial: Library's
   *  All, and Comical, the bridge that is every bridge. */
  all?: boolean;
  size: number;
  fill?: boolean;
  style?: StyleProp<ImageStyle>;
}) {
  // Keyed to the image that failed, not a bare flag: the browse top bar keeps ONE of these and swaps
  // the bridge under it, and a flag would let one bridge's broken icon turn every bridge after it
  // into a letter.
  const [failedFor, setFailedFor] = useState<unknown>(undefined);
  const boxStyle = fill ? StyleSheet.absoluteFill : { width: size, height: size };
  const failed = uri !== undefined && failedFor === uri;
  if (all || !uri || failed) {
    const letter = label.trim().charAt(0).toUpperCase() || '?';
    return (
      <ThemedView type="tileWash" style={[boxStyle, ContinuousCorner, styles.fallback, style]}>
        {all ? (
          <AllMark size={size} />
        ) : (
          <ThemedText style={{ fontSize: size * LETTER_SCALE, lineHeight: size, fontWeight: '700' }}>{letter}</ThemedText>
        )}
      </ThemedView>
    );
  }
  // The corner CURVE, not the radius — every caller sets its own radius and keeps it; this only
  // says how that corner is drawn (see `ContinuousCorner`). Here rather than at the six call sites
  // because a bridge's tile should be the same shape wherever it appears.
  return <Image source={{ uri }} style={[boxStyle, ContinuousCorner, style]} onError={() => setFailedFor(uri)} />;
}

/** The asterisk, stood as tall as the others' initials. Its box is an EVEN number of pixels smaller
 *  than the tile, so the margin either side is a whole pixel and the same one: lucide's asterisk is
 *  drawn about its box's centre, and a half-pixel split is the only thing that could put it off the
 *  tile's. It spans half its box, so a box nearly the tile's size is what matches the initials. */
function AllMark({ size }: { size: number }) {
  const theme = useTheme();
  return <AsteriskIcon color={theme.text} size={size - 2 * Math.round(size * 0.07)} strokeWidth={2.5} />;
}

/** The fallback letter's size against its tile. The letter is the whole of the tile's content, so
 *  it is set to fill it the way art would rather than sit in it like a label. */
const LETTER_SCALE = 0.62;

const styles = StyleSheet.create({
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
