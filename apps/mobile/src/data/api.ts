/**
 * Thin client for the real Comical backend API (`@comical/host-server` — the
 * same server the legacy web app talks to). Mirrors the reference's `k()`
 * fetch wrapper: `${BASE}${path}`, throw on non-2xx with the server's `error`
 * message, return parsed JSON.
 *
 * Base URL resolution order: a Settings-configured override (persisted, user-editable — see
 * `useApiBase`/`setApiBaseOverride` below) beats `EXPO_PUBLIC_COMICAL_SERVER` (inlined by Expo at
 * build time), which beats `DEFAULT_API_BASE` (`http://localhost:3100`, matching the sibling
 * `comical-web` dev server's default port). The Settings row that edits this is hidden while the
 * on-device embedded runtime is enabled, since this value is meaningless there.
 *
 * No credentialed cookies: unlike `comical-web` (designed to run reverse-proxied
 * same-origin with its backend, so no CORS involved at all — though no such
 * deployment exists yet), this app is a standalone client that's cross-origin
 * from the API on every platform and environment — dev, the GH Pages preview,
 * and native. `host-server` defaults
 * to a wildcard CORS origin (`origin: "*"`), which browsers refuse to honor
 * for a `credentials: 'include'` request, so plain unauthenticated requests
 * are what actually works here. If per-user auth is needed later, use the
 * server's bearer-token support (`COMICAL_TOKEN` / `Authorization` header),
 * not cookies.
 *
 * This module returns shapes close to the server's contract. The `Api*` types
 * below are type-only re-exports of `@comical/contract` (imported via a
 * `tsconfig.json` `paths` mapping onto the `external/comical` submodule — see
 * that file). Being type-only, they're erased entirely at build time: no
 * runtime dependency on the `comical` repo, no Metro config, no extra
 * package — the same tsconfig-paths trick `comical-web` already uses for
 * `@comical/host-server`. The submodule needs to be checked out and installed
 * for type-checking/editor support; its absence doesn't affect runtime or the
 * current CI jobs. `source.ts` adapts these into the UI-facing types in
 * `types.ts` — this file has no knowledge of mock data or the UI shapes.
 *
 * The `@comical/*` type imports deliberately sit DOWN the file, each one directly above the section
 * whose shapes it types, rather than collected at the top — the contract is large and split across
 * several packages, and keeping each import beside the block it explains is what makes those blocks
 * readable. That costs `import/first` (and `import/no-duplicates`, where two sections both draw from
 * `@comical/contract`); the arrangement is the point, so both are off for this file only. Erased at
 * build time either way, so position has no runtime meaning here.
 */
/* eslint-disable import/first, import/no-duplicates -- see the note above: contract type imports are filed beside the sections they type. */
import { use$ } from '@legendapp/state/react';
import type { Pairing } from '@comical/sync';

import { decodePageLayout, PAGE_LAYOUT_HEADER } from '@comical/contract';
import { getResolvedModeSync } from './embedded/preference';
import { noteRequestFailure, trackRequest } from './request-monitor';
import { isProcessed, layoutCopies, unmarked } from './page-process';
import type { Bridge, BridgeList, MissingBridge } from './types';
import { logDiagnostic } from '@/lib/diagnostics';
import { persisted$ } from '@/lib/observable';
import { type Challenge, challengeFrom, type CookieImport, isQuiet, runWebCheck, waitingChecks } from '@/data/web-check';

// JSON-owned key for the Legend State store; the old store wrote a bare URL string
// under `comical:remoteServerUrl`, which we migrate off of once (below).
const SERVER_KEY = 'comical:remoteServer';

/** Default remote server when nothing else is configured. */
const DEFAULT_API_BASE = 'http://localhost:3100';

/**
 * Runtime-injected backend URL (web only). The static Docker image can't re-bake
 * `EXPO_PUBLIC_COMICAL_SERVER` (Metro inlines it at export time), so the container's entrypoint
 * writes `window.__COMICAL_SERVER__` into every page's <head> from its `COMICAL_SERVER` env var —
 * mirroring `comical-web`'s `window.COMICAL_SERVER` trick. Undefined on native and during static
 * prerender (no `window`), where the baked env / default apply instead.
 */
const RUNTIME_API_BASE: string | undefined =
  typeof window !== 'undefined'
    ? (window as unknown as { __COMICAL_SERVER__?: string }).__COMICAL_SERVER__
    : undefined;

/** The runtime-injected / build-time / default base, before any Settings override. */
const BUILT_IN_API_BASE = RUNTIME_API_BASE || process.env.EXPO_PUBLIC_COMICAL_SERVER || DEFAULT_API_BASE;

// The Settings server override, persisted as JSON. Wrapped in an object because a
// persisted *primitive* observable reads back as `{}` before anything is stored,
// whereas an object initial round-trips cleanly; `{ url: null }` means "no override".
// `pairing` is this device's own key with a desktop hub it was paired with: it seals the sync
// channel and is never part of a URL, so it lives beside the server rather than in it.
type ServerOverride = { url: string | null; pairing?: Pairing | null };
const serverOverride$ = persisted$<ServerOverride>(SERVER_KEY, { url: null });

// Defensive read: the empty / pre-hydration state can surface as `{}` (no `url`),
// so treat a missing field as "no override".
function overrideUrl(): string | null {
  return (serverOverride$.peek() as Partial<ServerOverride>).url ?? null;
}

/** The current effective remote base URL — a Settings override if one is set, else the built-in
 *  (env var or `DEFAULT_API_BASE`). Read this instead of caching the value: it can change at
 *  runtime via the Settings screen. */
export function getApiBase(): string {
  return overrideUrl() ?? BUILT_IN_API_BASE;
}

/** This device's pairing with the current server, or null for a server that speaks in the clear. */
export function getSyncPairing(): Pairing | null {
  return (serverOverride$.peek() as Partial<ServerOverride>).pairing ?? null;
}

export function useSyncPaired(): boolean {
  return !!(use$(serverOverride$) as Partial<ServerOverride>).pairing;
}

/** Set (or, with `null`, clear) the user's remote-server override from the Settings screen.
 *  Persisted; trailing slashes are stripped so `${getApiBase()}${path}` never double-slashes.
 *  Callers are responsible for clearing any cached data that assumed the old server (see
 *  `settings.tsx`'s `queryClient.clear()` + `bumpDataEpoch()`). This store owns only the URL
 *  value — the query-cache side of a server switch stays with the caller, keeping the local
 *  preference and the TanStack Query cache cleanly separated. */
export function setApiBaseOverride(url: string | null, pairing?: Pairing): void {
  const trimmed = url?.trim().replace(/\/+$/, '') || null;
  serverOverride$.set({ url: trimmed, pairing: trimmed && pairing ? pairing : null });
}

/** `[effectiveUrl, setOverride]` for the Settings screen's remote-server row. */
export function useApiBase(): [string, (url: string | null) => void] {
  const url = (use$(serverOverride$) as Partial<ServerOverride>).url ?? null;
  return [url ?? BUILT_IN_API_BASE, setApiBaseOverride];
}

export type { Bridge, BridgeList };

/** Manual base64 (no `btoa`/`Buffer` — neither is guaranteed present across Hermes/JSC/QuickJS). */
function bytesToBase64(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    out += chars[b0 >> 2];
    out += chars[((b0 & 0x03) << 4) | (b1 === undefined ? 0 : b1 >> 4)];
    out += b1 === undefined ? '=' : chars[((b1 & 0x0f) << 2) | (b2 === undefined ? 0 : b2 >> 6)];
    out += b2 === undefined ? '=' : chars[b2 & 0x3f];
  }
  return out;
}

async function responseToDataUri(res: Response): Promise<string> {
  const bytes = new Uint8Array(await res.arrayBuffer());
  const contentType = res.headers.get('Content-Type') || 'application/octet-stream';
  return `data:${contentType};base64,${bytesToBase64(bytes)}`;
}

/**
 * Resolves a bridge-supplied asset URL (a sprite sheet, a page image, …) into something an
 * `<Image>` can actually load. The contract documents these as "absolute or server-relative".
 *
 * - Already absolute → passed through unchanged.
 * - Server-relative, remote transport → prefixed with `getApiBase()`, a real network-reachable
 *   server for both the JSON and the follow-up image request.
 * - Server-relative, embedded transport → resolved through the *same in-process transport* that
 *   served the page/series data, not the shared remote server. This isn't just avoiding an extra
 *   hop: some of these routes redirect to (or proxy) a CDN URL that's scoped to whichever
 *   client/session negotiated it. Routing it through the remote server instead means *that*
 *   server's network identity ends up fetching a URL negotiated by *this device* — the CDN can
 *   reject that or hand back an error page, which downloads fine but fails to decode as an image
 *   (indistinguishable from a real network failure without inspecting the actual bytes). A
 *   redirect response resolves to its `Location` header, still a real absolute URL this device can
 *   fetch directly; anything else is read as bytes and handed back as a `data:` URI, since there's
 *   no second URL to hand `<Image>` for a route that proxies bytes rather than redirecting.
 */
export async function resolveAssetSource(url: string): Promise<string> {
  if (isProcessed(url)) {
    const bare = unmarked(url);
    try {
      return await processedSource(bare, wantsFreshResolve.delete(url));
    } catch (e) {
      logDiagnostic('resolve-asset-processed', (e as Error).message || String(e), { url: bare });
      throw e;
    }
  }
  if (!url.startsWith('/')) return url;
  const path = wantsFreshResolve.delete(url) ? withRefresh(url) : url;
  if (getResolvedModeSync() !== 'embedded') return `${getApiBase()}${path}`;
  try {
    // Not `transport`: a cover that won't resolve already shows its placeholder, and reporting every
    // one would bury the failures someone acted on.
    const res = await activeTransport(path);
    const location = res.headers.get('Location');
    if (location && res.status >= 300 && res.status < 400) return location;
    if (!res.ok) throw await failedResolve(res);
    return await responseToSource(res);
  } catch (e) {
    logDiagnostic('resolve-asset-embedded', (e as Error).message || String(e), { url });
    throw e;
  }
}

/** Error routes answer with a JSON `{ error }` body: surface it, with the status and Retry-After, so
 *  a download can tell "slow down" from a real failure (statusText is empty in-process). */
async function failedResolve(res: Response): Promise<Error> {
  const detail = await res.text().catch(() => '');
  return Object.assign(new Error(`${res.status} ${detail || res.statusText}`.trim()), { status: res.status, headers: res.headers });
}

/**
 * A page marked for processing, from wherever its URL points. Unlike any other image it is always
 * read here, under either transport: handed to `<Image>` as a URL, it would be drawn as served.
 */
async function processedSource(url: string, fresh: boolean): Promise<string> {
  // A downloaded page on this device was stored as drawn by the resolve that fetched it.
  if (url.startsWith('file://')) return url;
  let res: Response;
  if (url.startsWith('/')) {
    const path = fresh ? withRefresh(url) : url;
    res = getResolvedModeSync() === 'embedded' ? await activeTransport(path) : await fetch(`${getApiBase()}${path}`);
    const location = res.headers.get('Location');
    if (location && res.status >= 300 && res.status < 400) res = await fetch(location);
  } else {
    res = await fetch(url);
  }
  if (!res.ok) throw await failedResolve(res);
  return responseToSource(res);
}

/** Bytes an `<Image>` can show: drawn by the response's page layout when it carries one this client can draw. */
async function responseToSource(res: Response): Promise<string> {
  const layout = decodePageLayout(res.headers.get(PAGE_LAYOUT_HEADER));
  const copies = layout && layoutCopies(layout);
  if (!layout || !copies) return responseToDataUri(res);
  // Loaded on first use: it brings Skia, which nothing else here needs.
  const { drawLayout } = await import('./draw-layout');
  const png = (res.headers.get('Content-Type') ?? '').includes('png');
  return drawLayout(new Uint8Array(await res.arrayBuffer()), layout, copies, png);
}

/**
 * Paths whose last resolution was invalidated as stale. The host remembers what its image route
 * resolved a URL to, and so does the browser, so re-asking the same path after a dead target would
 * get the same dead target back: the next resolve of one of these asks with `refresh=<now>`, which
 * the host answers afresh and the browser has never seen.
 */
const wantsFreshResolve = new Set<string>();
const withRefresh = (path: string) => `${path}${path.includes('?') ? '&' : '?'}refresh=${Date.now()}`;

/**
 * Per-path memoized `resolveAssetSource`. The reader resolves a page's asset lazily as it scrolls
 * into the render window, and the warm-ahead prefetch resolves the same paths — dedupe so each path
 * costs a single resolve, not several (a resolve can be a rate-limited network round-trip for bridges
 * whose page URLs are lazy resolve-routes). A rejected resolve is evicted so a retry re-runs it;
 * `invalidateAssetSource` lets a caller bust a stale entry (e.g. an expired time-scoped CDN URL)
 * before retrying. Absolute URLs resolve synchronously inside `resolveAssetSource`, so caching them
 * is just a cheap identity map.
 */
const assetResolveCache = new Map<string, Promise<string>>();
/** The SETTLED results of the cache above, readable synchronously — see `peekResolvedAssetSource`.
 *  Same lifetime and eviction as the promise cache. */
const assetResolvedValues = new Map<string, string>();

