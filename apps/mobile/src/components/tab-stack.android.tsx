import { Slot } from 'expo-router';

import { BarScrolledProvider } from '@/components/bar-scrolled';
import { MaterialStack } from '@/components/material-stack';

/**
 * Android's tabs: each a native stack under Material's own top app bar (`MaterialStack`), but
 * Browse, which still draws its own over its screen alone (tab-stack.tsx). Its bar is bare over the
 * Home poster, whose colours run up under it, and the native bar draws a page under it only as
 * `transparent`, where it takes the first of every drag to slide while the list stands still. Each
 * keeps its own bar-scrolled state, as there.
 */
export default function TabStack({ tab }: { tab: string }) {
  return <BarScrolledProvider>{tab === '(home)' ? <Slot /> : <MaterialStack />}</BarScrolledProvider>;
}
