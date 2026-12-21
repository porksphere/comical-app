# Architecture

Comical is a cross-platform (iOS + Android + web) comic reader built with **React Native +
Expo**. It uses a native stack for navigation, the system's own bars on iOS and bars of its own
on Android and web ([CHROME.md](CHROME.md)). On iOS/Android it
runs the Comical bridge runtime **on-device** (no server required); on web — and as a
selectable fallback on native — it talks to a remote `@comical/host-server`.

## Repo layout

```
comical/
├── apps/
│   ├── mobile/                 # Expo app (expo-router, New Architecture)
│   │   ├── src/app/            # screens (Browse/Library/History/Activity/Settings + the series page)
│   │   ├── src/data/           # data layer: api.ts (transport seam), source.ts, embedded/ (on-device wiring)
│   │   ├── modules/comical-runtime/  # local Expo native module wrapping comical's ComicalBridgeContext
│   │   ├── targets/widgets/    # iOS home-screen widgets (a WidgetKit extension, Swift)
│   │   ├── modules/home-widgets/  # the widgets' feed writer, and the Android widgets (Glance)
│   │   ├── app.json            # Expo config (bundleId: com.porksphere.comical)
│   │   └── eas.json            # build profiles (optional `eas build --local` path)
│   └── desktop/                # Electron SPIKE (not shipped) — the web export + the host in-process
├── external/comical/           # git SUBMODULE — the Comical runtime (@comical/*), source of on-device bridges
└── .github/workflows/          # Android + iOS + web build pipelines
```

## Why React Native + Expo

The business-logic core is **TypeScript**, so it runs directly in the RN JS runtime with
no native bridge — the single biggest reason RN wins here over native (SwiftUI + Compose)
or Flutter, which would force re-implementing or wrapping the core twice. Native-stack gives
native headers/large titles. The bottom tab bar is the system's on iOS (`expo-router`'s
`NativeTabs`, in `src/components/app-tabs.ios.tsx`) and a custom-rendered one on Android and web
(`src/components/app-tabs.tsx`); [CHROME.md](CHROME.md) says why each is what it is.

## On-device runtime (`@comical/host-rn`)

On iOS/Android the app runs Comical **bridges on-device** — no external server. Every request
goes through a swappable transport in `src/data/api.ts`:

- **Embedded (native default):** drives the reused `@comical/host-server` router **in-process**
  (`router.fetch(...)`, no socket) against proxy bridges executed in a native JS engine —
  JavaScriptCore on iOS, QuickJS on Android. The reusable machinery lives in **`@comical/host-rn`**
  (the proxy `BridgeProvider`, the in-process transport, a registry-download `BundleSource`, and a
  Hermes WebCrypto shim); this app is a thin consumer — `src/data/embedded/` is just the wiring
  (`startup.ts`, `preference.ts`, `settings-store.ts`) plus the native module.
- **Remote:** a plain `fetch` against `EXPO_PUBLIC_COMICAL_SERVER`. Used on web, and selectable on
  native via the Settings toggle **"Run bridges on this device."**

**Desktop (spike, not shipped).** `apps/desktop/` gets there a third way: Electron's main process
is a full Node, so it runs the real `@comical/host-server` in-process with `node:vm` as the bridge
evaluator — no JavaScriptCore or QuickJS harness, and `apps/mobile` unchanged, served as its own
web export.

