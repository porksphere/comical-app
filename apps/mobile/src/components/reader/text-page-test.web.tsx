import { ThemedText } from '@/components/themed-text';

/** The trial is of a phone's web view and the pictures taken of it: a browser has neither. */
export function TextPageTest() {
  return (
    <ThemedText testID="text-page-test.device-only" type="small" themeColor="textSecondary">
      This test runs in the phone and tablet apps.
    </ThemedText>
  );
}