/**
 * ── THE RESOLVE QUEUE ───────────────────────────────────────────────────────────────────────────
 *
 * A page resolve on the embedded transport is a bridge round-trip, and the bridges that need one
 * answer them STRICTLY SERIALLY — measured on device at almost exactly two per second, whether
 * three are outstanding or forty. So the only thing that decides when a given page appears is where
 * it sits in the order, and until this queue existed the order was "whenever the cell happened to
 * mount", which is the worst possible one: swiping from page 1 to 47 mounts every page on the way,
 * each firing its own resolve, so the page you STOPPED on was the last of forty to be asked for and
 * came back twenty seconds later. Every page you flicked past was fetched ahead of the one you were
 * looking at. That is the "pages never load" — not lost requests, a queue served backwards.
 *
 * Two rules fix the order, and neither is about doing less work:
 *
 *   NEWEST FIRST. The most recently asked-for page is the one nearest the viewport, because that is
 *   what mounting means. A queue drained newest-first tracks where the reader IS; drained
 *   oldest-first it retraces where the reader has been.
 *
 *   FOREGROUND BEFORE WARM. A page that has mounted is on screen or a swipe away; a warm-ahead is a
 *   guess. Guesses wait, and they never get in front of something real.
 *
 * And re-asking BUMPS: `resolveAssetSourceCached` on a URL that is still queued re-stamps it (and
 * promotes a warm to foreground), which is what lets the page you land on overtake the queue it was
 * already sitting in. Without that the dedupe works against us — the visible page doesn't get a
 * request of its own, it inherits the warm's place in line from thirty pages ago.
 *
 * Only requests that actually do I/O are queued (see `resolvesImmediately`): an absolute URL, and
 * every URL at all under the remote transport, is pure string work and must not be made to wait
 * behind a bridge.
 */
const RESOLVE_CONCURRENCY = 3;

type QueuedResolve = {
  url: string;
  background: boolean;
  seq: number;
  /** How many live callers still want this. A mounted page claims one and gives it back when it
   *  unmounts (`releaseAssetResolve`); a warm-ahead claims none, because a guess has no one waiting
   *  on it. At zero, a request that hasn't started yet is dropped — see `releaseAssetResolve`. */
  claims: number;
  /** A download's resolve: never superseded or dropped for want of a claim, and left uncached
   *  unless a page claimed it meanwhile — see `resolveAssetSourceCached`'s `transient`. */
  transient: boolean;
  start: () => void;
  cancel: () => void;
};

let resolveSeq = 0;
let resolvesRunning = 0;
const resolveQueue = new Map<string, QueuedResolve>();

/** True when `resolveAssetSource` will answer without a round-trip, so queueing it would be pure
 *  latency. Mirrors that function's own first two lines — deliberately, since the whole point is to
 *  keep the free cases out of a queue built for the expensive one. */
function resolvesImmediately(url: string): boolean {
  if (isProcessed(url)) return false;
  return !url.startsWith('/') || getResolvedModeSync() !== 'embedded';
}

function pumpResolves(): void {
  while (resolvesRunning < RESOLVE_CONCURRENCY && resolveQueue.size > 0) {
    let next: QueuedResolve | undefined;
    for (const candidate of resolveQueue.values()) {
      if (!next) {
        next = candidate;
      } else if (candidate.background !== next.background) {
        if (!candidate.background) next = candidate;
      } else if (candidate.seq > next.seq) {
        next = candidate;
      }
    }
    if (!next) return;
    resolveQueue.delete(next.url);
    resolvesRunning += 1;
    next.start();
  }
}

/**
 * How many resolves are OUTSTANDING — queued plus running.
 *
 * Queued counts, and counts for more than running does: it is the number of requests standing
 * between a page and its turn. The reader stamps it onto its trace lines and onto the stall it
 * eventually reports, which is what tells a page that was never asked about apart from a page that
 * was asked about fortieth.
 *
 * A plain counter, and no tracing from this module on purpose — the trace lives on Reanimated's
 * shared values, and this file is imported by plain-JS tests that must not have to boot that.
 */
export function assetResolvesInFlight(): number {
  return resolvesRunning + resolveQueue.size;
}

/**
 * `transient` is the download engine's resolve. It queues in the warm tier, behind every page the
 * reader wants, but is not a guess, so a newer warm window never retires it. And it is not kept: a
 * download asks for each page once, and on the embedded transport the answer is the page's bytes
 * as a `data:` URI, which this never-evicted cache would hold for the life of the app — a whole
 * chapter's worth per chapter downloaded.
 */
export function resolveAssetSourceCached(
  url: string,
  opts?: { background?: boolean; transient?: boolean },
): Promise<string> {
  const transient = !!opts?.transient;
  const background = transient || !!opts?.background;
  const hit = assetResolveCache.get(url);
  if (hit) {
    // Still waiting its turn: re-asking moves it to the head, and a real mount outranks the
    // warm-ahead that may have queued it. This is the line that lets the page under your thumb
    // overtake the thirty pages you swiped past to reach it.
    const queued = resolveQueue.get(url);
    if (queued) {
      queued.seq = (resolveSeq += 1);
      if (!background) {
        queued.background = false;
        queued.claims += 1;
      }
    }
    return hit;
  }

  if (resolvesImmediately(url)) {
    if (transient) return resolveAssetSource(url);
    const p = resolveAssetSource(url).then((resolved) => {
      assetResolvedValues.set(url, resolved);
      return resolved;
    });
    assetResolveCache.set(url, p);
    return p;
  }

  const p: Promise<string> = new Promise<string>((settle, fail) => {
    const start = () => {
      resolveAssetSource(url).then(
        (resolved) => {
          resolvesRunning -= 1;
          if (!entry.transient || entry.claims > 0) assetResolvedValues.set(url, resolved);
          else if (assetResolveCache.get(url) === p) assetResolveCache.delete(url);
          settle(resolved);
          pumpResolves();
        },
        (e: unknown) => {
          resolvesRunning -= 1;
          assetResolveCache.delete(url);
          fail(e);
          pumpResolves();
        },
      );
    };
    // `cancel` exists for `invalidateAssetSource`, which drops the cache entry so the next ask
    // re-runs — and a queued entry dropped without settling its promise is a page that waits
    // forever, which is the exact failure this queue is here to end.
    const cancel = () => fail(new Error('resolve cancelled'));
    const entry: QueuedResolve = {
      url,
      background,
      seq: (resolveSeq += 1),
      claims: background ? 0 : 1,
      transient,
      start,
      cancel,
    };
    resolveQueue.set(url, entry);
  });
  assetResolveCache.set(url, p);
  pumpResolves();
  return p;
}

/**
 * Retire queued warm-ahead requests that a newer guess has superseded.
 *
 * A warm holds no claim, so nothing else ever drops one — and without this they accumulate: every
 * place the reader pauses leaves its window queued behind the current one, and with a deep
 * `prefetchAhead` that is a dozen pages a stop. They are background, so they never delay a page
 * being read, but they are still round-trips for pages the reader has since left, and the bridge
 * would work through all of them. There is only ever ONE live guess about where reading is going;
 * this makes that literally true.
 *
 * `keep` is the new window. Anything background and queued outside it is dropped — never anything
 * a page has claimed, which is no longer a guess whatever queued it first.
 */
export function supersedeBackgroundResolves(keep: ReadonlySet<string>): void {
  for (const queued of [...resolveQueue.values()]) {
    if (!queued.background || queued.transient || queued.claims > 0 || keep.has(queued.url)) continue;
    resolveQueue.delete(queued.url);
    assetResolveCache.delete(queued.url);
    queued.cancel();
  }
}

/**
 * Give back the claim a mounted page took, and DROP the request if nobody else wants it.
 *
 * Reordering the queue was only half of what a swipe through forty pages needed. Every page it
 * passes mounts, asks, and unmounts again — and an unmounted page's request used to sit in the
 * queue and get served anyway, which on a bridge that answers by proxying the bytes back means
 * downloading forty full-size images nobody is going to look at, at two per second, for a minute
 * after the swipe ended. Reading the queue from the correct end fixes WHEN the page you stopped on
 * arrives; this is what stops the other thirty-nine being fetched at all.
 *
 * Only a request that hasn't STARTED can be dropped — one already at the bridge is left to finish,
 * and there are at most three of those. A warm-ahead is never dropped this way: it holds no claim,
 * so it has none to give back, and it stays at the back of the queue where it belongs.
 */
export function releaseAssetResolve(url: string): void {
  const queued = resolveQueue.get(url);
  if (!queued || queued.claims <= 0) return;
  queued.claims -= 1;
  if (queued.claims > 0) return;
  if (queued.transient) {
    // A download still wants it: back to the warm tier, not out of the queue.
    queued.background = true;
    return;
  }
  resolveQueue.delete(url);
  // The cache entry goes too, so a page that comes back asks again — and asks as the NEWEST
  // request, which is exactly the priority a page being returned to should have.
  assetResolveCache.delete(url);
  queued.cancel();
}

/**
 * The resolution of `url` if it's knowable RIGHT NOW, without awaiting anything — else `undefined`.
 *
 * `resolveAssetSourceCached` is promise-only, so a component rendering an asset it (or another
 * component) already resolved still had to learn the answer from an effect, i.e. a commit late. For
 * a recycled `<Image>` that lateness is visible: the view is handed a new `recyclingKey` paired with
 * the PREVIOUS item's URI, paints that (it's in the image cache, so instantly), and then gets the
 * right URI under an unchanged recycling key — which expo-image treats as a cross-fade from the old
 * bitmap rather than a reset, so the old cover lingers until the new one decodes. Peeking
 * synchronously during render keeps the key and the URI in the same commit.
 *
 * An absolute URL (the overwhelmingly common case) resolves to itself — no map lookup even needed.
 */
export function peekResolvedAssetSource(url: string): string | undefined {
  if (!url.startsWith('/') && !isProcessed(url)) return url;
  return assetResolvedValues.get(url);
}

/** Drop a cached resolution so the next `resolveAssetSourceCached` re-runs it (retry after a stale/
 *  expired resolved URL fails to load). */
export function invalidateAssetSource(url: string): void {
  if (url.startsWith('/') || isProcessed(url)) wantsFreshResolve.add(url);
  const queued = resolveQueue.get(url);
  if (queued) {
    resolveQueue.delete(url);
    queued.cancel();
  }
  assetResolveCache.delete(url);
  assetResolvedValues.delete(url);
}

/**
 * The transport every helper in this module goes through. `path` is a server-relative path like
 * `/bridges/x/search?q=…`; the transport returns a `Response` exactly as `fetch` would.
 *
 * The default `remoteTransport` is a bare `fetch` against `getApiBase()` — behavior-identical to
 * how this file worked before. On iOS/Android an *embedded* transport (see `./embedded`) can be
 * installed with `setTransport()` to resolve the same paths against an on-device bridge runtime
 * (the reused `@comical/host-server` router driving proxy bridges in a native JS engine) instead
 * of hitting an external URI. Everything above this module — `source.ts`, react-query, screens —
 * is unchanged regardless of which transport is active, so remote↔embedded is a one-call swap.
 */
export type Transport = (path: string, init?: RequestInit) => Promise<Response>;

/** The default transport: plain HTTP against `getApiBase()`. */
export const remoteTransport: Transport = (path, init) => fetch(`${getApiBase()}${path}`, init);

let activeTransport: Transport = remoteTransport;

/** Swap the active transport. Passing `null` restores the remote HTTP transport. */
export function setTransport(next: Transport | null): void {
  activeTransport = next ?? remoteTransport;
}

/** True for an aborted-request error, so callers can ignore unmount cancels. */
export function isAbort(e: unknown): boolean {
  return e instanceof Error && e.name === 'AbortError';
}

/**
 * `action`: the request was something the person did (a save, a delete, a setting), not the app
 * loading what a screen shows. A screen says when its own load failed; nothing else says an action
 * didn't take.
 */
type RequestErrorListener = (error: Error, path: string | undefined, info: { action: boolean }) => void;
let requestErrorListener: RequestErrorListener | null = null;

/** Hear every request that fails — unreachable, or answered with an error — but never a cancel. */
export function setRequestErrorListener(listener: RequestErrorListener | null): void {
  requestErrorListener = listener;
}

function reportRequestError<E>(e: E, path?: string, action = false): E {
  if (e instanceof Error && !isAbort(e)) {
    requestErrorListener?.(e, path, { action });
    noteRequestFailure(path, e);
  }
  return e;
}

function isAction(init: RequestInit | undefined): boolean {
  const method = init?.method?.toUpperCase() ?? 'GET';
  return method !== 'GET' && method !== 'HEAD' && !isQuiet(init?.signal);
}

/** The answers to actions, so the error one becomes (`responseError`) is reported as an action's. */
const actionResponses = new WeakSet<Response>();

/** The active transport, with a request that never got an answer reported on its way out. */
const transport: Transport = (path, init) => {
  const settled = trackRequest(path);
  const action = isAction(init);
  return activeTransport(path, init)
    .then(
      (res) => {
        settled();
        return res.status === 403 ? passWebCheck(path, init, res) : res;
      },
      (e: unknown) => {
        settled();
        throw reportRequestError(e, path, action);
      },
    )
    .then((res) => {
      if (action) actionResponses.add(res);
      return res;
    });
};

/**
 * A request that met a site's anti-bot check: the check runs (hidden first, shown if it needs the
 * person) and, once the cookies are in, the request goes again, once. Anything else, or a check
 * given up on, hands back the 403 as it was.
 */
