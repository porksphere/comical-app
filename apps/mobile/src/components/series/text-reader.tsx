import { forwardRef, useEffect, useState, type ComponentPropsWithoutRef } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ReaderPaneHandle } from '@/components/series/reader-pane';
import { TextReaderPane } from '@/components/series/text-reader-pane';
import { OcclusionReporter } from '@/lib/reserved-regions';

type PaneProps = ComponentPropsWithoutRef<typeof TextReaderPane>;

/** How long a chapter left by a turn is kept over the one opening, where that one never says it
 *  is drawn. */
const HOLD_MS = 1500;

/**
 * The prose reader across chapters. A chapter is a pane of its own (`TextReaderPane`), mounted
 * anew for each (`paneKey`), and a new pane is an empty page until its document has laid the
 * chapter out. So a chapter left by a turn is not taken away at once: its pane has turned onto the
 * next chapter's page already, which is the page the new pane opens on, and it stays over the new
 * one until that is drawn. Turning from one chapter to the next is then a page turned, and nothing
 * else is seen.
 *
 * The pane arriving is put UNDER the one leaving, before it among the children: the one leaving is
 * then never moved, and a web view moved is a web view that may be drawn anew.
 */
export const TextReader = forwardRef<ReaderPaneHandle, PaneProps & { paneKey: string }>(function TextReader(
  { paneKey, ...props },
  ref,
) {
  const [leaving, setLeaving] = useState<{ key: string; props: PaneProps } | null>(null);
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLeaving(null), HOLD_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  const held = leaving && leaving.key !== paneKey ? leaving : null;
  return (
    <View style={{ width: props.width, height: props.height }}>
      <OcclusionReporter hold={props.chromeVisible} />
      <View key={paneKey} style={StyleSheet.absoluteFill}>
        <TextReaderPane
          {...props}
          ref={ref}
          onCrossed={(step) => {
            setLeaving({ key: paneKey, props });
            props.onCrossChapter(step);
          }}
          // A frame on from the document's word: what it drew has reached the screen.
          onDrawn={() => requestAnimationFrame(() => setLeaving(null))}
        />
      </View>
      {held ? (
        // Touches stop here: the pane under it is not yet the page that is seen.
        <View key={held.key} style={StyleSheet.absoluteFill} pointerEvents="box-only">
          <TextReaderPane {...held.props} keyboard={false} />
        </View>
      ) : null}
    </View>
  );
});
