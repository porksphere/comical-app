import { Slot } from 'expo-router';

import { BarScrolledProvider } from '@/components/bar-scrolled';
import { MaterialStack } from '@/components/material-stack';

/**
 * Android's tabs: Library is a native stack under Material's own top app bar (`MaterialStack`),
 * the others still their screen alone, drawing the custom TabTitleBar (tab-stack.tsx). Each keeps
 * its own bar-scrolled state, as there.
 */
export default function TabStack({ tab }: { tab: string }) {
  return <BarScrolledProvider>{tab === 'library' ? <MaterialStack /> : <Slot />}</BarScrolledProvider>;
}
