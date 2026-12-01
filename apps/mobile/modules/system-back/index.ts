/**
 * `system-back` — React Native's back callback under predictive back: registered where React
 * Native leaves it out (Android 13 to 15), and switched between the app's (`true`, the default) and
 * the system's, which takes it only while back would leave the app, so Android's predictive back
 * shows the home screen behind it (`lib/back-press.ts`). Android only; null elsewhere.
 */
import { requireOptionalNativeModule } from 'expo';

type SystemBack = {
  /** False where React Native's callback can't be found: back then stays React Native's. */
  setAppTakesBack(takes: boolean): Promise<boolean>;
};

export default requireOptionalNativeModule<SystemBack>('SystemBack');