The `@comical/*` packages come from the **`comical` git submodule** at `external/comical` —
`metro.config.js` (`extraNodeModules` + `unstable_enablePackageExports`) and `tsconfig.json`
(`paths`) map its Node-free subpaths to source, and `modules/comical-runtime` (a local Expo native
module) wraps comical's `ComicalBridgeContext`. Bridge bundles are downloaded, verified (SHA-256,
plus Ed25519 when signed), and cached from **user-managed registries** — add/remove registry
`index.json` URLs in **Settings → Bridge registries**. Nothing is hardcoded: published builds ship
with no registry (for local dev, seed one via a gitignored `.env.local`'s `EXPO_PUBLIC_COMICAL_REGISTRY`).

## Data: the real API, through one source

Browse/Series/Reader call `useDataSource()` (`apps/mobile/src/data/source.ts`) — never
`apps/mobile/src/data/api.ts` or `apps/mobile/src/data/mock.ts` directly. That's the one place real vs.
mock is decided.

- **Web talks to `@comical/host-server` over REST; native (iOS/Android) can run
  bridges on-device.** All requests go through a swappable `Transport` in
  `apps/mobile/src/data/api.ts` (`setTransport`). The default `remoteTransport` is a plain
  `fetch` against `getApiBase()` — a Settings-configured override if the user
  set one, else `EXPO_PUBLIC_COMICAL_SERVER`, else `http://localhost:3100`. On
  native, an **embedded** transport resolves the same server-relative paths
  in-process by driving the reused `@comical/host-server` router against proxy
  bridges running in a native JS engine (JSC on iOS, QuickJS on Android) — no
  external server. This is wired in `apps/mobile/src/data/embedded/` (a thin layer:
  `startup.ts`, `preference.ts`, `settings-store.ts`) on top of
  **`@comical/host-rn`** (the comical submodule), which owns the reusable
  machinery (proxy `BridgeProvider`, in-process transport, registry-download
  `BundleSource`, Hermes WebCrypto shim). The native module
  (`apps/mobile/modules/comical-runtime`, wrapping comical's `ComicalBridgeContext`) is the
  engine; when it's absent (web, or before a native build) the app stays remote.
  The remote↔embedded swap is a one-tap Settings toggle; web is always remote.
  The remote server's URL is also Settings-editable (`useApiBase`/
  `setApiBaseOverride` in `apps/mobile/src/data/api.ts`), but that row is hidden while the
  on-device runtime is actually active, since it wouldn't do anything then.
- **Local dev needs a running host-server.** There's no bundled dev server in
  this repo — the workspace-root `bun run dev` (one level up) starts comical's
  host-server on :3100 alongside this app's own `bun run dev`, which
  auto-presets `EXPO_PUBLIC_COMICAL_SERVER` to that server's LAN address (see
  `dev.ts` at this repo's root) so it works out of the box, including from a
  phone on the same network. It only points elsewhere if you've set
  `EXPO_PUBLIC_COMICAL_SERVER` yourself, or overridden the server in Settings.
- **Mock data is reachable in exactly two cases, both dev/preview only:** the
  "Use mock data" toggle in Settings → Developer, which works only with `PROFILING_ENABLED` (a dev
  build, or the nightly and per-PR builds, so a PR can be tried on a phone), and the GitHub Pages
  static preview build (`EXPO_PUBLIC_COMICAL_DEMO_MODE=1`, set only in
  `deploy-web.yml`, since static hosting has no backend to reach — see
  `apps/mobile/src/components/demo-banner.tsx`). A real production build never falls back to
  mock data on a failed request; screens show a retry state instead.

## Processed page images

A bridge can have a say in how a page's image is shown: which bytes are served for it, and how its
picture is laid out. Comical splits that the way other sandboxed readers do — the bridge holds the
logic, the client the pixels — and the app's half is drawing.

**The split.** A bridge marks such a page `Page.process` and implements `processPageImage`, which it
declares in `BridgeInfo.images.process`. The host's image route fetches the page, reads its size
from its header and asks the bridge once: with the size and the response alone, or, for a bridge
that declares `bytes`, with the image itself, which the bridge may answer with bytes of its own to
serve in its place. What a bridge does to those bytes is its own code; the core and the app hold
none of it and know nothing of any source's format. The bridge can also answer with a layout — an
output size and a list of draw operations, today only `copy` one rectangle to another — which the
route checks and serves beside the bytes in the `Comical-Page-Layout` header (`encodePageLayout` /
`decodePageLayout` in `@comical/contract`). The host never touches a pixel, and a bridge never
draws one: pixels in a bridge would mean decoding images in plain JS on JavaScriptCore and QuickJS,
which run without a JIT inside an app — seconds a page, and no decoder at all for some formats
sources serve.

**On a phone the bytes cross as text.** There the bridge runs in an engine of its own behind a call
channel that carries JSON, so a bridge that asks for bytes gets them as base64 and answers the same
way, encoded and decoded at both ends (`pageImageToWire` / `pageImageFromWire` in
`@comical/contract`, called by `@comical/host-rn`'s proxy and by the native harness). In engines
with no JIT that is on the order of a tenth of a second a megabyte at each end (timed in those
engines on a desktop CPU, not on a phone), before the bridge has done anything. A bridge that asks
for no bytes pays nothing, and a server or the desktop shell, where the bridge runs in the host's
own process, passes the bytes as they are. Carrying them as binary on device is in `todo.md`.

**Drawn once, where it's decoded.** `resolveAssetSource` (`src/data/api.ts`) is where every page
the reader shows already turns into something `<Image>` can load. A response carrying a layout is
drawn there, once — Skia on device, a canvas on web (`src/data/draw-layout.ts`, `.web.ts`) — and
handed on as a `data:` URI, so every surface that shows the page (paged and webtoon readers, zoom,
the page curl's texture, spread fill, slicing, thumbnails) gets one ordinary bitmap. Drawing per
surface instead would mean teaching each of them to composite pieces, and several treat the page
as a single bitmap.

**The page says so in its URL.** Page lists are plain URI strings from the query layer to the
reader to downloads, so a processed page carries a `#comical-process` fragment (`markProcessed` in
`src/data/page-process.ts`), added where the page list is read (`source.ts`). It holds no data and
never reaches a server; it only tells the resolver to read the bytes itself under either transport,
and the synchronous `peekResolvedAssetSource` never to treat such a URL as already resolved. On the
embedded transport the image route's bytes pass through the resolver anyway, so a layout is drawn
there whether or not the URL is marked — which is what makes the device's downloader store pages
already drawn.

**Downloads.** A page downloaded on this device is stored drawn (the downloader resolves it like the
reader does), so offline it is an ordinary file. A server's download engine stores the served bytes
with the layout beside them and serves a downloaded page's file with the same header; its chapter
summary says `processed`, which is how the remote offline index knows to mark those pages. A layout
holding an operation this client doesn't know is shown as it came, never guessed at.

### Rules: a processed page is drawn once, where it is resolved

A page marked `Page.process` comes from the host's image route with a layout (`Comical-Page-Layout`)
the bridge worked out; the app draws it in `resolveAssetSource`, once, with Skia (a canvas on web,
`data/draw-layout.ts`), and every surface gets the drawn bitmap. The page's URL carries a
`#comical-process` mark (`data/page-process.ts`) so the resolver reads its bytes under either
transport and `peekResolvedAssetSource` never answers it synchronously. Rules that keep it working:

- **Never hand a marked URL to `<Image>`, `Image.prefetch` or a cache lookup directly.** It would
  show the image as served. Go through `resolveAssetSourceCached` like every page does.
- **Don't draw a layout anywhere else.** Not per surface, not in a component: the page curl, spread
  fill and slicing read the page as one bitmap, and they get one only because it is drawn before
  any of them sees it.
- **`draw-layout` is imported lazily.** It brings Skia, and `api.ts` is loaded by plain-JS tests.
- **The device's downloads are stored drawn; a server's are not.** A page saved on the device came
  through the resolver; a server keeps the served bytes plus the layout and sends the header with the
  file. Don't mark device downloads; do mark a server's processed chapters (`index-cache.ts`).
- **An operation the client doesn't know shows the page as it came** (`layoutCopies` returns
  undefined). Adding one is a contract variant first, then a case in `layoutCopies` and both drawers.

The section above says why the split is where it is.

## State management

Two layers, split by what the state *is* — not by screen. **Reach for the layer that owns the
kind of state you have; don't hand-roll a third one.**

| Layer | Owns | Lives in |
| --- | --- | --- |
| **TanStack Query** (`@tanstack/react-query`) | **Server / async state** — anything fetched through `useDataSource()`: series detail, chapter lists, pages, home/browse grids, library, favorites, search. The cache, background refetch, retries, and cross-navigation reuse. | `src/data/query-client.ts` (client + AsyncStorage persistence), `src/data/queries.ts` (`queryKeys` factory + query/mutation options) |
| **Legend State** (`@legendapp/state`) | **Local / client state** — device-local preferences and UI state that is *not* a copy of anything on the server: reader settings, the on-device-runtime toggle, NSFW visibility, mock-data toggle, the data-invalidation epoch, the remembered scanlation group. | `src/lib/observable.ts` (shared `persisted$` helper) + one small module per store |

These are complementary, not competing. TanStack Query is the async cache the web client hand-rolled
in `client/app.ts`, ported; **it should never be used for local preferences**, and Legend State should
**never** mirror server data — that's what re-fetching through Query is for. (Legend State ships a
TanStack Query sync plugin; we deliberately don't use it — the server cache already has one owner.)

**Why Legend State for the local half.** Every preference/UI store used to hand-roll the same
`useSyncExternalStore` boilerplate: a module variable, a `Set` of listeners, `notify` / `subscribe`,
`getSnapshot` / `getServerSnapshot`, a one-shot `AsyncStorage` read to hydrate, and a write-through on
every setter. Legend State collapses that to an `observable()` read with `use$()`, and — for the
persisted ones — declarative AsyncStorage persistence via the shared `persisted$()` helper, which also
carries the runway to swap AsyncStorage for **MMKV** (synchronous, flicker-free hydration) by changing
one line. Fine-grained reactivity means a component re-renders only for the field it reads.

Most persisted stores keep their original AsyncStorage keys, so existing on-device preferences carry
over. Two stores whose old format was a *bare* string (not JSON, which Legend State can't parse) moved
to a fresh JSON key and adopt any legacy value once via `migrateLegacyKey` (see `lib/observable.ts`):
the NSFW durable mode (`src/data/nsfw.ts`, `'on'`/`'off'` → `comical:nsfwDurable`) and the server URL
override (`src/data/api.ts` → `comical:remoteServer`). NSFW is a two-observable store — a persisted
durable off/on plus a live, in-memory mode that carries the session-only `until-background` /
`until-restart` overrides on top of it. The server-URL store owns only the value; clearing the query
cache on a server switch stays with the caller (`settings.tsx`), keeping the local preference and the
TanStack Query cache separated.

The mock-data toggle (`source.ts`) is also a Legend State observable: it keeps its
`'1'`/`'0'` key (those parse back as truthy/falsy), applies the `PROFILING_ENABLED` mask at read so
a release build always reports off, and drives the mock module's `syncMockActive()` side effect from a
module-level `onChange` (plus one call at load, so a demo build is mock-active before hydration).

Every preference/UI store is now on Legend State. The only module-level stores intentionally left
hand-rolled are `lib/tab-bar-visibility.ts` (a per-frame scroll value driven on the reanimated UI
thread) and `lib/diagnostics.ts` (its own ring buffer) — neither is a preference, and both have
reasons not to go through the observable path.

### Writing a store

Two layers, picked by what the state *is*. Don't invent a third — no new
`useSyncExternalStore` stores, no context for shared preferences, no `useState`
lifted to a parent for data that outlives the screen.

- **Server / async state → TanStack Query.** Anything fetched through
  `useDataSource()` lives in the query cache. Add query/mutation options in
  `apps/mobile/src/data/queries.ts` and register every key in the `queryKeys` factory there
  (a write must invalidate the same key the reader subscribes to). See
  `apps/mobile/src/data/query-client.ts` for the client + AsyncStorage persistence.
- **Local / client state → Legend State** (`@legendapp/state`, v3). Device-local
  preferences and UI state that is *not* a copy of the server: reader settings,
  toggles, the data epoch, the remembered scanlation group. **Never** mirror
  server data into an observable — re-fetch through Query instead.

Writing a local store:

- **Persisted** (survives restart): `const x$ = persisted$('comical:someKey', DEFAULT)`
  from `@/lib/observable` — that helper wires AsyncStorage persistence and keeps
  the observable eagerly loaded/saving. Reuse the store's existing AsyncStorage
  key so on-device values carry over.
- **In-memory**: `const x$ = observable(initial)` directly.
- **Read** in a component with `use$(x$)` (from `@legendapp/state/react`); read
  outside React with `x$.peek()` (non-tracking); write with `x$.set(v)` /
  `x$.assign(patch)`. A read whose argument comes from render (`x$[key]`, a selector
  closing over a prop) goes through `useSelector`, the same hook: the React Compiler
  knows a hook by its name, `use$` isn't one to it, and it memoized such a read on its
  argument and skipped it on the next render, a hook-count error that kept the app on
  its splash. Legend State no-ops a set to the current value, so no
  "skip if equal" guards. Keep exported hook signatures stable when migrating an
  existing store so call sites don't change.

`apps/mobile/src/hooks/use-reader-settings.ts` (persisted object) and `apps/mobile/src/data/data-epoch.ts`
(in-memory) are the reference implementations. `apps/mobile/src/lib/tab-bar-visibility.ts`
(reanimated UI-thread value) and `apps/mobile/src/lib/diagnostics.ts` (ring buffer) stay
hand-rolled on purpose.

## Conventions

### Platform files are checked against their base

tsc resolves every import to the base file (no `moduleSuffixes`), so a `.ios`/`.android`/`.web`
sibling is never checked against what its callers pass. `src/types/platform-contracts.ts` closes
that: each sibling has a line there, and a dropped export, a changed type, or a prop the base
gained that the sibling never declared fails the typecheck. Give a new platform file its line.
Prefer taking the base's own props type (`series-card-menu.ios.tsx`, `select-row-shared`); a
sibling with its own props lists what it deliberately goes without in its line, so every platform
gap is written down in one place.

### Suppressing a React Compiler rule

`react-hooks/refs` and `react-hooks/set-state-in-effect` are on, and they pull the two ways of
resetting per-item state in a circle: compare a `prevXRef` during render and the first rule fires;
move the reset into an effect keyed on the prop and the second one does. **Neither is the answer —
keep the previous prop in `useState`.** That's React's own form of the pattern, it satisfies both
rules, and it's the one that's actually correct: React may discard a render, and state discarded
along with it means the comparison runs again on the retry, where an advanced ref would skip the
reset and leave a recycled card showing the previous item's cover. `SeriesCard`, `PageThumb`,
`useResolvedAsset` and `useDragSelect` are the reference implementations.

Boxing a live callback in a ref (so a memoized gesture or a long-lived effect doesn't re-subscribe
on every new closure identity) is fine — assign it **in an effect of its own**, not during render.
That only works because these boxes are read from gesture handlers, timeouts and async callbacks,
all of which run after commit; if something reads the box *during* render, the box is the wrong tool.

Three cases legitimately can't be written either way, and get a suppression instead:

- **Async/timer orchestration** — the effect drives a timeout or an async resolve, and the setState
  is a step in it (`ReaderPage`'s delay gate, the asset resolvers).
- **Gesture callbacks built during render** — a worklet or RNGH handler that touches a ref only when
  the gesture fires. The compiler can't prove a callback isn't invoked during render; we can.
- **One-shot latches and intent drains** — the post-hydration flag in `app-tabs.tsx` (React's own
  remedy for an SSR mismatch), a latch keyed off a measured height, a pending navigation intent that
  can only be applied once the bridge's filters have settled.

Write it as `// eslint-disable-next-line <rule> -- <why>`, on the offending line, with a reason
specific to that site — not a category name. `reportUnusedDisableDirectives` is an **error**, so a
directive that stops suppressing anything fails the lint rather than rotting in place. If a
suppression doesn't fit one of the three cases above, it's a code change, not a comment.

### A list row renders again only for a new item or a new `extraData`

LegendList memoizes each mounted row on its item and `extraData`, never on `renderItem`, so a row
keeps whatever its first closure held until it is recycled. Anything a row reads that is not part of
its item goes in `extraData`. That includes anything worked out from the window (a card width, a
gap, a side inset), and those also size the rows: pass them through `useListLayout`
(`hooks/use-list-layout.ts`), which clears the list's remembered sizes when they change and hands
back the `extraData`. `RecyclerList` already does this for the content width; a list of its own
names its own layout key. Skipping it is how a Browse rail kept the open Duo's spacing after a fold.

## Web checks

Some sources answer with an anti-bot check only a person can pass. The host's network layer
recognizes one and fails the call with a 403 carrying `challenge: { url, userAgent }`: the page to
open and the User-Agent the request sent. A site's clearance is tied to the User-Agent (and
network) that earned it, so **the check runs with the request's own User-Agent**; the app never
captures the web view's and imposes it on requests. The cookies the page leaves go to
`POST /bridges/:id/cookies` and into the bridge's cookie jar, which the host keeps and replays on
every later request and routed image. That's how the established readers do it: one cookie store,
detection in the network layer, done when a clearance cookie changes.

`data/web-check.ts` coordinates and knows no UI. `api.ts`'s transport hands it any 403 with a
challenge, it runs the platform's runner (one check per bridge and site at a time), imports the
cookies, and the transport sends the request again, once. A check given up on leaves the error
carrying the challenge, and `RetryBlock` offers to run it again. The runners:

- **Phone** (`components/web-check-host.tsx`, mounted at the root): the page loads in a web view
  nobody sees, so a check that needs no person passes by itself; if it needs one (Cloudflare's own
  `interactiveBegin` message, or a few seconds gone by), the same web view comes up full screen,
  so nothing reloads. Cookies come from the `web-cookies` module, which hands out a header string;
  they're imported scoped to the site's host without `www.`.
- **Desktop** (`apps/desktop/src/web-check.ts`): a hidden window on a fresh session with the
  request's User-Agent, shown when the page puts up a challenge frame or after a few seconds;
  Electron's cookie API gives real domains and expiry. The host's own requests (bridge calls and
  routed images) go through Chromium's network (`apps/desktop/src/chromium-network.ts`), so the
  clearance is used from the stack that earned it, and sites that turn Node's TLS fingerprint
  away let it through. It's `net.request`, not `session.fetch`: the latter refuses a request that
  sets `Referer` or `Origin`. Cookies stay core's; the session keeps none. Redirects are followed
  in our code, since Chromium drops a caller's `Cookie` header on every hop. `COMICAL_CHROMIUM_NETWORK=0`
  goes back to Node's `fetch`.
- **Web**: a page can't read another site's cookies, so there's no runner and no Verify button.

**The platform User-Agent.** A check only passes when the web view's User-Agent agrees with what
its engine reports about itself, and overriding a web view's User-Agent (even with a near-identical
string) costs its client hints, so the check loops. So each platform gives bridges its web view's
own User-Agent (`getDefaultUserAgent`); bridges behind such checks send it, and the web check then
leaves the web view's User-Agent untouched. Desktop: Electron's default, unchanged
(`apps/desktop/src/user-agent.ts`). Android: the system WebView's (`WebSettings.getDefaultUserAgent`,
in host-android). iOS: WKWebView's `navigator.userAgent`, read once at launch by the
`comical-runtime` module (`ComicalPlatform.webViewUserAgent`); bridges started before it lands use
the host's fallback. The module's `platformUserAgent()` is what the phone's web check compares with.

Some sites leave their clearance in the page's localStorage, for their own script to send, rather
than in a cookie. The challenge then names the keys (`storage`). The check is done once they're all
set, and at least one is new since the check began. Their values go to the import with the cookies
(`values`), and the host keeps them where the bridge reads them. The phone reads the keys with a
script injected before the page's own runs, so a value left from an earlier visit counts as
"before". The desktop's session is fresh, so it reads them with `executeJavaScript`.

### Rules: web checks run with the request's User-Agent, and only the transport starts one

A 403 with a `challenge` is a site's anti-bot check; `data/web-check.ts` runs it and the transport
retries once (above). Rules:

- **The web view takes the challenged request's User-Agent.** Never the other way round: a
  clearance is tied to the User-Agent that earned it, and the host replays it with that one.
- **Don't clear the web view's cookies before a check** (the sign-in sheet does; this mustn't), and
  **never import through `transport`**: the import goes straight through the active transport, so
  it can't start a check of its own.
- **One runner per platform.** The phone's is `WebCheckHost`, the desktop shell's `webCheck`;
  a new surface asks `canRunWebCheck()` and calls `verifyChallenge`, never a web view of its own.
- **Nothing here names a source.** The clearance cookies listed are anti-bot vendors', not sites'.
- **Page storage is what the challenge names, nothing more.** A runner reads only the `storage`
  keys a challenge lists, and only from the check's own page.

## A downloaded chapter never needs the network

A chapter on disk reads in airplane mode, from wherever it is opened. Each rule below was a way it
didn't, and asked its source instead (`data/downloads/index-cache.ts`, `source.ts`'s `keptPages`).

- **The manifest is the authority; the index is a fast path.** A miss in the in-memory index is an
  answer only once a read of the whole manifest finished (`complete`). Otherwise the manifest is
  asked for that chapter, and it is always asked before a bridge's failure is what the reader gets
  (`manifestChapterPages`). Anything that leaves the index unsure of itself clears `complete`
  rather than guessing.
- **The copy that opens is the copy on disk.** A chapter's row shows as downloaded when any
  scanlation group's copy is, so `pickVersion`, the reader's next and previous, and Read / Resume
  take the downloaded ids (`kept`) ahead of the preferred group. The reader latches that set as it
  opens (`useSeriesRead`): a download landing mid-read must not swap the chapter under it.
- **A page list from the source doesn't outlive the download.** When a chapter lands, its cached
  `chapterPages` list is dropped if nobody is looking at it. One on screen is left alone, since
  swapping it reloads every mounted page, and is swapped when the source stops being as good: the
  network goes, or a page fails to load (`swapToDownloadedPages`).
- **A downloaded series has a page to open it from.** With the source out of reach the host's
  details and chapters routes answer from the library's saved copy, then from the downloads
  manifest, so a series downloaded without being saved still opens. A Downloads row opens its
  chapter by id (`downloadedReadParams`), never through the series' resume.
- **Offline is one answer** (`lib/connectivity.ts`: the OS reports no connection). Offline with no
  copy, the reader and the series page say that, not the request's error, and ask again when the
  network is back.

Request-error toasts (`data/error-toasts.ts`) are for something the person did that didn't take:
the transport reports whether a failed request was an `action` (a write that isn't `markQuiet`).
A screen says when its own load failed. None are shown while offline. "Every request" is the
setting for working out what a server or a bridge is doing.

## iPhone Duo folds: a resize, not a rebuild

Folding or opening an iPhone Duo resizes the same scene, animated by UIKit: Apple's own apps look
ready mid-fold because their layout runs inside that animation. Ours can only match it with layout
that FLEX decides, which Fabric re-runs synchronously when the root resizes; anything sized from
the window in JS lands a render after the animation, and is what shows as a jump. So:

- Read the window through `useWindowSize` (`hooks/use-window-size.ts`), never React Native's hook:
  folding, React Native first reports the open size turned upright, larger than the screen, and
  laid out for it the app worked a whole layout for nothing. `onBeforeWindowResize` runs before a
  new size renders (the grids hold their first visible card through a column change with it), and
  `useWindowResizing` is true from a new size until a second after it settles.
- A card grid's cells take their column by flex (`columnPlacement`), cards fill them, and
  `SeriesCard` is memoized, so a new width renders the cells and not the cards. A rail can't: its
  list places cards at offsets JS computes, along the axis a fold widens, so its cards keep the
  compact (folded) size on a wide window rather than resize a render late (`cardWidthFor` in
  `rail.tsx`). Flexbox can't choose a count from a width; only native layout code could.
- Type stays compact on an iPhone, open Duo included (`useCompactType`): by the window, every fold
  changed every card's and heading's type.
- Tabs out of sight are frozen only while the window resizes (`tab-stack.ios.tsx`), and catch up a
  second after, as a transition React renders in slices: frozen all the time, a tab came up black
  until the JS side heard of the switch. (React's `Activity` hides its content the same way, and
  takes down its effects while hidden.)
- The reader's pager still remounts on a fold (pairing is fixed for its lifetime), under the poster.
- History and Activity don't render again on a fold: nothing in them reads the window on a device
  (`useIsDesktop` is false there without reading it, `useCenterInset` is 0). Give either a layout
  that depends on the width and it renders on every fold again, under the screen being folded — read
  the size in the one component that needs it, not at the screen.

## Home poster: what you are reading, ahead of the rails

Comical Home opens on what you are reading as a POSTER (`components/home-hero/home-poster.tsx`):
the series in front as its cover whole, as the book its card draws (`BookCoverArt`), over that
cover's own colours out of focus, the others smaller and fainter to either side, a sideways drag
running along them. A feed too wide for a cover to cross (`HERO_WIDE_FROM`) has two layouts
(`heroLayout`): on a device (a phone on its side, an open Duo: wide and short, the nav an icon
column) its words stand beside the book and the row runs on to the right; beside the desktop's
labelled sidebar it is the phone's arrangement at a desktop's size, the book in the middle, the
row fading out both ways and the words centred under it. Not on Favorites or a custom page, which are the reader's own arrangements.
Settings → General → Home poster turns it off. A 3D bookshelf (three.js on WebGPU) and a splash
of the front cover across the page stood beside it as trials and were taken out for it.

**What it holds is what the tabs hold.** Half its series are the History tab's newest rows and half
the Activity tab's unread ones, each making up the number where the other runs short
(`pickHeroSeries`), a series in both counted once, stood with what matters most in the MIDDLE —
the one read last, then the two halves by turns to either side of it (`arrangeHeroSeries`) — and it
opens on the middle (`heroMiddle`), so the least of them is furthest out whichever way the reader
goes (`useHomeHeroEntries`). Once the reader has moved it, the series in front is kept by what it
is, not where it stands (`keptFront`). A History row says what its series is as an object
(`coverForm`, `readingDirection`), written by the reader with the read that made it; a row
without them, and an Activity row, are asked of the library and then of the details where they
have been read this session. What a series opens and says (`useHeroOpening`) is what the History
row pushes for one that has been read (`historyResumeParams`, Resume) and what the Activity row
pushes for one that has only its new chapters (`activityReadParams`, Read), so the poster cannot
say or open something those tabs don't.

Its layout is `lib/home-hero`, pure and tested; `useHeroPager` is its drag, its position a shared
value the pictures follow on the UI thread. A press that lands as a drag ends is not a tap
(`tapped`): a browser sends the click a mouse drag ends in to whatever is under the pointer. The
series page opens out of the front cover and goes back into it, read or details alike
(`useHeroOpen`): the app's zoom off the picture's rect on Android, the system's out of a
`ZoomSource` over it on iOS, as a History row's thumbnail does both. The poster is a zoom surface
of its own by name (`home-hero`): under the feed's it would be asked for by the feed's rows, which
don't hold it, and the page would be told its source had gone. The dots under it are the
system's on iOS (`modules/page-dots`, UIPageControl, which takes a tap or a scrub); elsewhere they
only tell.

**It is the feed's header, not a row of it** (`ContentFeed`'s `hero`): the list never unmounts its
header, and its height is given rather than measured (`homePosterHeight`), so the sticky headings
below keep their offsets.

**The bar is bare over the poster at the top of the page, on every platform.** Its colours run up
under the bar and are even enough out of focus to read the bar's title on. On iOS that is the
system bar's own scroll-edge appearance. On Android and the web it is the one time a `BarSurface`
gives up its surface: Browse's takes its fill and its rule back over the first of the scroll
(`heroUnderBar`, `barSurfaceStyle`, `BARE_BAR_SCROLL` in the Home screen), so nothing that
follows the picture is read through a bar, and it is the plain bar again on every other page. The
desktop's bare bar gives up its fade the same way (`bareFadeStyle`, `BarSurface`'s `fadeStyle`):
over the poster the fade was a dark band across the top of the picture, with nothing under it to
keep from the capsules.

