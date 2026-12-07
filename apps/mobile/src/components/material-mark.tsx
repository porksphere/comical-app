import type { ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { MaterialOptionMenu, type MaterialOptionSection } from '@/components/overlay/material-option-menu';
import { Spacing } from '@/constants/theme';
import { useMenuMount } from '@/hooks/use-menu-mount';
import { useRipple } from '@/hooks/use-ripple';

/** The size of the picture a mark holds. */
export const MATERIAL_MARK = 32;

/**
 * The picture at the end of an Android tab's bar, where Material puts an account's: what the tab is
 * showing (Library's view, Browse's bridge, Search's source), opening what else it could show, as
 * the picture leading the iOS bar's menu does. The picture is the caller's, `MATERIAL_MARK` across
 * and round (`materialMarkStyles.picture`).
 */
export function MaterialMark({
  testID,
  accessibilityLabel,
  sections,
  children,
}: {
  testID: string;
  accessibilityLabel: string;
  sections: MaterialOptionSection[];
  children: ReactNode;
}) {
  const menu = useMenuMount();
  const ripple = useRipple({ borderless: true, radius: MATERIAL_MARK / 2 + Spacing.one });
  return (
    <Pressable
      testID={testID}
      onPress={menu.show}
      hitSlop={Spacing.one}
      android_ripple={ripple}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={styles.mark}>
      {children}
      {menu.mounted ? <MaterialOptionMenu expanded={menu.expanded} onClose={menu.close} sections={sections} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  mark: {
    padding: Spacing.one,
  },
});

export const materialMarkStyles = StyleSheet.create({
  picture: {
    borderRadius: MATERIAL_MARK / 2,
  },
});
