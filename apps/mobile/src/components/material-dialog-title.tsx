import { Text } from '@expo/ui/jetpack-compose';

/**
 * A Material dialog's title, in headline small: `Text` sets its own style over the one the
 * dialog's title slot provides, so a bare `Text` came out at body size. Imported by `.android`
 * files only.
 */
export function DialogTitle({ children }: { children: string }) {
  return <Text style={{ typography: 'headlineSmall' }}>{children}</Text>;
}