## Source comments: read only, and asked for only when opened

A bridge with capability `"comments"` says where its source keeps threads (`info.comments.scopes`:
the series, each chapter, or both), and the app offers exactly those: the series page's Comments
row, a chapter row's menu, and the reader's toolbar button. `components/comments/` is the one
thread UI behind all three; `data/comments.ts` holds its rules (pure, tested), and
`data/comments-prefs.ts` the two switches (Settings → General for everything, a bridge's settings
for that bridge) plus the sort remembered per bridge for the session.

- **Nothing asks the source for a thread until someone opens it.** The series page shows a row,
  never a preview: a count on it is one the bridge sent with the details (`commentCount`) or it is
  not shown. A bridge's request slots are few and the chapter list wants them first. If a thread is
  ever drawn inline, it goes behind the details and the chapter list the way `seriesListQuery` goes
  behind `detailStarted`.
- **A page from the series, a sheet over the reader.** `/series-comments` (with its twin under
  `app/series/`, see `useSeriesSubPath`) is a pushed page. The reader opens `CommentsSheet` through
  the overlay instead, so the reader under it never unmounts and the place in the chapter is kept.
- **One level of replies.** A reply's own replies come up beside it with the line they answer
  (`flattenReplies`, `replyTo`) rather than indenting again.
- **Paged by the bridge's cursor**, a page at a time as the scroller nears its end
  (`CommentThread`'s `loadMore`), with a button at the foot that does the same; a comment's replies
  page separately, by `parentId`. The list is a plain ScrollView that reveals `REVEAL_STEP` cards
  at a time, for the sources that hand over a whole thread in one answer.
- **A body is nodes, never markup** (`CommentBody`): text runs, links, mentions, images, quotes,
  spoilers. There is no HTML to render and no WebView.
- **Read only.** No composer, no voting; the foot of a thread opens it on the source's site.

## Web vs. native chrome

The screens are shared; only the chrome around them changes with the platform
([CHROME.md](CHROME.md)). The web bundle uses the same `app-tabs.tsx` shell as Android (a bottom
bar on narrow windows, a side navigation on wide ones). `experiments.baseUrl` (`/comical-app`, for GitHub Pages) applies to the static export
but not the local dev server, which serves at the root.
