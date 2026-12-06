import { use$ } from '@legendapp/state/react';

import { showToast } from '@/components/toast';
import { challengeOf, seriesGoneReason, setRequestErrorListener } from '@/data/api';
import { isMissingBridgeRequest } from '@/data/known-bridges';
import { queryClient } from '@/data/query-client';
import type { Bridge, MissingBridge } from '@/data/types';
import { isWaiting } from '@/data/web-check';
import { isOffline } from '@/lib/connectivity';
import { shortError } from '@/lib/friendly-error';
import { persisted$ } from '@/lib/observable';

/**
 * `actions`: a toast when something the person did didn't take. `all`: one for every failed
 * request, a screen's own loading included, for working out what a server or a bridge is doing.
 */
export type ErrorToastMode = 'off' | 'actions' | 'all';

/**
 * An object, not a bare boolean — see `lightCards$` for why a persisted `false` crashes. `on` is
 * the switch this was before it had three positions, so a stored "off" stays off.
 */
const errorToasts$ = persisted$<{ on: boolean; all?: boolean }>('comical:error-toasts', { on: true });

function modeOf({ on, all }: { on: boolean; all?: boolean }): ErrorToastMode {
  if (!on) return 'off';
  return all ? 'all' : 'actions';
}

export function useErrorToasts(): ErrorToastMode {
  return modeOf(use$(errorToasts$));
}

export function setErrorToasts(mode: ErrorToastMode): void {
  errorToasts$.assign({ on: mode !== 'off', all: mode === 'all' });
}

const ERROR_TOAST_MS = 4000;

/** Out of the cache `useBridgeMap` keeps warm — never a fetch of its own from inside a failure. */
function cachedBridgeLists(): { installed: Bridge[]; missing: MissingBridge[] } {
  const installed: Bridge[] = [];
  const missing: MissingBridge[] = [];
  for (const [key, data] of queryClient.getQueriesData<Bridge[] | MissingBridge[]>({ queryKey: ['bridges'] })) {
    if (!Array.isArray(data)) continue;
    if (key.length === 2) installed.push(...(data as Bridge[]));
    else if (key[2] === 'missing') missing.push(...(data as MissingBridge[]));
  }
  return { installed, missing };
}

/**
 * Show a failed request as a red toast, as far as the setting asks. One failure tends to arrive as
 * several (a query and its retry, a screen's parallel requests to the same dead server), so a
 * message identical to the one still on screen is dropped rather than restarting the toast. Requests
 * to an uninstalled bridge, and for a series its source has removed, are skipped: the series page
 * says those itself. So is a request held up by a web check that is waiting for the person: the
 * prompt on Home says that. With no network at all nothing is shown: every request fails then, and
 * the person who turned on airplane mode knows why.
 */
export function installErrorToasts(): void {
  let last = { message: '', at: 0 };
  setRequestErrorListener((error, path, { action }) => {
    const mode = modeOf(errorToasts$.peek());
    if (mode === 'off' || (mode === 'actions' && !action)) return;
    if (isOffline()) return;
    if (seriesGoneReason(error) !== undefined) return;
    const challenge = challengeOf(error);
    if (challenge && isWaiting(challenge)) return;
    const { installed, missing } = cachedBridgeLists();
    if (isMissingBridgeRequest(path, installed, missing)) return;
    const message = shortError(error);
    const now = Date.now();
    if (message === last.message && now - last.at < ERROR_TOAST_MS) return;
    last = { message, at: now };
    showToast(message, { tone: 'error', durationMs: ERROR_TOAST_MS });
  });
}
