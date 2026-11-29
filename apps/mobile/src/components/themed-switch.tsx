import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, View, type SwitchProps } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useDerivedValue, withTiming } from 'react-native-reanimated';

import { useHover } from '@/hooks/use-hover';
import { useTheme } from '@/hooks/use-theme';
import { hapticSelection } from '@/lib/haptics';

/**
 * The app's boolean control — ONE component so every toggle in Settings reads the same, on both
 * platforms and both themes.
 *
 * iOS gets react-native's real `Switch`, tinted with the app's accent instead of the OS default and
 * ticking a light haptic on every flip. That control is the platform idiom there and should stay
 * exactly what the OS draws.
 *
 * ANDROID gets Material 3's switch, drawn below: react-native's is the platform's older one, a thin
 * track under a thumb that overhangs it, and a Compose switch is a host a row, which a list of
 * toggles cannot afford.
 *
 * WEB gets the one below instead. react-native-web renders `Switch` as a DOM approximation of the
 * iOS pill — a ~51x31 fully-rounded track under a large circular thumb — which beside a settings
 * row on a desktop pane reads as a phone control someone dropped in. This one is the same idea at
 * desktop scale: smaller, flatter, hairlined so the off state has an edge on both themes, and with
 * the hover feedback a pointer expects and a touch screen has no use for. No haptics: there is no
 * Taptic Engine behind a trackpad.
 */
export function ThemedSwitch({ onValueChange, style, ...props }: SwitchProps) {
  const theme = useTheme();
  if (Platform.OS === 'web') return <WebSwitch onValueChange={onValueChange} style={style} {...props} />;
  if (Platform.OS === 'android') return <MaterialSwitch onValueChange={onValueChange} style={style} {...props} />;
  return (
    // eslint-disable-next-line comical/require-test-id -- transparent forwarder: testID flows through {...props}; callers (e.g. SettingsToggleRow) pass it.
    <Switch
      trackColor={{ false: theme.backgroundSelected, true: theme.accent }}
      thumbColor={theme.accentOn}
      ios_backgroundColor={theme.backgroundSelected}
      // RN's iOS Switch hard-codes `alignSelf: 'flex-start'` into its own style, which in a row
      // means TOP and silently beats the row's `alignItems: 'center'` — so on iOS (only) every
      // toggle floated above the middle of its settings row. Ours centers instead, and a caller's
      // own `style` still overrides it (it comes last in the array).
      style={[styles.centered, style]}
      onValueChange={(v) => {
        hapticSelection();
        onValueChange?.(v);
      }}
      {...props}
    />
  );
}

// Material 3's switch: a 52x32 track, its thumb 16dp and outlined while off, 24dp while on and 28dp
// under the finger.
const M3_TRACK_W = 52;
const M3_TRACK_H = 32;
const M3_OUTLINE = 2;
const M3_THUMB_OFF = 16;
const M3_THUMB_ON = 24;
const M3_THUMB_PRESSED = 28;
const M3_MS = 150;

function MaterialSwitch({ value, onValueChange, disabled, style, testID, ...props }: SwitchProps) {
  const theme = useTheme();
  const on = !!value;
  const [pressed, setPressed] = useState(false);
  const progress = useDerivedValue(() => withTiming(on ? 1 : 0, { duration: M3_MS }), [on]);
  const thumbSize = useDerivedValue(
    () => withTiming(pressed ? M3_THUMB_PRESSED : on ? M3_THUMB_ON : M3_THUMB_OFF, { duration: M3_MS }),
    [on, pressed],
  );
  // `inkUnread` is Material's outline role on Android.
  const trackStyle = useAnimatedStyle(
    () => ({
      backgroundColor: interpolateColor(progress.value, [0, 1], [theme.backgroundSelected, theme.accent]),
      borderColor: interpolateColor(progress.value, [0, 1], [theme.inkUnread, theme.accent]),
    }),
    [theme.backgroundSelected, theme.accent, theme.inkUnread],
  );
  const thumbStyle = useAnimatedStyle(() => {
    const size = thumbSize.value;
    const centre = M3_TRACK_H / 2 + progress.value * (M3_TRACK_W - M3_TRACK_H);
    return {
      width: size,
      height: size,
      borderRadius: size / 2,
      transform: [{ translateX: centre - size / 2 - M3_OUTLINE }],
      backgroundColor: interpolateColor(progress.value, [0, 1], [theme.inkUnread, theme.accentOn]),
    };
  }, [theme.inkUnread, theme.accentOn]);
  return (
    <Pressable
      {...props}
      testID={testID}
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled: !!disabled }}
      disabled={disabled}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      onPress={() => {
        hapticSelection();
        onValueChange?.(!on);
      }}
      hitSlop={8}
      style={[styles.centered, disabled && styles.materialDisabled, style]}>
      <Animated.View style={[styles.materialTrack, trackStyle]}>
        <Animated.View style={[styles.materialThumb, thumbStyle]} />
      </Animated.View>
    </Pressable>
  );
}

/** Track 34x20 against the platform switch's ~51x31 — a settings row is 44pt tall, and a control
 *  that fills two thirds of it is the row's loudest element rather than its answer. */
const TRACK_W = 34;
const TRACK_H = 20;
const THUMB = 16;
const INSET = (TRACK_H - THUMB) / 2;

function WebSwitch({ value, onValueChange, disabled, style, testID, ...props }: SwitchProps) {
  const theme = useTheme();
  const { hovered, handlers } = useHover();
  const on = !!value;
  // Animated rather than a re-render per flip: the thumb travels 14pt, which at a re-render is one
  // frame of teleport. `useDerivedValue` off the prop keeps the source of truth in React — this
  // control is not stateful, its parent is.
  const progress = useDerivedValue(() => withTiming(on ? 1 : 0, { duration: 140 }), [on]);
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.value * (TRACK_W - THUMB - INSET * 2) }],
  }));
  return (
    <Pressable
      {...props}
      {...handlers}
      testID={testID}
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onValueChange?.(!on)}
      style={[styles.centered, disabled && styles.disabled, style]}>
      <View
        style={[
          styles.track,
          {
            backgroundColor: on ? theme.accent : theme.backgroundSelected,
            // The off state is a neutral fill on a neutral surface, which on the light theme is two
            // near-whites — so it carries a border and the on state doesn't (an accent fill is its
            // own edge). Hover lifts the border rather than the fill: a pointer resting on a control
            // should say "this is live", not preview a value it hasn't set.
            borderColor: on ? 'transparent' : hovered ? theme.textSecondary : theme.barHairline,
          },
        ]}>
        <Animated.View style={[styles.thumb, { backgroundColor: theme.accentOn }, thumbStyle]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignSelf: 'center',
  },
  materialTrack: {
    width: M3_TRACK_W,
    height: M3_TRACK_H,
    borderRadius: M3_TRACK_H / 2,
    borderWidth: M3_OUTLINE,
    justifyContent: 'center',
  },
  materialThumb: {
    position: 'absolute',
    left: 0,
  },
  materialDisabled: {
    opacity: 0.38,
  },
  disabled: {
    opacity: 0.4,
  },
  track: {
    width: TRACK_W,
    height: TRACK_H,
    borderRadius: TRACK_H / 2,
    borderWidth: StyleSheet.hairlineWidth,
    padding: INSET,
    justifyContent: 'center',
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    // The thumb on the OFF state sits on a pale track on the light theme; without this it is a
    // white disc on near-white and the control looks empty rather than off.
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 1.5,
    shadowOffset: { width: 0, height: 1 },
  },
});
