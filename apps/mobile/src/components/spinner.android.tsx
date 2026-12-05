import { LoadingIndicator } from '@expo/ui/jetpack-compose';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { MaterialHost } from '@/components/material-host';
import type { SpinnerProps } from '@/components/spinner';
import { useTheme } from '@/hooks/use-theme';

// Material's loading indicator without its container: 48dp.
const SIZE = 48;

/**
 * Android: a control's wait is the platform's spinner in the primary colour; a screen's is
 * Material 3 Expressive's loading indicator, the shape that morphs as it turns, hosted from
 * Compose only while the wait lasts.
 */
export function Spinner({ page, color, style, testID, ...props }: SpinnerProps) {
  const theme = useTheme();
  if (page) {
    return (
      <View testID={testID} style={[styles.box, style]}>
        <MaterialHost style={StyleSheet.absoluteFill}>
          <LoadingIndicator color={typeof color === 'string' ? color : theme.accent} />
        </MaterialHost>
      </View>
    );
  }
  return <ActivityIndicator {...props} testID={testID} style={style} color={color ?? theme.accent} />;
}

const styles = StyleSheet.create({
  box: {
    width: SIZE,
    height: SIZE,
    alignSelf: 'center',
  },
});
