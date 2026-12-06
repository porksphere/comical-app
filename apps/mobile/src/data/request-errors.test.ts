/**
 * What the request-error listener is told about a failure: whether it was something the person did
 * (`action`) or the app loading a screen. The toasts decide by it (`error-toasts.ts`).
 */
import { afterEach, describe, expect, mock, test } from 'bun:test';

mock.module('@/lib/observable', () => ({
  persisted$: () => ({ url: null, get: () => ({ url: null }), peek: () => ({ url: null }), set: () => {} }),
}));
mock.module('@/lib/diagnostics', () => ({ logDiagnostic: () => {} }));
mock.module('@legendapp/state/react', () => ({ use$: (o: unknown) => o }));
mock.module('./embedded/preference', () => ({ getResolvedModeSync: () => 'remote' }));
mock.module('./request-monitor', () => ({ trackRequest: () => () => {}, noteRequestFailure: () => {} }));

const { addFavorite, getBridgeLists, setRequestErrorListener, setTransport } = await import('./api');
const { markQuiet } = await import('./web-check');

const heard: { message: string; path?: string; action: boolean }[] = [];
setRequestErrorListener((error, path, { action }) => void heard.push({ message: error.message, path, action }));

const refused = () => new Response(JSON.stringify({ error: 'refused' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
const unreachable = () => Promise.reject(new Error('The Internet connection appears to be offline.'));

afterEach(() => {
  heard.length = 0;
  setTransport(null);
});

describe('a failed request is reported as an action or a load', () => {
  test('a write the server refuses is an action', async () => {
    setTransport(async () => refused());
    await addFavorite('b', 's').catch(() => {});
    expect(heard).toEqual([{ message: 'refused', path: '/bridges/b/favorites/s', action: true }]);
  });

  test('a write that never got an answer is an action', async () => {
    setTransport(unreachable);
    await addFavorite('b', 's').catch(() => {});
    expect(heard).toEqual([{ message: 'The Internet connection appears to be offline.', path: '/bridges/b/favorites/s', action: true }]);
  });

  test('a read is a load, refused or unanswered', async () => {
    setTransport(async () => refused());
    await getBridgeLists('b').catch(() => {});
    setTransport(unreachable);
    await getBridgeLists('b').catch(() => {});
    expect(heard.map((h) => h.action)).toEqual([false, false]);
  });

  test("a write the person didn't make themselves is not an action", async () => {
    setTransport(async () => refused());
    await addFavorite('b', 's', markQuiet(new AbortController().signal)).catch(() => {});
    expect(heard.map((h) => h.action)).toEqual([false]);
  });

  test('a cancelled request is not reported at all', async () => {
    setTransport(() => Promise.reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })));
    await addFavorite('b', 's').catch(() => {});
    expect(heard).toEqual([]);
  });
});
