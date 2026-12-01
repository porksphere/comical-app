import { observable } from '@legendapp/state';
import { useNavigationContainerRef } from 'expo-router';
import { useEffect } from 'react';
import { BackHandler, Platform } from 'react-native';

import { logDiagnostic } from '@/lib/diagnostics';

import SystemBack from '../../modules/system-back';

/** How many of the app's own back handlers are listening (a popup, a series layer, the reader). */
const listening$ = observable(0);

/**
 * Listens for Android's back, as `BackHandler` does (the latest listener first; `true` takes the
 * press), and counts the app's listeners: every one of the app's own goes through here, so that
 * `useSystemBackAtRoot` knows when back would only leave the app.
 */
export function addBackPress(handler: () => boolean): { remove: () => void } {
  const sub = BackHandler.addEventListener('hardwareBackPress', handler);
  listening$.set((n) => n + 1);
  let removed = false;
  return {
    remove: () => {
      if (removed) return;
      removed = true;
      sub.remove();
      listening$.set((n) => n - 1);
    },
  };
}

/**
 * Android: back is handed to the system whenever it would only leave the app — no navigator can
 * go back and none of the app's listeners is up — so the predictive back gesture shows the home
 * screen behind the app as it is swiped away (`modules/system-back`). Otherwise back is React
 * Native's, as it always was. The navigators' own listener (expo-router's) takes back exactly when
 * one can go back, so the two together are every listener there is. Mounted once, at the root.
 */
export function useSystemBackAtRoot(): void {
  const navigation = useNavigationContainerRef();
  useEffect(() => {
    if (Platform.OS !== 'android' || !SystemBack) return;
    const module = SystemBack;
    let held: boolean | null = null;
    let missing = false;
    const update = () => {
      const takes = listening$.peek() > 0 || !navigation.isReady() || navigation.canGoBack();
      if (takes === held) return;
      held = takes;
      void module.setAppTakesBack(takes).then((found) => {
        if (found || missing) return;
        missing = true;
        logDiagnostic('system-back', "React Native's back callback wasn't found: the home preview stays off");
      });
    };
    update();
    const offState = navigation.addListener('state', update);
    const offListening = listening$.onChange(update);
    return () => {
      offState();
      offListening();
      void module.setAppTakesBack(true);
    };
  }, [navigation]);
}