async function passWebCheck(path: string, init: RequestInit | undefined, res: Response): Promise<Response> {
  const bridgeId = bridgeOfPath(path);
  if (!bridgeId || /^\/bridges\/[^/]+\/cookies/.test(path)) return res;
  const challenge = await challengeIn(res.clone());
  if (!challenge) return res;
  // A request the person didn't make themselves (a home rail, say) only tries out of sight.
  const passed = await runWebCheck(bridgeId, challenge, (body) => importBridgeCookies(bridgeId, body), { quiet: isQuiet(init?.signal) });
  return passed ? activeTransport(path, init) : res;
}

/**
 * Run the checks waiting for the person (ones quiet requests gave up on), one after another, now
 * that they asked to. Resolves with the bridges whose checks passed, for the caller to refresh.
 */
export async function verifyWaitingChecks(onlyBridgeId?: string): Promise<string[]> {
  const passed: string[] = [];
  for (const { bridgeId, challenge } of waitingChecks()) {
    if (onlyBridgeId && bridgeId !== onlyBridgeId) continue;
    if (await runWebCheck(bridgeId, challenge, (body) => importBridgeCookies(bridgeId, body))) passed.push(bridgeId);
  }
  return passed;
}

async function challengeIn(res: Response): Promise<Challenge | undefined> {
  const body = (await res.json().catch(() => ({}))) as { challenge?: unknown };
  return challengeFrom(body.challenge);
}

/** Straight through the active transport: an import never runs a check of its own. */
async function importBridgeCookies(bridgeId: string, body: CookieImport): Promise<void> {
  const res = await activeTransport(`/bridges/${encodeURIComponent(bridgeId)}/cookies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await responseError(res);
}

/** Run the check a failed request was waiting on again; true once the person is through. */
export function verifyChallenge(e: unknown): Promise<boolean> {
  const c = challengeOf(e);
  if (!c?.bridgeId) return Promise.resolve(false);
  const { bridgeId, ...challenge } = c;
  return runWebCheck(bridgeId, challenge, (body) => importBridgeCookies(bridgeId, body));
}

/** A bridge that can't go on until someone signs in: the setting that does it, and on which bridge. */
export type LoginRequired = { key: string; reason: string; bridgeId?: string };

/** A failed response's error, carrying its status — and, on a 410, the source's word that the series
 *  no longer exists there; on a 401, the sign-in that would let it through. */
export type ResponseError = Error & {
  status: number;
  gone?: { reason: string };
  loginRequired?: LoginRequired;
  /** On a 403, the site's anti-bot check the request met (one the person gave up on, or a platform that can't run it). */
  challenge?: Challenge & { bridgeId?: string };
};

/** The removal a failed request reported, if that's why it failed. */
export function seriesGoneReason(e: unknown): string | undefined {
  return (e as Partial<ResponseError> | null)?.gone?.reason;
}

/** The sign-in a failed request is waiting on, if that's why it failed. */
export function loginRequiredOf(e: unknown): LoginRequired | undefined {
  return (e as Partial<ResponseError> | null)?.loginRequired;
}

/** The anti-bot check a failed request met, if that's why it failed. */
export function challengeOf(e: unknown): (Challenge & { bridgeId?: string }) | undefined {
  return (e as Partial<ResponseError> | null)?.challenge;
}

function bridgeOfPath(path?: string): string | undefined {
  const id = path?.match(/^\/bridges\/([^/?]+)/)?.[1];
  return id ? decodeURIComponent(id) : undefined;
}

/** The error an unsuccessful response becomes: the route's own `{ error }` where it gave one. */
async function responseError(res: Response, path?: string): Promise<Error> {
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
    gone?: { reason?: string };
    loginRequired?: { key?: string; reason?: string };
    challenge?: unknown;
  };
  const login =
    res.status === 401 && body.loginRequired?.key
      ? { key: body.loginRequired.key, reason: body.loginRequired.reason || 'Sign in to continue', bridgeId: bridgeOfPath(path) }
      : undefined;
  const parsed = res.status === 403 ? challengeFrom(body.challenge) : undefined;
  const challenge = parsed ? { ...parsed, bridgeId: bridgeOfPath(path) } : undefined;
  const error: ResponseError = Object.assign(new Error(login?.reason ?? challenge?.reason ?? body.error ?? `${res.status} ${res.statusText}`), {
    status: res.status,
    ...(res.status === 410 && { gone: { reason: body.gone?.reason || 'Removed from the source' } }),
    ...(login && { loginRequired: login }),
    ...(challenge && { challenge }),
  });
  return reportRequestError(error, path, actionResponses.has(res));
}

async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await transport(path, { signal });
  if (!res.ok) throw await responseError(res, path);
  return res.json() as Promise<T>;
}

/** Like `fetchJson`, but resolves `null` on a 404 instead of throwing — for endpoints that are
 *  only mounted when an optional server capability (trackers, registries) is enabled. Hono's
 *  default not-found response is plain text, not JSON, for routes that were never registered. */
async function fetchJsonOptional<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  const res = await transport(path, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw await responseError(res, path);
  return res.json() as Promise<T>;
}

/** GET /bridges → the installed bridges (id, display name, nsfw, capabilities, icon). */
export async function getBridges(signal?: AbortSignal): Promise<Bridge[]> {
  const raw = await fetchJson<{ info: Bridge & { iconUrl?: string } }[]>('/bridges', signal);
  return raw.map((b) => ({
    id: b.info.id,
    name: b.info.name,
    nsfw: b.info.nsfw ?? false,
    capabilities: b.info.capabilities ?? [],
    cardSubtitles: b.info.cardSubtitles ?? false,
    ratings: b.info.ratings ?? false,
    ...(b.info.coverForm !== undefined && { coverForm: b.info.coverForm }),
    ...(b.info.readingDirection !== undefined && { readingDirection: b.info.readingDirection }),
    thumbnail: b.info.iconUrl,
  }));
}

/** GET /library/missing-bridges → bridges the library still has series, history or progress for
 *  but that aren't installed. A host without the route (older server, no library) has none. */
export async function getMissingBridges(signal?: AbortSignal): Promise<MissingBridge[]> {
  return (await fetchJsonOptional<MissingBridge[]>('/library/missing-bridges', signal)) ?? [];
}

/** Where a pasted web link leads: the installed bridge that opens it and the series (and chapter). */
export type LinkTarget = { bridgeId: string; seriesId: string; chapterId?: string };

/** Why a link opened nothing — no installed bridge covers the site, or the one that does can't open
 *  this page (a search, a profile). */
export type LinkMiss = 'no-bridge' | 'not-recognized';

/** GET /resolve-link → the series a pasted web link points at. A host without the route (an older
 *  server) answers a plain 404, which reads as no bridge covering the site. */
export async function resolveLink(
  url: string,
  signal?: AbortSignal,
): Promise<{ ok: true; target: LinkTarget } | { ok: false; reason: LinkMiss }> {
  const path = `/resolve-link?url=${encodeURIComponent(url)}`;
  const res = await transport(path, { signal });
  if (res.status === 404) {
    const body = (await res.json().catch(() => null)) as { reason?: string } | null;
    return { ok: false, reason: body?.reason === 'not-recognized' ? 'not-recognized' : 'no-bridge' };
  }
  if (!res.ok) throw await responseError(res, path);
  return { ok: true, target: (await res.json()) as LinkTarget };
}

/** One entry of the raw `GET /bridges` response — unlike `getBridges()` above (which discards
 *  everything but the browse-card fields), this keeps `configured`/`missingRequired`/`source`/
 *  `availableVersion` for the Settings screen's bridge rows (status badges, Uninstall visibility
 *  for `source === "registry"`), without an extra per-bridge fetch. */
export interface BridgeSummary {
  info: Bridge & { iconUrl?: string };
  /** The bridge's setting descriptors (secrets redacted). Present on every current host; optional
   *  only because the field is read alongside `secretsSet`, and both are absent from the same
   *  older servers. */
  settings?: SettingDescriptor[];
  configured: boolean;
  missingRequired: string[];
  /** Secret setting keys that hold a value — how a favorites bridge, whose login is OPTIONAL
   *  settings, reports whether it's logged in. Absent from a host-server older than the field, and
   *  an absent value must read as "unknown", never as "logged out" (see useFavoritesAvailability). */
  secretsSet?: string[];
  source: 'local' | 'registry';
  availableVersion?: string;
  /** Installed but no longer offered by its registry (dropped from the index) — kept working from
   *  its pinned bundle. The Settings screen surfaces a "no longer offered" badge. */
  discontinued?: boolean;
}

/** GET /bridges → the raw per-bridge summaries (see `BridgeSummary`), for the Settings screen. */
export function getBridgeSummaries(signal?: AbortSignal): Promise<BridgeSummary[]> {
  return fetchJson('/bridges', signal);
}

/** GET /bridges/{id}/lists → the bridge's browse lists (home rails + pages). */
export function getBridgeLists(id: string, signal?: AbortSignal): Promise<BridgeList[]> {
  return fetchJson<BridgeList[]>(`/bridges/${encodeURIComponent(id)}/lists`, signal);
}

/** GET /bridges/{id}/series/{seriesId}/chapters/{chapterId}/text → the blocks of a chapter of prose. */
export function getChapterText(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<ApiChapterText> {
  return fetchJson(
    `/bridges/${encodeURIComponent(bridgeId)}/series/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}/text`,
    signal,
  );
}

// ─── @comical/contract shapes (type-only, erased at build — see header) ─────

import type {
  SeriesEntry as ApiSeriesEntry,
  TagGroup as ApiTagGroup,
  RelatedSeriesGroup as ApiRelatedGroup,
  SeriesInfo as ApiSeriesInfo,
  Chapter as ApiChapter,
  ChapterText as ApiChapterText,
  PageThumbnail as ApiPageThumbnail,
  Page as ApiPage,
  FilterIncludeExclude as ApiFilterIncludeExclude,
  FilterValue as ApiFilterValue,
  Filter as ApiFilter,
  SortOption as ApiSortOption,
  SortSelection as ApiSortSelection,
  Tag as ApiTag,
  Cursor,
  PagedResults,
} from '@comical/contract';

export type {
  ApiSeriesEntry,
  ApiTagGroup,
  ApiRelatedGroup,
  ApiSeriesInfo,
  ApiChapter,
  ApiChapterText,
  ApiPageThumbnail,
  ApiPage,
  ApiFilterIncludeExclude,
  ApiFilterValue,
  ApiFilter,
  ApiSortOption,
  ApiSortSelection,
  ApiTag,
  Cursor,
  PagedResults,
};

/**
 * Query options a bridge accepts on a list/search fetch — filters + sort, plus
 * an optional free-text `query` for the list endpoint's scoped-search case
 * (`GET /bridges/:id/lists/:listId?q=...`, used when the active list is
 * `searchable` instead of always hitting `/search`).
 */
export type QueryOptions = { query?: string; filters?: ApiFilterValue[]; sort?: ApiSortSelection };

/**
 * Query string for a paged list/search read. The `cursor` is the bridge's own opaque resume token,
 * handed back verbatim — nothing on this side decodes or increments it, so no code here has to know
 * whether the source behind it pages by number, offset, or continuation token. Omitted entirely for
 * the first read: absence of a cursor is what "start at the beginning" means.
 */
function queryParamsFor(cursor: Cursor | undefined, opts?: QueryOptions): URLSearchParams {
  const qs = new URLSearchParams();
  if (cursor) qs.set('cursor', cursor);
  if (opts?.query) qs.set('q', opts.query);
  if (opts?.filters?.length) qs.set('filters', JSON.stringify(opts.filters));
  if (opts?.sort) {
    qs.set('sort', opts.sort.key);
    qs.set('dir', opts.sort.ascending ? 'asc' : 'desc');
  }
  return qs;
}

/** GET /bridges/{id}/lists/{listId} → one page of a browsable list's series. */
export function getSeriesListItems(
  bridgeId: string,
  listId: string,
  cursor?: Cursor,
  opts?: QueryOptions,
  signal?: AbortSignal,
): Promise<PagedResults<ApiSeriesEntry>> {
  const qs = queryParamsFor(cursor, opts);
  return fetchJson(`/bridges/${encodeURIComponent(bridgeId)}/lists/${encodeURIComponent(listId)}?${qs}`, signal);
}

/** GET /bridges/{id}/search → one page of search results for a free-text query. */
export function searchBridge(
  bridgeId: string,
  query: string,
  cursor?: Cursor,
  opts?: QueryOptions,
  signal?: AbortSignal,
): Promise<PagedResults<ApiSeriesEntry>> {
  const qs = queryParamsFor(cursor, opts);
  qs.set('q', query);
  return fetchJson(`/bridges/${encodeURIComponent(bridgeId)}/search?${qs}`, signal);
}

/** GET /bridges/{id}/filters → the filter controls this bridge advertises (capability "filters"). */
export function getFilters(bridgeId: string, signal?: AbortSignal): Promise<ApiFilter[]> {
  return fetchJson(`/bridges/${encodeURIComponent(bridgeId)}/filters`, signal);
}

/** GET /bridges/{id}/sort → the sort keys this bridge advertises (capability "sort"). */
export function getSortOptions(bridgeId: string, signal?: AbortSignal): Promise<ApiSortOption[]> {
  return fetchJson(`/bridges/${encodeURIComponent(bridgeId)}/sort`, signal);
}

/** GET /bridges/{id}/tags?q= → tags matching a query, for a tag-multiselect filter's live search. */
export function getTags(bridgeId: string, query: string, signal?: AbortSignal): Promise<ApiTag[]> {
  const qs = new URLSearchParams({ q: query });
  return fetchJson(`/bridges/${encodeURIComponent(bridgeId)}/tags?${qs}`, signal);
}

// ─── Favorites (capability "favorites") ──────────────────────────────────────

/** GET /bridges/{id}/favorites → one page of the user's favorited series. */
export function getFavorites(bridgeId: string, cursor?: Cursor, signal?: AbortSignal): Promise<PagedResults<ApiSeriesEntry>> {
  const qs = queryParamsFor(cursor);
  return fetchJson(`/bridges/${encodeURIComponent(bridgeId)}/favorites?${qs}`, signal);
}

/** GET /bridges/{id}/favorites/{seriesId} → whether a series is currently favorited. */
export async function isFavorite(bridgeId: string, seriesId: string, signal?: AbortSignal): Promise<boolean> {
  const res = await fetchJson<{ favorited: boolean }>(
    `/bridges/${encodeURIComponent(bridgeId)}/favorites/${encodeURIComponent(seriesId)}`,
    signal,
  );
  return res.favorited;
}

async function fetchOk(path: string, method: 'PUT' | 'POST' | 'DELETE', signal?: AbortSignal): Promise<void> {
  const res = await transport(path, { method, signal });
  if (!res.ok) throw await responseError(res, path);
}

/** PUT /bridges/{id}/favorites/{seriesId} → add a series to favorites. */
export function addFavorite(bridgeId: string, seriesId: string, signal?: AbortSignal): Promise<void> {
  return fetchOk(`/bridges/${encodeURIComponent(bridgeId)}/favorites/${encodeURIComponent(seriesId)}`, 'PUT', signal);
}

/** DELETE /bridges/{id}/favorites/{seriesId} → remove a series from favorites. */
export function removeFavorite(bridgeId: string, seriesId: string, signal?: AbortSignal): Promise<void> {
  return fetchOk(`/bridges/${encodeURIComponent(bridgeId)}/favorites/${encodeURIComponent(seriesId)}`, 'DELETE', signal);
}

/** GET /bridges/{id}/series/{seriesId} → full series detail. */
export function getSeriesDetail(bridgeId: string, seriesId: string, signal?: AbortSignal): Promise<ApiSeriesInfo> {
  return fetchJson(`/bridges/${encodeURIComponent(bridgeId)}/series/${encodeURIComponent(seriesId)}`, signal);
}

/** GET /bridges/{id}/series/{seriesId}/related → related-series rails for bridges that
 * advertise capability "related-series" and so omit `relatedSeriesGroups` from the main detail
 * response, providing it via this separate endpoint instead. Always safe to call: the server returns
 * `[]` immediately for bridges that don't implement it, with no upstream fetch. */
export function getRelatedSeries(bridgeId: string, seriesId: string, signal?: AbortSignal): Promise<ApiRelatedGroup[]> {
  return fetchJson(`/bridges/${encodeURIComponent(bridgeId)}/series/${encodeURIComponent(seriesId)}/related`, signal);
}

/** GET /bridges/{id}/series/{seriesId}/chapters → the series' chapter list. */
export function getChapters(bridgeId: string, seriesId: string, signal?: AbortSignal): Promise<ApiChapter[]> {
  return fetchJson(`/bridges/${encodeURIComponent(bridgeId)}/series/${encodeURIComponent(seriesId)}/chapters`, signal);
}

/** GET /library/collected/series/{b}/{s}/chapters → a collected series' chapter list as last synced,
 *  without asking the bridge; `null` when none is saved (or the host predates the route). */
export function getSavedChapters(
  bridgeId: string,
  seriesId: string,
  signal?: AbortSignal,
): Promise<{ chapters: ApiChapter[]; cachedAt: number } | null> {
  return fetchJsonOptional(
    `/library/collected/series/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}/chapters`,
    signal,
  );
}

/** GET /bridges/{id}/series/{seriesId}/chapters/{chapterId}/pages → readable pages for one chapter. */
export function getChapterPages(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<ApiPage[]> {
  return fetchJson(
    `/bridges/${encodeURIComponent(bridgeId)}/series/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}/pages`,
    signal,
  );
}

/** GET /bridges/{id}/series/{seriesId}/pages → readable pages for a direct (chapterless) series. */
export function getSeriesPages(bridgeId: string, seriesId: string, signal?: AbortSignal): Promise<ApiPage[]> {
  return fetchJson(`/bridges/${encodeURIComponent(bridgeId)}/series/${encodeURIComponent(seriesId)}/pages`, signal);
}

/** GET /bridges/{id}/series/{seriesId}/page-thumb/{pageIndex} → lazy per-page thumbnail, for a
 * page a list/pages response didn't already carry `thumbnail` inline for. 404s ("not supported")
 * throw like any other error — callers should treat that as "no thumbnail available". */
export function getPageThumb(
  bridgeId: string,
  seriesId: string,
  pageIndex: number,
  signal?: AbortSignal,
): Promise<ApiPageThumbnail> {
  return fetchJson(
    `/bridges/${encodeURIComponent(bridgeId)}/series/${encodeURIComponent(seriesId)}/page-thumb/${pageIndex}`,
    signal,
  );
}

// ─── Downloads (offline manifest) ───────────────────────────────────────────────
//
// These drive the optional `/downloads*` endpoints the reused router mounts when a Downloads service
// is present (on-device via host-rn's embedded runtime; on a remote server if it enables the module).
// The bytes are owned by whichever HOST runs the download engine: embedded mode writes them to this
// device's filesystem (`downloads/blob-store.ts`, served to `<Image>` as `file://` URIs), remote mode
// stores them server-side (served back via `/downloads/.../pages/:i/file`). Types are erased at build.

