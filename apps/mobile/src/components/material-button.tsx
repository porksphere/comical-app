import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Motion, Shape } from '@/constants/material';
import { useRipple } from '@/hooks/use-ripple';
import { useTheme } from '@/hooks/use-theme';

/** Material's small button (40dp). */
export const BUTTON_HEIGHT = 40;

/**
 * Material 3 Expressive's button, drawn in React Native for a button in content (a retry, an empty
 * screen's way on): `filled` in the primary colour, `tonal` on the secondary container, `text`
 * bare. Round at rest, and its corners square off under the finger as Expressive's do, on the
 * spatial spring, with the ripple over it. Android only; web keeps its own.
 */
export function MaterialButton({
  label,
  variant = 'tonal',
  leading,
  onPress,
  disabled,
  testID,
  accessibilityLabel,
}: {
  label: string;
  variant?: 'filled' | 'tonal' | 'text';
  leading?: ReactNode;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const fill = variant === 'filled' ? theme.accent : variant === 'tonal' ? theme.chipFill : undefined;
  const ink = variant === 'filled' ? theme.accentOn : variant === 'tonal' ? theme.chipText : theme.accent;
  const ripple = useRipple({ on: ink });
  const pressed = useSharedValue(0);
  const shape = useAnimatedStyle(() => ({
    borderRadius: BUTTON_HEIGHT / 2 - pressed.value * (BUTTON_HEIGHT / 2 - Shape.small),
  }));
  return (
    <Animated.View style={[styles.clip, shape, disabled && styles.disabled]}>
      <Pressable
        testID={testID}
        onPress={onPress}
        disabled={disabled}
        onPressIn={() => pressed.set(withSpring(1, Motion.spatial.fast))}
        onPressOut={() => pressed.set(withSpring(0, Motion.spatial.default))}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: !!disabled }}
        android_ripple={ripple}
        style={[styles.button, fill ? { backgroundColor: fill } : null, variant === 'text' && styles.text]}>
        {leading ? <View style={styles.leading}>{leading}</View> : null}
        <ThemedText numberOfLines={1} style={[styles.label, { color: ink }]}>
          {label}
        </ThemedText>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  button: {
    height: BUTTON_HEIGHT,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  text: {
    paddingHorizontal: 12,
  },
  leading: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Material's label large.
  label: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: 0.1,
  },
  disabled: {
    opacity: 0.38,
  },
});
