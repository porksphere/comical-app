/**
 * Which failed requests become a toast. A screen says when its own load failed, so by default a
 * toast is only for something the person did that didn't take, and never while the device has no
 * network: every request fails then, and each used to put the system's "appears to be offline"
 * over the screen.
 */
import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { observable } from '@legendapp/state';

type Listener = (error: Error, path: string | undefined, info: { action: boolean }) => void;

let listener!: Listener;
let offline = false;
const shown: string[] = [];

mock.module('@/components/toast', () => ({ showToast: (message: string) => void shown.push(message) }));
mock.module('@/data/api', () => ({
  challengeOf: (e: { challenge?: unknown }) => e.challenge,
  seriesGoneReason: (e: { gone?: { reason: string } }) => e.gone?.reason,
  setRequestErrorListener: (fn: Listener) => {
    listener = fn;
  },
}));
mock.module('@/data/query-client', () => ({ queryClient: { getQueriesData: () => [] } }));
mock.module('@/data/web-check', () => ({ isWaiting: () => false }));
mock.module('@/lib/connectivity', () => ({ isOffline: () => offline }));
mock.module('@/lib/observable', () => ({ persisted$: (_key: string, initial: object) => observable(initial) }));

const { installErrorToasts, setErrorToasts } = await import('./error-toasts');

const fail = (message: string, action: boolean, extra: object = {}) =>
  listener(Object.assign(new Error(message), extra), '/library', { action });

beforeEach(() => {
  shown.length = 0;
  offline = false;
  setErrorToasts('actions');
  installErrorToasts();
});

describe('as the app ships', () => {
  test("a failed action is shown, a screen's failed load is not", () => {
    fail('could not load', false);
    expect(shown).toEqual([]);
    fail('could not save', true);
    expect(shown).toEqual(['could not save']);
  });

  test('nothing is shown while the device is offline', () => {
    offline = true;
    fail('The Internet connection appears to be offline.', true);
    fail('The Internet connection appears to be offline.', false);
    expect(shown).toEqual([]);
  });

  test('a failure arriving twice is shown once', () => {
    fail('could not save', true);
    fail('could not save', true);
    fail('could not delete', true);
    expect(shown).toEqual(['could not save', 'could not delete']);
  });

  test('a series its source removed is left to the series page', () => {
    fail('gone', true, { gone: { reason: 'Removed' } });
    expect(shown).toEqual([]);
  });
});

describe('the setting', () => {
  test('"every request" shows loads too, but still not offline', () => {
    setErrorToasts('all');
    fail('could not load', false);
    expect(shown).toEqual(['could not load']);
    offline = true;
    fail('no network', false);
    expect(shown).toEqual(['could not load']);
  });

  test('"off" shows nothing', () => {
    setErrorToasts('off');
    fail('could not save', true);
    fail('could not load', false);
    expect(shown).toEqual([]);
  });
});