import type { DownloadedChapter, DownloadedPage, DownloadedSeries, DownloadPrefs, StorageUsage } from '@comical/downloads';

/** The body posted to enqueue a chapter: the series snapshot + chapter meta. `pages` is optional —
 *  an engine-backed host (embedded or a current server) resolves the page list via its own bridge;
 *  supplying it explicitly is the manifest-only back-compat path. */
export interface DlEnqueueChapterBody {
  title: string;
  thumbnailUrl?: string;
  author?: string;
  chapterName?: string;
  number?: number;
  languageCode?: string;
  /** What the chapter is made of, when it is not pictures: the host keeps a chapter of text as
   *  one file of its text, fetched from a different route than a chapter's pages. */
  content?: 'text';
  pages?: { index: number; sourceUrl: string; headers?: Record<string, string> }[];
  /** Download only these page indexes — a partial chapter. */
  onlyPages?: number[];
}

const dlBase = (bridgeId: string, seriesId: string) =>
  `/downloads/entries/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}`;

/** GET /downloads → the storage-usage tree (total bytes + series → chapters). */
export function dlStorageUsage(signal?: AbortSignal): Promise<StorageUsage> {
  return fetchJson('/downloads', signal);
}

/** GET /downloads/pending → chapters still needing bytes (the engine's work queue). */
export function dlPendingChapters(signal?: AbortSignal): Promise<DownloadedChapter[]> {
  return fetchJson('/downloads/pending', signal);
}

/** GET /downloads/prefs → download preferences (wifiOnly / background). */
export function dlGetPrefs(signal?: AbortSignal): Promise<DownloadPrefs> {
  return fetchJson('/downloads/prefs', signal);
}

/** PUT /downloads/prefs → update preferences (partial merge server-side). */
export function dlSetPrefs(prefs: Partial<DownloadPrefs>): Promise<DownloadPrefs> {
  return fetchPut('/downloads/prefs', prefs);
}

/** GET one series' manifest (snapshot + chapters), or null when nothing is downloaded for it. */
export function dlGetSeries(
  bridgeId: string,
  seriesId: string,
  signal?: AbortSignal,
): Promise<{ series: DownloadedSeries; chapters: DownloadedChapter[] } | null> {
  return fetchJsonOptional(dlBase(bridgeId, seriesId), signal);
}

/** POST enqueue a chapter for download. */
export function dlEnqueueChapter(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  body: DlEnqueueChapterBody,
): Promise<DownloadedChapter> {
  return fetchPost(`${dlBase(bridgeId, seriesId)}/chapters/${encodeURIComponent(chapterId)}`, body);
}

/** POST bulk-enqueue many chapters of one series in a single request. The host records the whole
 *  queue as instant manifest writes (page lists resolve lazily at download time), so a 300-chapter
 *  "download all" lands atomically — closing the app mid-request can no longer strand the tail. */
export function dlEnqueueChapters(
  bridgeId: string,
  seriesId: string,
  body: {
    title: string;
    thumbnailUrl?: string;
    author?: string;
    chapters: { chapterId: string; chapterName?: string; number?: number; languageCode?: string; content?: 'text' }[];
  },
): Promise<{ chapters: DownloadedChapter[] }> {
  return fetchPost(`${dlBase(bridgeId, seriesId)}/chapters`, body);
}

/** GET the server's copy of a downloaded chapter of text (remote mode): the one file it is kept
 *  as. `null` where the server has none. */
