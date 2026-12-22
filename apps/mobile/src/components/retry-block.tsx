import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { MaterialButton } from '@/components/material-button';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { challengeOf, loginRequiredOf, verifyChallenge } from '@/data/api';
import { canRunWebCheck } from '@/data/web-check';
import { useTheme } from '@/hooks/use-theme';
import { useRouter } from '@/lib/nav';

/** A real-API failure state: message + retry affordance. Shown instead of the
 *  old silent fall-back-to-mock-data behavior — see `src/data/source.ts`. Pass the
 *  `error` itself and a bridge asking for a sign-in also gets a way to its settings,
 *  and a site's anti-bot check a way to run it again. */
export function RetryBlock({ message, onRetry, error }: { message: string; onRetry: () => void; error?: unknown }) {
  const theme = useTheme();
  const router = useRouter();
  const signInTo = loginRequiredOf(error)?.bridgeId;
  const verify = challengeOf(error) && canRunWebCheck();
  const signIn = () => router.push({ pathname: '/bridge-settings', params: { bridgeId: signInTo } });
  const runCheck = () => void verifyChallenge(error).then((ok) => ok && onRetry());
  // Android's are Material's buttons: the way on filled, a plain retry tonal.
  if (Platform.OS === 'android') {
    return (
      <View style={styles.block}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.message} selectable>
          {message}
        </ThemedText>
        <View style={[styles.actions, styles.materialActions]}>
          {signInTo && <MaterialButton testID="retry.sign-in" label="Sign in" variant="filled" onPress={signIn} />}
          {verify && <MaterialButton testID="retry.verify" label="Verify" variant="filled" onPress={runCheck} />}
          {!verify && <MaterialButton testID="retry.button" label="Retry" variant={signInTo ? 'text' : 'tonal'} onPress={onRetry} />}
        </View>
      </View>
    );
  }
  return (
    <View style={styles.block}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.message} selectable>
        {message}
      </ThemedText>
      <View style={styles.actions}>
        {signInTo && (
          <Pressable
            testID="retry.sign-in"
            onPress={signIn}
            hitSlop={8}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Sign in
            </ThemedText>
          </Pressable>
        )}
        {verify && (
          <Pressable testID="retry.verify" onPress={runCheck} hitSlop={8}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Verify
            </ThemedText>
          </Pressable>
        )}
        {/* Under a check, Verify is the retry: the request alone would only be challenged again. */}
        {!verify && (
          <Pressable testID="retry.button" onPress={onRetry} hitSlop={8}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Retry
            </ThemedText>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.five,
    alignItems: 'center',
    gap: Spacing.two,
  },
  message: {
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.four,
  },
  materialActions: {
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
});
