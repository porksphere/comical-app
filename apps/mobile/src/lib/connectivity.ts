/**
 * Whether the device has a network at all. One answer for everything that behaves differently
 * without one: the reader says a chapter isn't downloaded instead of showing the request's error,
 * request-error toasts stand down, and page lists move to the copies on disk.
 *
 * Offline means the OS reports no connection (airplane mode, no Wi-Fi and no cellular). A network
 * that is up but reaches nothing still counts as online: only a request can find that out.
 */
import { observable } from '@legendapp/state';
import { use$ } from '@legendapp/state/react';
import * as Network from 'expo-network';
import { useEffect, useEffectEvent, useRef } from 'react';

const offline$ = observable(false);
const wentOffline = new Set<() => void>();
let installed = false;

function apply(state: { isConnected?: boolean }): void {
  const offline = state.isConnected === false;
  if (offline === offline$.peek()) return;
  offline$.set(offline);
  if (offline) for (const fn of wentOffline) fn();
}

export function installConnectivity(): void {
  if (installed) return;
  installed = true;
  try {
    void Network.getNetworkStateAsync().then(apply, () => {});
    Network.addNetworkStateListener(apply);
  } catch {
    // expo-network unavailable: the app carries on as online, as it did before this existed.
  }
}

export function isOffline(): boolean {
  return offline$.peek();
}

export function useOffline(): boolean {
  return use$(offline$);
}

/** What a reader says in place of the request's own error when there was never a network to ask. */
export const OFFLINE_NOT_KEPT = {
  chapter: "You're offline, and this chapter isn't downloaded.",
  series: "You're offline, and this series isn't downloaded.",
};
export const OFFLINE_NOT_SAVED = "You're offline, and this series isn't saved on this device.";

/** Ask again, once, when the network comes back to something that failed without it. */
export function useRetryOnReconnect(failed: boolean, retry: () => void): void {
  const offline = useOffline();
  const wasOffline = useRef(offline);
  const again = useEffectEvent(() => {
    if (failed) retry();
  });
  useEffect(() => {
    if (wasOffline.current && !offline) again();
    wasOffline.current = offline;
  }, [offline]);
}

/** Run `fn` each time the device loses its network. */
export function onWentOffline(fn: () => void): () => void {
  wentOffline.add(fn);
  return () => {
    wentOffline.delete(fn);
  };
}