export function dlChapterText(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<unknown> {
  return fetchJsonOptional<unknown>(`${dlBase(bridgeId, seriesId)}/chapters/${encodeURIComponent(chapterId)}/pages/0/file`, signal);
}

/** POST record one downloaded page's on-disk file + byte size. */
export function dlRecordPage(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  index: number,
  file: string,
  bytes: number,
): Promise<DownloadedChapter> {
  return fetchPost(`${dlBase(bridgeId, seriesId)}/chapters/${encodeURIComponent(chapterId)}/pages/${index}`, { file, bytes });
}

/** POST mark one page failed (the client gave up fetching it) — surfaces the chapter as failed. */
export function dlFailPage(bridgeId: string, seriesId: string, chapterId: string, index: number): Promise<DownloadedChapter> {
  return fetchPost(`${dlBase(bridgeId, seriesId)}/chapters/${encodeURIComponent(chapterId)}/pages/${index}/fail`, {});
}

/** GET the ordered manifest page list for a chapter (the offline page-LIST fallback). */
export function dlManifestPages(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<DownloadedPage[]> {
  return fetchJson(`${dlBase(bridgeId, seriesId)}/chapters/${encodeURIComponent(chapterId)}/pages`, signal);
}

/** POST re-queue the missing pages of a partial/failed chapter (resumable retry). */
export function dlRequeue(bridgeId: string, seriesId: string, chapterId: string): Promise<DownloadedPage[]> {
  return fetchPost(`${dlBase(bridgeId, seriesId)}/chapters/${encodeURIComponent(chapterId)}/requeue`, {});
}

/** POST pause (cancel) a chapter — stops draining, keeps downloaded pages. */
export function dlPauseChapter(bridgeId: string, seriesId: string, chapterId: string): Promise<DownloadedChapter> {
  return fetchPost(`${dlBase(bridgeId, seriesId)}/chapters/${encodeURIComponent(chapterId)}/pause`, {});
}

/** POST resume a paused chapter — back to queued. */
export function dlResumeChapter(bridgeId: string, seriesId: string, chapterId: string): Promise<DownloadedChapter> {
  return fetchPost(`${dlBase(bridgeId, seriesId)}/chapters/${encodeURIComponent(chapterId)}/resume`, {});
}

/** POST pause (cancel) every not-yet-complete chapter of a series. */
export function dlPauseSeries(bridgeId: string, seriesId: string): Promise<{ ok: true }> {
  return fetchPost(`${dlBase(bridgeId, seriesId)}/pause`, {});
}

/** POST resume every paused chapter of a series. */
export function dlResumeSeries(bridgeId: string, seriesId: string): Promise<{ ok: true }> {
  return fetchPost(`${dlBase(bridgeId, seriesId)}/resume`, {});
}

/** DELETE one chapter → the blob `files` to remove. */
export function dlDeleteChapter(bridgeId: string, seriesId: string, chapterId: string): Promise<{ files: string[] }> {
  return fetchDelete(`${dlBase(bridgeId, seriesId)}/chapters/${encodeURIComponent(chapterId)}`);
}

/** DELETE one series → the blob `files` to remove. */
export function dlDeleteSeries(bridgeId: string, seriesId: string): Promise<{ files: string[] }> {
  return fetchDelete(dlBase(bridgeId, seriesId));
}

/** DELETE everything → all blob `files` to remove. */
export function dlDeleteAll(): Promise<{ files: string[] }> {
  return fetchDelete('/downloads');
}

// ─── Settings + registries ────────────────────────────────────────────────────
//
// `SettingDescriptor`/`SettingOption`/`SettingValue` come from `@comical/contract` (see header).
// `RegistryBridgeEntry`/`RegistryTrackerEntry`/`SavedRegistry` come from `@comical/registry`, via
// a *second* type-only tsconfig mapping pointed at that package's `schema.ts` specifically (not
// its `index.ts`) — `index.ts` re-exports `manager.ts`/`manifest.ts`, which do real Node file I/O
// (`node:fs/promises`, `node:path`) to download/cache bridge bundles. There's no `@types/node`
// anywhere reachable from this app's TS program (confirmed empirically: pointing the mapping at
// `index.ts` breaks `tsc --noEmit` with "Cannot find name 'node:fs/promises'"), so `schema.ts`
// (pure zod-inferred data shapes, only depends on `zod`) is the only safe target. `AvailableBridge`/
// `AvailableTracker`/`InstallResult` — the three shapes `RegistryManager`'s browse/install/update
// methods return — live in `manager.ts` itself, not `schema.ts`, so they're hand-defined below
// instead of imported; they're tiny (3-4 fields) and just wrap the imported entry types.

import type {
  BridgeInfo as ApiBridgeInfo,
  ContentRating,
  CoverForm,
  ReadingDirection,
  SettingDescriptor,
  SettingOption,
  SettingValue,
} from '@comical/contract';
import type { RegistryBridgeEntry, RegistryTrackerEntry, SavedRegistry } from '@comical/registry';
// The local-library model — the user's own collection + reading progress, spanning every bridge.
// Type-only re-exports of `@comical/library` (mapped in tsconfig.json to the sibling package's
// source, erased at build time like the `@comical/contract`/`@comical/registry` types above). These
// are the exact shapes the `/library*` REST routes serialize, so no per-field adapter is needed.
import type {
  ActivityItemView as ApiActivityItem,
  ChapterProgress as ApiChapterProgress,
  HistoryItem as ApiHistoryItem,
  CollectionSeriesItemView as ApiCollectedSeries,
  Collection as ApiCollection,
  CollectionItem as ApiCollectionItem,
  CollectionPageItem as ApiCollectionPageItem,
  CollectionPassageItem as ApiCollectionPassageItem,
  CollectionChapterItem as ApiCollectionChapterItem,
  CollectionSeriesItem as ApiCollectionSeriesItem,
  LibraryBackup,
  LibraryRestoreCounts,
  ReadState,
} from '@comical/library';

export type {
  ReadState,
  ApiBridgeInfo,
  ContentRating,
  SettingDescriptor,
  SettingOption,
  SettingValue,
  RegistryBridgeEntry,
  RegistryTrackerEntry,
  SavedRegistry,
  ApiActivityItem,
  ApiChapterProgress,
  ApiHistoryItem,
  ApiCollectedSeries,
  ApiCollection,
  ApiCollectionItem,
  ApiCollectionPageItem,
  ApiCollectionPassageItem,
  ApiCollectionChapterItem,
  ApiCollectionSeriesItem,
};

/** A saved chapter or page — what a saved-items grid shows. Saved series are library entries and
 *  render as library cards instead. */
export type ApiSavedItem = ApiCollectionChapterItem | ApiCollectionPageItem;

/** GET /bridges/{id} response — settings form data for one bridge. `info` is the bridge's full
 *  self-description (capabilities, version, contract version, languages, rate limit — everything
 *  `GET /bridges` trims down to the browse-card fields in `Bridge`), not the app's local `Bridge`
 *  UI type. */
export interface BridgeSettingsInfo {
  info: ApiBridgeInfo;
  settings: SettingDescriptor[];
  values: Record<string, SettingValue>;
  /** Keys of secret fields that already have a stored value (never the value itself). */
  secretsSet: string[];
  missingRequired: string[];
  configured: boolean;
  /** Reserved, host-managed tag exclusions (capability "exclude-tags") — ids the bridge's lists/
   *  search hide series carrying. Separate from `settings`/`values` since it bypasses the
   *  descriptor-driven form (see `PUT /bridges/{id}/excluded-tags`). */
  excludedTags: string[];
  /** Id → display label for `excludedTags`, folded in by the host from its tag-name cache. */
  excludedTagLabels: Record<string, string>;
  /** Reserved, host-managed content-rating ceiling (capability "content-rating"); `null` = no
   *  limit. Entries above it are redacted the same way as tag exclusions — see `MAX_CONTENT_RATING_KEY`. */
  maxContentRating: ContentRating | null;
  /** The bridge builds its screen live (`getBridgeSettingsForm`); `settings` is the fallback. Absent
   *  on servers older than the form. */
  settingsForm?: boolean;
}

export type WebLoginSetting = Extract<SettingDescriptor, { type: 'web-login' }>;

/** A button on a bridge's live settings form ("Test login") — it stores nothing. */
export type SettingAction = { type: 'action'; key: string; label: string; description?: string };
export type SettingsFormItem = SettingDescriptor | SettingAction;
export type SettingsFormSection = { title?: string; footer?: string; items: SettingsFormItem[] };
/** GET /bridges/{id}/settings/form — the server has already held it to the bridge's `settings`. */
export type SettingsForm = { sections: SettingsFormSection[] };
export type SettingActionResult = { ok: boolean; message?: string };

/** GET/PUT /library/bridges/{id}/prefs response. */
export interface BridgePrefs {
  bridgeId: string;
  trackersDisabled: boolean;
  historyDisabled: boolean;
}

/** The bare per-tracker identity, nested under `info` in both list and detail responses. */
export interface TrackerInfo {
  id: string;
  name: string;
  capabilities: string[];
  /** The service's icon, when the tracker declares one. */
  iconUrl?: string;
}

/** GET /trackers → one entry per mounted tracker (mirrors `BridgeSummary`'s shape). */
export interface TrackerSummary {
  info: TrackerInfo;
  configured: boolean;
  missingRequired: string[];
  /** `registry`-installed trackers can be uninstalled (swipe-to-delete on the Trackers list); a
   *  `local` (server-built) one can't. Mirrors `BridgeSummary.source`. */
  source: 'local' | 'registry';
}

/** GET /trackers/{id}/settings response. */
export interface TrackerSettingsInfo {
  info: TrackerInfo;
  settings: SettingDescriptor[];
  values: Record<string, SettingValue>;
  secretsSet: string[];
}

/** A series-to-tracker link (mirrors `@comical/library`'s `TrackerLink` — the server never stores
 *  the catalog title, only the id + progress the tracker itself reports back). */
export interface ApiTrackerLink {
  trackerId: string;
  externalId: string | number;
  status?: string;
  chaptersRead?: number;
  lastSyncAt?: number;
}

/** One `GET /trackers/{id}/search` result — a catalog entry the "+ Link tracker" form can link to. */
export interface ApiTrackerSearchResult {
  externalId: string | number;
  title: string;
  thumbnailUrl?: string;
}

/** Mirrors `RegistryManager.checkUpdates()`/`checkTrackerUpdates()`'s element shape. */
export interface RegistryUpdateInfo {
  id: string;
  installedVersion: string;
  availableVersion: string;
}

/** Mirrors `RegistryManager.browse()`'s element shape (`AvailableBridge`, defined in `manager.ts`,
 *  which this app can't type-import — see header). */
export interface AvailableBridge {
  entry: RegistryBridgeEntry;
  registryUrl: string;
  installedVersion: string | null;
  updateAvailable: boolean;
  /**
   * Whether this build can actually load the entry's `contractVersion` — the registry refuses to
   * install it otherwise, and withholds `updateAvailable`. Optional because a host-server older than
   * that guard doesn't send it, and a missing value must not read as "incompatible" and disable
   * every install; treat only an explicit `false` as a refusal.
   */
  compatible?: boolean;
}

/** Mirrors `RegistryManager.browseTrackers()`'s element shape (`AvailableTracker`). */
export interface AvailableTracker {
  entry: RegistryTrackerEntry;
  registryUrl: string;
  installedVersion: string | null;
  updateAvailable: boolean;
  /** See `AvailableBridge.compatible`. */
  compatible?: boolean;
}

/** Mirrors `RegistryManager.install()`/`update()`/`installTracker()`/`updateTracker()`'s
 *  return shape (`InstallResult`). */
export interface InstallResult {
  id: string;
  version: string;
  bundlePath: string;
}

async function fetchPut<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await transport(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw await responseError(res, path);
  return res.json() as Promise<T>;
}

async function fetchPost<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await transport(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw await responseError(res, path);
  return res.json() as Promise<T>;
}

async function fetchPatch<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await transport(path, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw await responseError(res, path);
  return res.json() as Promise<T>;
}

/** DELETE returning a JSON body (the downloads delete routes hand back the blob `files` to remove). */
async function fetchDelete<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await transport(path, { method: 'DELETE', signal });
  if (!res.ok) throw await responseError(res, path);
  return res.json() as Promise<T>;
}

/** GET /bridges/{id} → settings form data for one bridge. */
export function getBridgeSettings(bridgeId: string, signal?: AbortSignal): Promise<BridgeSettingsInfo> {
  return fetchJson(`/bridges/${encodeURIComponent(bridgeId)}`, signal);
}

/** GET /bridges/{id}/settings/form → the bridge's live settings screen. */
export function getBridgeSettingsForm(bridgeId: string, signal?: AbortSignal): Promise<SettingsForm> {
  return fetchJson(`/bridges/${encodeURIComponent(bridgeId)}/settings/form`, signal);
}

/** POST /bridges/{id}/settings/actions/{key} → press a form's action button. It runs against the
 *  SAVED settings, so save pending edits first. */
export function runBridgeSettingAction(bridgeId: string, key: string, signal?: AbortSignal): Promise<SettingActionResult> {
  return fetchPost(`/bridges/${encodeURIComponent(bridgeId)}/settings/actions/${encodeURIComponent(key)}`, {}, signal);
}

/** PUT /bridges/{id}/settings → persist a settings patch. Omit a secret key to keep its
 *  existing stored value (the server merges the patch onto current settings). */
export function putBridgeSettings(
  bridgeId: string,
  values: Record<string, SettingValue>,
  signal?: AbortSignal,
): Promise<{ settings: Record<string, SettingValue> }> {
  return fetchPut(`/bridges/${encodeURIComponent(bridgeId)}/settings`, values, signal);
}

/** PUT /bridges/{id}/excluded-tags → replace the bridge's persistent tag exclusions (capability
 *  "exclude-tags"). `labels` seeds the host's id→label cache with names the client already knows
 *  so a later reload folds them back in without a `getTags` round-trip. */
export function putExcludedTags(
  bridgeId: string,
  tags: string[],
  labels: Record<string, string>,
  signal?: AbortSignal,
): Promise<{ excludedTags: string[]; excludedTagLabels: Record<string, string> }> {
  return fetchPut(`/bridges/${encodeURIComponent(bridgeId)}/excluded-tags`, { tags, labels }, signal);
}

/** PUT /bridges/{id}/max-content-rating → set (or clear via `null`) the bridge's persistent
 *  content-rating ceiling (capability "content-rating"). */
export function putMaxContentRating(
  bridgeId: string,
  rating: ContentRating | null,
  signal?: AbortSignal,
): Promise<{ maxContentRating: ContentRating | null }> {
  return fetchPut(`/bridges/${encodeURIComponent(bridgeId)}/max-content-rating`, { rating }, signal);
}

/** GET /library/bridges/{id}/prefs → per-bridge library prefs (tracker sync / history opt-out),
 *  or `null` when this server has no library store mounted. */
export function getBridgePrefs(bridgeId: string, signal?: AbortSignal): Promise<BridgePrefs | null> {
  return fetchJsonOptional(`/library/bridges/${encodeURIComponent(bridgeId)}/prefs`, signal);
}

/** PUT /library/bridges/{id}/prefs → update per-bridge library prefs. */
export function putBridgePrefs(
  bridgeId: string,
  update: { trackersDisabled?: boolean; historyDisabled?: boolean },
  signal?: AbortSignal,
): Promise<void> {
  return fetchPut(`/library/bridges/${encodeURIComponent(bridgeId)}/prefs`, update, signal);
}

// ─── Local library / history / activity (optional — a `null`/404 means no library store) ────────
//
// Unlike bridge `favorites` (a per-bridge backend feature), this is the host's own cross-bridge
// library: entries keyed by `(bridgeId, seriesId)`, reading progress, a resume-able history, and an
// "activity" feed of newly-detected chapters. Mounted only when the server (or the on-device
// embedded runtime) has a library store — `getLibrary` returns `null` in that absence so screens can
// show a "needs a library" state instead of an error, mirroring `getBridgePrefs`/`getTrackers`.

/** How to sort the library grid — maps 1:1 to the `/library?sort=` query param. */
export type LibrarySort = 'added' | 'title' | 'lastRead' | 'unread';

/** GET /library → the user's collected series (with derived `unreadCount`/`readState`), or `null`
 *  when no library store is mounted. `q` scopes to a title search; `sort` orders the grid;
 *  `readState` keeps one reading state; `collectionId`/`uncollected` filter by collection
 *  membership (mutually exclusive — `uncollected` wins if both are set). The host resolves
 *  membership by joining series items, so the grid never needs to read memberships client-side.
 *
 *  These rows are `CollectionSeriesItem`s now, not library entries — the library dissolved into
 *  collections. Same fields with three renames: `title` → `seriesTitle`, `addedAt` → `collectedAt`,
 *  `listIds` → `collectionIds` (see `toLibraryItem` in source.ts, the one place that reads them). */
export function getLibrary(
  opts: { q?: string; sort?: LibrarySort; readState?: ReadState; collectionId?: string; uncollected?: boolean } = {},
  signal?: AbortSignal,
): Promise<ApiCollectedSeries[] | null> {
  const qs = new URLSearchParams();
  if (opts.q) qs.set('q', opts.q);
  if (opts.sort) qs.set('sort', opts.sort);
  if (opts.readState) qs.set('readState', opts.readState);
  if (opts.uncollected) qs.set('uncollected', 'true');
  else if (opts.collectionId) qs.set('collection', opts.collectionId);
  const query = qs.toString();
  return fetchJsonOptional(`/library${query ? `?${query}` : ''}`, signal);
}

// ─── Collections ─────────────────────────────────────────────────────────────
// User-defined groupings (e.g. "Reading"). These replaced the library's custom lists: a collection
// groups ITEMS (series/chapter/page), so membership no longer lives on the library entry — a series
// belongs to a collection by way of a SERIES ITEM pointing at it (see below). An item with no
// memberships is saved, unfiled. All require a mounted library store; with none the
// routes 404 (getCollections maps that to `[]`).

/** GET /library/collections → the user's collections (ascending `order`), or `[]` with no library store. */
export async function getCollections(signal?: AbortSignal): Promise<ApiCollection[]> {
  return (await fetchJsonOptional<ApiCollection[]>('/library/collections', signal)) ?? [];
}

/** POST /library/collections → create one, returning it with its assigned id/order. */
export function createCollection(name: string, signal?: AbortSignal): Promise<ApiCollection> {
  return fetchPost('/library/collections', { name }, signal);
}

/** POST /library/collections/reorder → set the collections' order to `orderedIds`.
 *  Send the WHOLE list: a partial reorder leaves omitted entries on their old `order`, which can
 *  tie with a repositioned one (known, and matching the lists behaviour it replaced). */
export function reorderCollections(orderedIds: string[], signal?: AbortSignal): Promise<unknown> {
  return fetchPost('/library/collections/reorder', { orderedIds }, signal);
}

/** PATCH /library/collections/{id} → rename. */
export function renameCollection(id: string, name: string, signal?: AbortSignal): Promise<unknown> {
  return fetchPatch(`/library/collections/${encodeURIComponent(id)}`, { name }, signal);
}

/** DELETE /library/collections/{id} → delete a collection. The host strips the id from survivors
 *  and REMOVES any item — every type, pages included — whose last membership it was. Callers
 *  needn't strip members, but should expect collected pages to disappear with it unless they were
 *  also filed elsewhere. */
export function deleteCollection(id: string, signal?: AbortSignal): Promise<void> {
  return fetchOk(`/library/collections/${encodeURIComponent(id)}`, 'DELETE', signal);
}

/** Display snapshot persisted with a collected series so it renders offline / after bridge removal.
 *  With a runtime attached the host fills anything omitted from the bridge; on a library-only host
 *  an absent `seriesTitle` is a 400, so send it whenever you have it. */
export type LibrarySnapshot = {
  seriesTitle?: string;
  thumbnailUrl?: string;
  /** `thumbnailUrl`'s width / height, when the bridge sent it — only ever the bridge's own word. */
  thumbnailAspect?: number;
  coverForm?: CoverForm;
  readingDirection?: ReadingDirection;
  author?: string;
  externalIds?: Record<string, string | number>;
};

/**
 * PUT /library/collected/series/{b}/{s} → collect a series, i.e. put it in the library.
 *
 * Being in the library IS being a series item; collections are optional filing on top. A non-empty
 * `collectionIds` files it in the same call (an empty one leaves memberships alone). Re-collecting
 * merges: a supplied field wins, an omitted one is preserved.
 *
 * Answers `200 { item, autoLinked?, trackerSuggestions? }` — the runtime envelope, not the bare
 * item (`autoLinked` when matching `externalIds` joined it to an existing series, and there is no
 * "created" distinction to report on an idempotent PUT, which is why it isn't a 201).
 */
export function collectSeries(
  bridgeId: string,
  seriesId: string,
  body: LibrarySnapshot & { collectionIds?: string[] } = {},
  signal?: AbortSignal,
): Promise<unknown> {
  return fetchPut(
    `/library/collected/series/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}`,
    body,
    signal,
  );
}

/** DELETE /library/collected/series/{b}/{s} → uncollect a series: out of the library, out of every
 *  collection.
 *
 *  CASCADES to the offline detail, cached chapter list, cover blob, activity feed and group
 *  membership — all caches the next sync refills. **Read progress and tracker links survive**, so
 *  re-collecting puts the reader back exactly where it was (see `resetReadProgress`, the only thing
 *  that destroys read state). */
export function uncollectSeries(bridgeId: string, seriesId: string, signal?: AbortSignal): Promise<void> {
  return fetchOk(
    `/library/collected/series/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}`,
    'DELETE',
    signal,
  );
}

/** PUT /library/collected/series/{b}/{s}/collections → replace a series' memberships. */
export function setSeriesCollections(
  bridgeId: string,
  seriesId: string,
  collectionIds: string[],
  signal?: AbortSignal,
): Promise<unknown> {
  return fetchPut(
    `/library/collected/series/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}/collections`,
    { collectionIds },
    signal,
  );
}

/** GET /library/collected/series/{b}/{s} → whether a series is collected, i.e. in the library
 *  (404 = not). Under the dissolution these are the same question: a series item exists, or it
 *  doesn't. */
export async function isInLibrary(bridgeId: string, seriesId: string, signal?: AbortSignal): Promise<boolean> {
  return (await getLibrarySeries(bridgeId, seriesId, signal)) !== null;
}

/** GET /library/collected/series/{b}/{s} → the collected series with the same derived
 *  `unreadCount`/`knownCount`/`readState` a `/library` row carries, or `null` when it isn't
 *  collected (404). */
export async function getLibrarySeries(
  bridgeId: string,
  seriesId: string,
  signal?: AbortSignal,
): Promise<ApiCollectedSeries | null> {
  const res = await transport(
    `/library/collected/series/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}`,
    { signal },
  );
  if (res.status === 404) return null;
  if (!res.ok) throw await responseError(res);
  return ((await res.json()) as { series: ApiCollectedSeries }).series;
}

// ─── Collected page items ────────────────────────────────────────────────────
// Page-level items: one record per (bridgeId, seriesId, chapterId, pageIndex). Addressed by
// COORDINATES throughout — a record's id is derived from them, so a reconcile that relocates a page
// re-keys it and a held id would 404. That's why no route here takes one.

/** How a collected-items listing is scoped. Omitting `type` returns every kind at once. */
export type CollectedItemsQuery = {
  type?: 'series' | 'chapter' | 'page' | 'passage';
  sort?: 'added' | 'series' | 'chapter';
  dir?: 'asc' | 'desc';
  collection?: string;
  series?: string;
  q?: string;
};

/** One page of a freshly-fetched chapter, as handed to `reconcileChapterPages`. Position in the
 *  array IS the page index. Both fields are optional and `contentHash` is EXPECTED to be sparse —
 *  send hashes only for pages whose bytes you already hold, never fetch one to hash it. */
export type ChapterPageRef = { url?: string; contentHash?: string };

/** GET /library/collected → the user's collected items, or `null` when no library store is mounted. */
export function getCollectedItems(
  query: CollectedItemsQuery = {},
  signal?: AbortSignal,
): Promise<ApiCollectionItem[] | null> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v) qs.set(k, v);
  const s = qs.toString();
  return fetchJsonOptional(`/library/collected${s ? `?${s}` : ''}`, signal);
}

