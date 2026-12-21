import { Platform } from 'react-native';

import { desktopShell } from '@/lib/desktop-shell';

import type { Surface } from './index';

/** The surfaces this copy of the app is. */
export function surfacesHere(): Surface[] {
  if (Platform.OS === 'ios' || Platform.OS === 'android') return [Platform.OS];
  return desktopShell() ? ['web', 'desktop'] : ['web'];
}
