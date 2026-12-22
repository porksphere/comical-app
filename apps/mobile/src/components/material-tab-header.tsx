import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { HoldActionTarget } from '@/components/hold-action-target';
import { useSubtitleSelectorStyle } from '@/components/selector';
import { type TabFilter, TabFilterField, TabFilterTrigger } from '@/components/tab-filter';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useContentWidth } from '@/hooks/use-content-width';
import { useMaterialHeader } from '@/lib/material-stack';
import { testId } from '@/lib/test-id';

// The bar's own insets, set rather than left to the theme, so the title's room can be worked out.
const INSET_START = Spacing.three;
const INSET_END = Spacing.one;

export type MaterialTabFilter = { filter: TabFilter; testID: string; placeholder: string };

type Lead =
  | {
      title: string;
      holdTestID: string;
      /** The tab's in-place filter: its trigger leads the trailing items, its field the title's place while open. */
      filter?: MaterialTabFilter;
      field?: never;
    }
  | {
      /** A field in the title's place for good: the Search tab's, as the Play Store's search bar is its bar. */
      field: ReactNode;
      title?: never;
      holdTestID?: never;
      filter?: never;
    };

type Props = Lead & {
  /** The rest of the iOS bar's items, in its order, after the filter's trigger. */
  trailing?: ReactNode;
  /** Kept over the list rather than scrolled away with it, for a bar holding what is typed into. */
  pinned?: boolean;
};

/**
 * A tab's Material app bar on Android (`material-stack`), in the iOS bar's shape: the title at the
 * leading edge in the title typeface, the NSFW hold target as every tab's title is there, and the
 * tab's controls trailing. The bar is native, so it slides away with the list and lifts over it by
 * itself; what stands in it is React Native, with Material dropdowns.
 *
 * The bar lays its two slots out natively, each at the size React Native gives it, so the title is
 * given the room the trailing controls leave it.
 */
export function MaterialTabHeader({ title, holdTestID, filter, trailing, field, pinned }: Props) {
  const width = useContentWidth();
  const [trailingWidth, setTrailingWidth] = useState(0);
  const hasTrailing = !!filter || trailing != null;
  const room = Math.max(0, width - INSET_START - INSET_END - (hasTrailing ? trailingWidth : 0) - Spacing.two);
  const wide =
    field ??
    (filter?.filter.open ? (
      <TabFilterField filter={filter.filter} testID={filter.testID} placeholder={filter.placeholder} />
    ) : null);
  useMaterialHeader({
    android: {
      contentInsetStart: INSET_START,
      contentInsetEnd: INSET_END,
      ...(pinned && { scrollFlagScroll: false }),
      leadingSubview: {
        render: () =>
          wide || title === undefined ? (
            <View style={[styles.field, { width: room }]}>{wide}</View>
          ) : (
            <View style={{ maxWidth: room }}>
              <MaterialTabTitle title={title} holdTestID={holdTestID} />
            </View>
          ),
      },
      trailingSubview: hasTrailing
        ? {
            render: () => (
              <View style={styles.actions} onLayout={(e) => setTrailingWidth(e.nativeEvent.layout.width)}>
                {filter ? (
                  <TabFilterTrigger filter={filter.filter} testID={filter.testID} placeholder={filter.placeholder} />
                ) : null}
                {trailing}
              </View>
            ),
          }
        : undefined,
    },
  });
  return null;
}

/** A tab's title as Android's bars set it: the title typeface, and the NSFW hold, as on iOS. */
export function MaterialTabTitle({ title, holdTestID }: { title: string; holdTestID: string }) {
  const type = useSubtitleSelectorStyle(title);
  return (
    // The hold target centres itself; this keeps the title at the leading edge of whatever holds it.
    <View style={styles.title}>
      <HoldActionTarget testID={holdTestID} label={title}>
        <ThemedText testID={testId('screen-title', title)} numberOfLines={1} style={type.label}>
          {title}
        </ThemedText>
      </HoldActionTarget>
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingLeft: Spacing.two,
  },
});