/** GET /library/collected/page/{b}/{s}/{c}/indices → the collected page indices for ONE chapter.
 *  The reader loads this once per chapter open and drives its heart off the result for every page
 *  turn — deliberately not a per-page status check, which would fire a request per turn. Stale
 *  items are excluded, so an index here is always safe to navigate to. */
export async function getChapterPageIndices(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<number[]> {
  return (await fetchJsonOptional<number[]>(collectedPagePath(bridgeId, seriesId, chapterId) + '/indices', signal)) ?? [];
}

/** POST /library/collected/page/{b}/{s}/{c}/reconcile → re-anchor this chapter's collected pages
 *  against the page list the reader just fetched, returning the indices to trust. Repairs items the
 *  source shifted and flags ones it can't place (`stale`), with no extra network fetch. Preferred
 *  over `getChapterPageIndices` whenever the page list is already in hand. */
export function reconcileChapterPages(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  pages: ChapterPageRef[],
  signal?: AbortSignal,
): Promise<{ indices: number[]; repaired: number; stale: number }> {
  return fetchPost(collectedPagePath(bridgeId, seriesId, chapterId) + '/reconcile', { pages }, signal);
}

/** PUT /library/collected/page/{b}/{s}/{c}/{i} → collect one page. IDEMPOTENT and MERGING: a
 *  supplied snapshot field wins as the fresher value, an omitted one is PRESERVED, and
 *  `collectedAt`/`collectionIds` carry over. That is what makes the two-PUT hash flow safe — collect
 *  on tap, then PUT `{ seriesTitle, contentHash }` once the hash resolves without losing
 *  `pageCount`, which is reconcile's fallback re-anchor signal. */
export function collectPage(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  pageIndex: number,
  snapshot: PageItemSnapshotBody,
  signal?: AbortSignal,
): Promise<ApiCollectionItem> {
  return fetchPut(`${collectedPagePath(bridgeId, seriesId, chapterId)}/${pageIndex}`, snapshot, signal);
}

/** The body `collectPage` takes. `seriesTitle` is required (it is what renders a tile once a bridge
 *  is uninstalled); everything else is best-effort. */
export type PageItemSnapshotBody = {
  seriesTitle: string;
  chapterName?: string;
  pageCount?: number;
  sourceUrl?: string;
  contentHash?: string;
};

/** GET /library/collected/passage/{b}/{s}/{c} → the passages of one chapter's text the reader
 *  marked, in reading order. Stale ones are left out. A server with no library has none. */
export async function getChapterPassages(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<ApiCollectionPassageItem[]> {
  const found = await fetchJsonOptional<{ passages: ApiCollectionPassageItem[] }>(
    collectedPassagePath(bridgeId, seriesId, chapterId),
    signal,
  );
  return found?.passages ?? [];
}

/** The body `collectPassage` takes. A `note` left out is kept as it was; an empty one is taken away. */
export type PassageItemSnapshotBody = {
  seriesTitle: string;
  chapterName?: string;
  text: string;
  note?: string;
};

/** PUT /library/collected/passage/{b}/{s}/{c}/{range} → mark a passage, or change its note.
 *  `range` is `block.offset-block.offset`. Idempotent and merging, as a page's is. */
export function collectPassage(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  range: string,
  snapshot: PassageItemSnapshotBody,
  signal?: AbortSignal,
): Promise<ApiCollectionPassageItem> {
  return fetchPut(`${collectedPassagePath(bridgeId, seriesId, chapterId)}/${range}`, snapshot, signal);
}

/** DELETE /library/collected/passage/{b}/{s}/{c}/{range} → unmark a passage. */
export function uncollectPassage(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  range: string,
  signal?: AbortSignal,
): Promise<void> {
  return fetchOk(`${collectedPassagePath(bridgeId, seriesId, chapterId)}/${range}`, 'DELETE', signal);
}

/** DELETE /library/collected/page/{b}/{s}/{c}/{i} → remove a collected page outright. */
export function uncollectPage(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  pageIndex: number,
  signal?: AbortSignal,
): Promise<void> {
  return fetchOk(`${collectedPagePath(bridgeId, seriesId, chapterId)}/${pageIndex}`, 'DELETE', signal);
}

/** PUT /library/collected/page/{b}/{s}/{c}/{i}/collections → replace a page's memberships.
 *  An EMPTY array leaves it saved, unfiled. */
export function setPageCollections(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  pageIndex: number,
  collectionIds: string[],
  signal?: AbortSignal,
): Promise<unknown> {
  return fetchPut(
    `${collectedPagePath(bridgeId, seriesId, chapterId)}/${pageIndex}/collections`,
    { collectionIds },
    signal,
  );
}

/** PUT /library/collected/chapter/{b}/{s}/{c} → the chapter item. Idempotent and merging, like the
 *  page route. Send `number` and `languageCode` whenever available — together they are the chapter's
 *  re-anchor identity, which is how `syncChapters` finds it again when a source re-uploads the
 *  chapter under a new id. Without them a re-upload just marks the item stale. */
export function collectChapter(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  snapshot: ChapterItemSnapshotBody,
  signal?: AbortSignal,
): Promise<ApiCollectionItem> {
  return fetchPut(collectedChapterPath(bridgeId, seriesId, chapterId), snapshot, signal);
}

export type ChapterItemSnapshotBody = {
  seriesTitle: string;
  chapterName?: string;
  number?: number;
  languageCode?: string;
};

/** DELETE /library/collected/chapter/{b}/{s}/{c} → remove a collected chapter outright. */
export function uncollectChapter(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<void> {
  return fetchOk(collectedChapterPath(bridgeId, seriesId, chapterId), 'DELETE', signal);
}

/** PUT /library/collected/chapter/{b}/{s}/{c}/collections → replace a chapter's memberships.
 *  An EMPTY array leaves it saved, unfiled. */
export function setChapterCollections(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  collectionIds: string[],
  signal?: AbortSignal,
): Promise<unknown> {
  return fetchPut(`${collectedChapterPath(bridgeId, seriesId, chapterId)}/collections`, { collectionIds }, signal);
}

function collectedChapterPath(bridgeId: string, seriesId: string, chapterId: string): string {
  return `/library/collected/chapter/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}/${encodeURIComponent(chapterId)}`;
}

function collectedPassagePath(bridgeId: string, seriesId: string, chapterId: string): string {
  return `/library/collected/passage/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}/${encodeURIComponent(chapterId)}`;
}

function collectedPagePath(bridgeId: string, seriesId: string, chapterId: string): string {
  return `/library/collected/page/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}/${encodeURIComponent(chapterId)}`;
}

/** GET /library/collected?type=series&series={b}:{s} → a series' collection memberships: `[]` when
 *  saved unfiled, `null` when it isn't saved at all. Seeds the collection picker's checkboxes. */
export async function getSeriesCollections(
  bridgeId: string,
  seriesId: string,
  signal?: AbortSignal,
): Promise<string[] | null> {
  const items = await fetchJsonOptional<{ collectionIds?: string[] }[]>(
    `/library/collected?type=series&series=${encodeURIComponent(`${bridgeId}:${seriesId}`)}`,
    signal,
  );
  const item = items?.[0];
  return item ? (item.collectionIds ?? []) : null;
}

/** GET /library/collected/series/{b}/{s}/progress → persisted read state for one series' chapters,
 *  collected or not. */
export function getChapterProgress(
  bridgeId: string,
  seriesId: string,
  signal?: AbortSignal,
): Promise<ApiChapterProgress[]> {
  return fetchJson(
    `/library/collected/series/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}/progress`,
    signal,
  );
}

/**
 * DELETE /library/collected/series/{b}/{s}/progress → wipe every chapter's read state and the
 * resume point.
 *
 * The ONLY thing that destroys read state. Uncollecting a series doesn't, and neither does deleting
 * a collection that takes a series with it — since tidying shelves can now remove a series, letting
 * that reach read state would mean quietly destroying the one thing the user can't get back.
 *
 * Deliberately works on a series that is no longer collected, which is how progress left behind by
 * an uncollect gets reclaimed — nothing sweeps it automatically.
 */
export function resetReadProgress(bridgeId: string, seriesId: string, signal?: AbortSignal): Promise<void> {
  return fetchOk(
    `/library/collected/series/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}/progress`,
    'DELETE',
    signal,
  );
}

/** PUT /library/collected/series/{b}/{s}/progress/{chapterId} → record read progress for any series
 *  (also moves its resume point). No-op-safe: the caller fires-and-forgets.
 *
 *  The route branches on `lastPage`: supplying it records a reading POSITION (which auto-marks the
 *  chapter read on the last page), while omitting it sets the read FLAG outright — that's the
 *  "mark as read" path. Send `number` whenever it's known: the host derives the `chaptersRead`
 *  high-water mark it pushes to linked trackers from the recorded chapter numbers, so a mark-read
 *  without one syncs a weaker value. */
export function putChapterProgress(
  bridgeId: string,
  seriesId: string,
  chapterId: string,
  update: { read?: boolean; lastPage?: number; pageCount?: number; chapterName?: string; number?: number },
  signal?: AbortSignal,
): Promise<unknown> {
  return fetchPut(
    `/library/collected/series/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}/progress/${encodeURIComponent(chapterId)}`,
    update,
    signal,
  );
}

/** POST /library/collected/series/{b}/{s}/read-up-to → mark every chapter up to and including `chapterId`
 *  read, in reading order. The host does the ordering/language scoping from the `chapters` list it's
 *  given (it keeps no chapter store of its own), so pass the series' full chapter list. */
export function postReadUpTo(
  bridgeId: string,
  seriesId: string,
  chapters: { id: string; name: string; number?: number; languageCode?: string; group?: string }[],
  chapterId: string,
  signal?: AbortSignal,
): Promise<unknown> {
  return fetchPost(
    `/library/collected/series/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}/read-up-to`,
    { chapters, chapterId },
    signal,
  );
}

/** GET /library/history → recently-read series, newest first (empty when no store), including rows
 *  swiped out of history — flagged `hidden` — since they still carry a resume point. */
export function getHistory(limit?: number, signal?: AbortSignal): Promise<ApiHistoryItem[]> {
  return fetchJson(`/library/history?includeHidden=1${limit ? `&limit=${limit}` : ''}`, signal);
}

/** DELETE /library/history/{b}/{s} → drop a series from reading history. */
export function deleteHistoryEntry(bridgeId: string, seriesId: string, signal?: AbortSignal): Promise<void> {
  return fetchOk(`/library/history/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}`, 'DELETE', signal);
}

/** POST /reading-history → create or refresh a non-library series' reading-log row (its history entry
 *  and resume point). Ignored for a library series. */
export function recordReadingHistory(
  entry: {
    bridgeId: string;
    seriesId: string;
    title: string;
    thumbnailUrl?: string;
    coverForm?: CoverForm;
    readingDirection?: ReadingDirection;
    chapterId?: string;
    chapterName?: string;
    lastPage?: number;
    pageCount?: number;
  },
  signal?: AbortSignal,
): Promise<unknown> {
  return fetchPost('/reading-history', { ...entry, lastReadAt: Date.now() }, signal);
}

/** Which feed an activity request is about: every new chapter, or only those of series the reader
 *  was caught up on. A server older than the option ignores it and answers for the whole feed. */
export type ActivityFeedOpts = { caughtUpOnly?: boolean };

const feedQuery = (opts: ActivityFeedOpts): string => (opts.caughtUpOnly ? '?caughtUp=1' : '');

/** GET /library/activity → the new-chapters feed (each item carries a derived `read`). */
export function getActivity(opts: ActivityFeedOpts = {}, signal?: AbortSignal): Promise<ApiActivityItem[]> {
  return fetchJson(`/library/activity${feedQuery(opts)}`, signal);
}

/** GET /library/activity/count → unread new-chapter count for the tab/app badge. Counts the whole
 *  feed — an item only leaves the count when its chapter is read (or its entry is cleared). */
export function getActivityCount(opts: ActivityFeedOpts = {}, signal?: AbortSignal): Promise<{ unread: number }> {
  return fetchJson(`/library/activity/count${feedQuery(opts)}`, signal);
}

/** POST /library/activity/{b}/{s}/read → mark one series' feed chapters read (the row's swipe
 *  "Mark read"). Union mark-read server-side: it never un-reads, and it leaves the resume
 *  pointer/history alone — dismissing a feed row is not reading. */
export function markActivityRead(
  bridgeId: string,
  seriesId: string,
  opts: ActivityFeedOpts = {},
  signal?: AbortSignal,
): Promise<void> {
  return fetchOk(
    `/library/activity/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}/read${feedQuery(opts)}`,
    'POST',
    signal,
  );
}

/** DELETE /library/activity → empty the new-chapters feed (user "clear" action). */
export function clearActivity(signal?: AbortSignal): Promise<void> {
  return fetchOk('/library/activity', 'DELETE', signal);
}

/** DELETE /library/activity/{b}/{s} → drop one series' entries from the feed (the row's swipe-away,
 *  which coalesces a series' new chapters into a single row and clears them together). */
export function deleteActivityEntry(bridgeId: string, seriesId: string, signal?: AbortSignal): Promise<void> {
  return fetchOk(`/library/activity/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}`, 'DELETE', signal);
}

/** GET /library/usage → the bytes the library occupies on the active host (store docs + captured
 *  cover blobs). Null when the host has no library module. */
export function libraryUsage(signal?: AbortSignal): Promise<{ diskBytes: number } | null> {
  return fetchJsonOptional('/library/usage', signal);
}

export interface LibraryRestoreResult {
  /** Records the restore wrote — one already identical to the backup's isn't counted. */
  restored: LibraryRestoreCounts;
  /** Records in the file that weren't usable and were left out. */
  skipped: number;
}

export function exportLibraryBackup(signal?: AbortSignal): Promise<LibraryBackup> {
  return fetchJson('/library/backup', signal);
}

export function restoreLibraryBackup(backup: unknown, signal?: AbortSignal): Promise<LibraryRestoreResult> {
  return fetchPost('/library/backup/restore', backup, signal);
}

// ─── Importing a bridge's favorites into the library ─────────────────────────

/** One of a bridge's favorites, classified against the library by the host. */
export interface FavoritesImportCandidate {
  seriesId: string;
  title: string;
  thumbnailUrl?: string;
  thumbnailAspect?: number;
  coverForm?: CoverForm;
  readingDirection?: ReadingDirection;
  /** `in-library`: already added FROM THIS BRIDGE, nothing to do. `duplicate`: the same title is
   *  already in the library from ANOTHER bridge, so importing adds a second source. `new`: neither. */
  status: 'new' | 'in-library' | 'duplicate';
  /** Present for `duplicate` — every library entry the title matched (it can match more than one). */
  matches?: { key: string; bridgeId: string; seriesId: string; title: string }[];
}

export interface FavoritesImportPreview {
  items: FavoritesImportCandidate[];
  /** True when the host's page cap stopped the walk, so this isn't the whole favorites list. */
  truncated: boolean;
}

/** One series to import. `linkTo` is the entry key (`bridgeId:seriesId`) of an existing library
 *  entry this is another source for — set it to record the cross-bridge link. */
export interface FavoritesImportItem {
  seriesId: string;
  title: string;
  thumbnailUrl?: string;
  thumbnailAspect?: number;
  coverForm?: CoverForm;
  readingDirection?: ReadingDirection;
  linkTo?: string;
}

export interface FavoritesImportResult {
  imported: number;
  skipped: number;
  linked: number;
}

/** GET /library/import/bridges/{id}/favorites/preview → every favorite classified against the
 *  library, for a confirmation dialog. Read-only: nothing is written until the POST below. */
export function getFavoritesImportPreview(
  bridgeId: string,
  signal?: AbortSignal,
): Promise<FavoritesImportPreview> {
  return fetchJson(`/library/import/bridges/${encodeURIComponent(bridgeId)}/favorites/preview`, signal);
}

/** POST /library/import/bridges/{id}/favorites → import the confirmed selection. Passing `items`
 *  imports exactly those (favorites are not re-fetched); omitting it imports everything. */
export function importBridgeFavorites(
  bridgeId: string,
  items?: FavoritesImportItem[],
  opts: { collectionIds?: string[] } = {},
  signal?: AbortSignal,
): Promise<FavoritesImportResult> {
  return fetchPost(
    `/library/import/bridges/${encodeURIComponent(bridgeId)}/favorites`,
    { ...(items && { items }), ...opts },
    signal,
  );
}

// ─── Importing a tracker's list into the library ─────────────────────────────

/** A tracker's own reading status, as the contract names them. */
export type TrackerStatus = 'reading' | 'completed' | 'on-hold' | 'dropped' | 'planning' | 'rereading';

/** One entry of a tracker's list, classified against the library by the host. */
export interface TrackerImportCandidate {
  externalId: string | number;
  title: string;
  /** Other names the tracker lists the entry under, used when finding it on a bridge. */
  altTitles?: string[];
  thumbnailUrl?: string;
  status: TrackerStatus;
  chaptersRead?: number;
  totalChapters?: number;
  /** `linked`: a library series is already linked to this entry, nothing to do. `in-library`: the
   *  library holds the series (by the tracker's id or by title) but it isn't linked to this tracker
   *  yet. `none`: the library doesn't have it — a source has to be found first. */
  match: 'linked' | 'in-library' | 'none';
  /** Present for `in-library` — every library series the entry matched (cross-bridge copies make
   *  more than one), with how far each has been read locally. */
  entries?: { key: string; bridgeId: string; seriesId: string; title: string; localRead: number }[];
}

export interface TrackerImportPreview {
  items: TrackerImportCandidate[];
  /** True when the host's page cap stopped the walk, so this isn't the whole list. */
  truncated: boolean;
}

/** A tracker entry to find on a bridge. */
export interface TrackerImportResolveEntry {
  externalId: string | number;
  title: string;
  altTitles?: string[];
}

/** What a bridge search turned up for one entry: the hit the host accepted on the user's behalf
 *  (`exact`), or the ones they have to choose between (`candidates`). Neither for a miss. */
export interface TrackerImportResolveResult {
  externalId: string | number;
  exact?: ApiSeriesEntry;
  candidates: ApiSeriesEntry[];
  /** Set when the bridge search itself failed for this entry. */
  error?: string;
}

/** One entry to import: the tracker's state plus the bridge series it resolved to. */
export interface TrackerImportItem {
  externalId: string | number;
  title: string;
  thumbnailUrl?: string;
  status: TrackerStatus;
  chaptersRead?: number;
  totalChapters?: number;
  bridgeId: string;
  seriesId: string;
}

export interface TrackerImportResult {
  /** Series newly collected. */
  imported: number;
  /** Series newly linked to the tracker (new and already-held alike). */
  linked: number;
  /** Newly collected series whose chapters were marked read up to the tracker's progress. */
  seeded: number;
  /** Already-held series whose local progress was ahead and was sent to the tracker. */
  pushed: number;
  failed: { externalId: string | number; bridgeId: string; seriesId: string; error: string }[];
}

/** Most entries one resolve or import call takes — the host slices a longer list itself. */
export const TRACKER_IMPORT_BATCH = 20;

/** GET /library/import/trackers/{id}/preview → the tracker's whole list classified against the
 *  library, for the import screen. Read-only: nothing is written until the POST below. */
export function getTrackerImportPreview(trackerId: string, signal?: AbortSignal): Promise<TrackerImportPreview> {
  return fetchJson(`/library/import/trackers/${encodeURIComponent(trackerId)}/preview`, signal);
}

/** POST /library/import/trackers/{id}/resolve → find each entry on one bridge. At most
 *  `TRACKER_IMPORT_BATCH` entries per call. */
export function resolveTrackerImport(
  trackerId: string,
  bridgeId: string,
  entries: TrackerImportResolveEntry[],
  signal?: AbortSignal,
): Promise<TrackerImportResolveResult[]> {
  return fetchPost(`/library/import/trackers/${encodeURIComponent(trackerId)}/resolve`, { bridgeId, entries }, signal);
}

/** POST /library/import/trackers/{id} → collect + link the confirmed selection. A series the
 *  library already holds keeps its progress (and is pushed to the tracker when ahead); a new one
 *  is marked read up to the tracker's progress only when `seedProgress` is set. At most
 *  `TRACKER_IMPORT_BATCH` items per call. */
export function importTrackerEntries(
  trackerId: string,
  items: TrackerImportItem[],
  opts: { collectionIds?: string[]; seedProgress: boolean },
  signal?: AbortSignal,
): Promise<TrackerImportResult> {
  return fetchPost(`/library/import/trackers/${encodeURIComponent(trackerId)}`, { items, ...opts }, signal);
}

/** Result of a library scan — the counters the UI/notifications care about. */
export interface ApiSyncResult {
  updated: number;
  newChapters: number;
  /** Of `newChapters`, those on series the reader had unread chapters of — see `feedCounts`. */
  behind?: { joined: number; unseen: number };
  readSynced: number;
  /** True when the time budget expired before every stale entry was synced. */
  partial: boolean;
}

/** Result of the per-row tracker sync. Push-only: the tracker's state is recorded on the link but
 *  never applied to local read flags. */
export interface TrackerLinkSyncResult {
  /** False only when neither side had anything to move (nothing local read, nothing on the list). */
  updated: boolean;
  /** True when local was ahead and its count was written to the tracker. */
  pushed: boolean;
  /** The chapter number both sides settle on — the pushed count, or the local one. */
  chaptersRead: number;
  /** What the tracker holds for this entry (0 when it has none). Shown, never applied locally. */
  trackerRead: number;
}

/** POST /library/sync → scan the library for new chapters. Bodyless/optionless calls let the
 *  host's staleness window skip recently-synced entries; `force` re-checks everything (the
 *  user-facing "Check for updates"); `budgetMs` keeps background runs short. */
export function runBackgroundSync(
  opts: { force?: boolean; budgetMs?: number } = {},
  signal?: AbortSignal,
): Promise<ApiSyncResult> {
  return fetchPost('/library/sync', opts, signal) as Promise<ApiSyncResult>;
}

/** POST /bridges/{id}/update → update a registry-installed bridge to its latest version. */
export function updateBridge(bridgeId: string, signal?: AbortSignal): Promise<InstallResult> {
  return fetchPost(`/bridges/${encodeURIComponent(bridgeId)}/update`, {}, signal);
}

/** DELETE /bridges/{id} → uninstall a registry-installed bridge. */
export function uninstallBridge(bridgeId: string, signal?: AbortSignal): Promise<void> {
  return fetchOk(`/bridges/${encodeURIComponent(bridgeId)}`, 'DELETE', signal);
}

// ─── Trackers (optional server capability — a 404 means no TrackerManager is mounted) ────────

/** GET /trackers → the mounted trackers, or `null` when no `TrackerManager` is mounted on this server. */
export function getTrackers(signal?: AbortSignal): Promise<TrackerSummary[] | null> {
  return fetchJsonOptional('/trackers', signal);
}

/** GET /trackers/{id}/settings → settings form data for one tracker. */
export function getTrackerSettings(trackerId: string, signal?: AbortSignal): Promise<TrackerSettingsInfo> {
  return fetchJson(`/trackers/${encodeURIComponent(trackerId)}/settings`, signal);
}

/** PUT /trackers/{id}/settings → persist a settings patch (same omit-to-keep-secret semantics
 *  as `putBridgeSettings`). */
export function putTrackerSettings(
  trackerId: string,
  values: Record<string, SettingValue>,
  signal?: AbortSignal,
): Promise<{ settings: Record<string, SettingValue> }> {
  return fetchPut(`/trackers/${encodeURIComponent(trackerId)}/settings`, values, signal);
}

/** POST /trackers/{id}/update → update a registry-installed tracker to its latest version. */
export function updateTracker(trackerId: string, signal?: AbortSignal): Promise<InstallResult> {
  return fetchPost(`/trackers/${encodeURIComponent(trackerId)}/update`, {}, signal);
}

/** DELETE /trackers/{id} → uninstall a registry-installed tracker. */
export function uninstallTracker(trackerId: string, signal?: AbortSignal): Promise<void> {
  return fetchOk(`/trackers/${encodeURIComponent(trackerId)}`, 'DELETE', signal);
}

/** GET /trackers/{id}/search?q=&cursor= → catalog search on a tracker (capability "search"), for the
 *  "+ Link tracker" form. */
export function searchTrackerCatalog(
  trackerId: string,
  query: string,
  cursor?: Cursor,
  signal?: AbortSignal,
): Promise<PagedResults<ApiTrackerSearchResult>> {
  const qs = new URLSearchParams({ q: query });
  if (cursor) qs.set('cursor', cursor);
  return fetchJson(`/trackers/${encodeURIComponent(trackerId)}/search?${qs}`, signal);
}

/** Where the hosted relay page should send the provider's answer: back into the app's own
 *  `comical://` scheme (a phone's auth session, the desktop shell) or to the browser popup that
 *  opened it. Goes into the OAuth `state` so the relay can read it back. */
export type OAuthReturnTo = 'native' | 'web';

/** POST /trackers/{id}/oauth-start → begin an OAuth round trip for an `oauth-callback` setting
 *  field: the server stashes PKCE/state server-side and returns the provider's `authUrl` to open
 *  in a browser. The provider lands on the relay, which hands `code` + `state` back to the app,
 *  and `completeOAuthCallback` finishes it. */
export function startTrackerOAuth(
  trackerId: string,
  key: string,
  returnTo: OAuthReturnTo,
  settings?: Record<string, string>,
  signal?: AbortSignal,
): Promise<{ authUrl: string }> {
  return fetchPost(`/trackers/${encodeURIComponent(trackerId)}/oauth-start`, { key, settings, returnTo }, signal);
}

/** GET /oauth/callback → complete an in-flight `oauth-callback` round trip through the *active*
 *  transport — the same one `startTrackerOAuth` went through, which is what holds the pending
 *  PKCE/state. The route renders an HTML page (it predates the relay and still serves a bare
 *  browser tab), not JSON, so this only checks the response status. */
export async function completeOAuthCallback(code: string, state: string, signal?: AbortSignal): Promise<void> {
  const qs = new URLSearchParams({ code, state }).toString();
  const res = await transport(`/oauth/callback?${qs}`, { signal });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    // The page's `<pre>` carries the one line worth showing on a settings row.
    const reason = /<pre>([^<]*)<\/pre>/.exec(text)?.[1].trim() || text.replace(/<[^>]*>/g, '').trim();
    throw reportRequestError(new Error(reason || `${res.status} ${res.statusText}`));
  }
}

// ─── Tracker links (per-series associations to external tracker services — same optional-server-
// capability shape as the trackers themselves) ─────────────────────────────────────────────────

/** GET /library/collected/series/{b}/{s}/tracker-links → this series' tracker links. */
export function getTrackerLinks(bridgeId: string, seriesId: string, signal?: AbortSignal): Promise<ApiTrackerLink[]> {
  return fetchJson(`/library/collected/series/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}/tracker-links`, signal);
}

/** POST /library/collected/series/{b}/{s}/tracker-links → link this series to a tracker's catalog entry. */
export function linkTracker(
  bridgeId: string,
  seriesId: string,
  trackerId: string,
  externalId: string | number,
  signal?: AbortSignal,
): Promise<unknown> {
  return fetchPost(
    `/library/collected/series/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}/tracker-links`,
    { trackerId, externalId },
    signal,
  );
}

/** DELETE /library/collected/series/{b}/{s}/tracker-links/{trackerId} → unlink one tracker from this series. */
export function unlinkTracker(bridgeId: string, seriesId: string, trackerId: string, signal?: AbortSignal): Promise<void> {
  return fetchOk(
    `/library/collected/series/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}/tracker-links/${encodeURIComponent(trackerId)}`,
    'DELETE',
    signal,
  );
}

/** POST /library/collected/series/{b}/{s}/tracker-links/{trackerId}/sync → push-only sync of one
 *  link with its tracker: the link's record of the tracker is refreshed, and the local count is
 *  pushed when it is ahead (`pushed`). Nothing is ever marked read locally from the tracker. */
export function syncTrackerLink(
  bridgeId: string,
  seriesId: string,
  trackerId: string,
  signal?: AbortSignal,
): Promise<TrackerLinkSyncResult> {
  return fetchPost(
    `/library/collected/series/${encodeURIComponent(bridgeId)}/${encodeURIComponent(seriesId)}/tracker-links/${encodeURIComponent(trackerId)}/sync`,
    {},
    signal,
  );
}

// ─── Registries (optional server capability — mounted only when M4 registry support is on) ───

/** GET /registries → registries the user has added, or `null` when registry support isn't mounted. */
export function getRegistries(signal?: AbortSignal): Promise<SavedRegistry[] | null> {
  return fetchJsonOptional('/registries', signal);
}

/** POST /registries → add a registry by URL. */
export function addRegistry(
  url: string,
  requireSignature?: boolean,
  signal?: AbortSignal,
): Promise<SavedRegistry> {
  const body: { url: string; requireSignature?: boolean } = { url };
  if (requireSignature !== undefined) body.requireSignature = requireSignature;
  return fetchPost('/registries', body, signal);
}

/**
 * DELETE /registries/{encodedUrl} → remove a registry. Its installed bridges/trackers keep working;
 * they just stop receiving updates.
 */
export function removeRegistry(url: string, signal?: AbortSignal): Promise<void> {
  return fetchOk(`/registries/${encodeURIComponent(url)}`, 'DELETE', signal);
}

// ── Registry moves ──
// A registry that changed host advertises it: `movedTo` on the old index, `movedFrom` on the new
// one. The server/runtime follows a claim on its own only when the target is signed by the key it
// already pinned; otherwise it parks it on the saved registry as `pendingMove`/`pendingAdoption`,
// because following one hands update authority over every bridge installed from it to a new URL.
// These three endpoints carry the user's answer.

/** POST /registries/{encodedUrl}/confirm-move → follow a held `movedTo`; returns the new URL. */
export async function confirmRegistryMove(url: string, signal?: AbortSignal): Promise<string> {
  const res = await fetchPost<{ url: string }>(`/registries/${encodeURIComponent(url)}/confirm-move`, {}, signal);
  return res.url;
}

/** POST /registries/{encodedUrl}/dismiss-move → drop a held `movedTo` without following it. */
export async function dismissRegistryMove(url: string, signal?: AbortSignal): Promise<void> {
  await fetchPost(`/registries/${encodeURIComponent(url)}/dismiss-move`, {}, signal);
}

/** POST /registries/{encodedUrl}/adopt → accept one of this registry's `movedFrom` claims. */
export async function adoptRegistry(newUrl: string, oldUrl: string, signal?: AbortSignal): Promise<void> {
  await fetchPost(`/registries/${encodeURIComponent(newUrl)}/adopt`, { url: oldUrl }, signal);
}

/** GET /registries/{encodedUrl}/bridges → bridges available in one registry. */
export function browseRegistryBridges(url: string, signal?: AbortSignal): Promise<AvailableBridge[]> {
  return fetchJson(`/registries/${encodeURIComponent(url)}/bridges`, signal);
}

/** GET /registries/{encodedUrl}/trackers → trackers available in one registry. */
export function browseRegistryTrackers(url: string, signal?: AbortSignal): Promise<AvailableTracker[]> {
  return fetchJson(`/registries/${encodeURIComponent(url)}/trackers`, signal);
}

/** POST /registries/{encodedUrl}/bridges/{id}/install → install a bridge from a registry. */
export function installRegistryBridge(
  registryUrl: string,
  bridgeId: string,
  signal?: AbortSignal,
): Promise<InstallResult> {
  return fetchPost(`/registries/${encodeURIComponent(registryUrl)}/bridges/${encodeURIComponent(bridgeId)}/install`, {}, signal);
}

/** POST /registries/{encodedUrl}/trackers/{id}/install → install a tracker from a registry. */
export function installRegistryTracker(
  registryUrl: string,
  trackerId: string,
  signal?: AbortSignal,
): Promise<InstallResult> {
  return fetchPost(`/registries/${encodeURIComponent(registryUrl)}/trackers/${encodeURIComponent(trackerId)}/install`, {}, signal);
}

/** GET /registry/updates → update info for all installed registry bridges (manual policy — never
 *  auto-installed), or `null` when registry support isn't mounted (same 404 contract as
 *  `getRegistries`). */
export function checkRegistryUpdates(signal?: AbortSignal): Promise<RegistryUpdateInfo[] | null> {
  return fetchJsonOptional('/registry/updates', signal);
}

/** GET /registry/tracker-updates → update info for all installed registry trackers, or `null`
 *  when registry support isn't mounted. */
export function checkRegistryTrackerUpdates(signal?: AbortSignal): Promise<RegistryUpdateInfo[] | null> {
  return fetchJsonOptional('/registry/tracker-updates', signal);
}
