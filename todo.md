# Roadmap

Last checked against the code on 2026-12-20. The open work is listed here; the entries below hold
the detail and the record of what shipped. A note that starts "Checked 2026-12-20" says what that
pass found.

## Open

- Series metadata: one model for credits and tag groups, and a normalized library series.
- Cover decoding on iOS: early resizing for cards, measured (the downsampling item).
- The `[Reanimated] Reading from 'value' during component render` warning.
- Excluded tags lost across an iOS restart: needs a device.
- Browse's selected bridge in the URL.
- Related series scrolling on iOS: needs a device.
- Mock data as an injected bridge.
- Universal Links / App Links for the add-registry link.
- Fixture-registry e2e harness.
- Unit tests in CI.
- Publishing `@comical/*`: a decision now, not a blocker (its section).
- Zoom collapse: two unexplained threads (its section).
- Sync: a real phone, a moved computer, sync while open, desktop flows (its section).
- Page image bytes: a binary channel to the bridge (its section).

## Entries

- [x] Add "page" favoriting mechanism — shipped as universal COLLECTIONS (the runtime
      generalized it: a collection holds series, chapters or pages, and the library's custom
      lists retired into the same system). Save the page you're reading from the reader chrome,
      browse saved pages from the Library tab by series or date, flip through them full-screen.
      See `docs/collections-client-plan.md`.
- [ ] Genericize the series metadata contract — typed credits/facets are handled
      inconsistently. Some are a fixed, first-class field on `SeriesInfo` (the
      single `author`/`authors`) while others are just another entry in the
      free-form `tagGroups` list, even though both are really the same kind of
      thing: a typed, named, searchable facet of a series. A source has to pick,
      somewhat arbitrarily, which axis each facet lands on, and the app then
      renders and searches them through two different code paths (a fixed author
      chip vs a dynamic tag-group chip). That split is clunky and is why closely
      related facets keep needing special-casing to search correctly. Design one
      generic model for these typed facets (label + kind + values + how each
      value searches) so every client treats them uniformly. Related, and
      probably the harder half: to support library maintenance and search over
      *saved* series, we likely need a way to massage a source's loose, dynamic
      series shape into a more concrete, normalized "library series" shape — a
      stable projection the library can index and query, independent of how any
      given source happens to structure its metadata.
      Checked 2026-12-20: still open. The contract has since gained `authors` / `artists`
      (credits with optional ids), `infoCells`, `rating` and `altTitles`, beside the single
      `author` / `artist` kept for older bridges, and `tagGroups` is still a separate list, so
      both axes are still there. The library keeps display snapshots and cached details
      (`seriesItemSnapshotSchema`, `cachedSeriesDetailSchema` in `@comical/library`), not a
      normalized series it can query.
- [x] Genericize "home" / page-surface behavior — the landing surface is wired up
      through the magic string `'home'` and ad-hoc `page: true` / `id === 'home'`
      special-casing scattered across `(tabs)/index.tsx` and `data/api.ts`, instead
      of one model. Today a bridge's landing tab can be any of three things decided
      by scattered conditionals: the built-in *composed* Home (rails + grid from
      `page: false` lists — `composedHome = page === 'home' && !homeList`), a
      `page: true` list whose `id` is literally `"home"` that *replaces* the composed
      surface (`homeList = lists.find(l => l.id === 'home' && l.page)`, mirroring
      comical-web's `selectHomeTab("home")` special case), or — when a bridge has
      neither — its first `page: true` list (the `hasHomeList` fallback in the lists
      effect). The string `'home'` is also the initial `page` state, the value the
      Series tag/meta focus effect force-sets, the `backLabel`/`selectedList`
      home branch, and is filtered out of the Page selector in `pageOptions`
      (`api.ts`: `if (l.page && l.id !== 'home')`). `'favorites'` is a second magic
      page value layered on the same axis. Design one flexible model for "what
      surfaces exist, which is the landing surface, and how each is rendered/paged"
      (e.g. a typed list of page descriptors with an explicit `home`/landing flag and
      a render-kind), so the `'home'`/`'favorites'` strings and the `page`/`id`
      coupling live in exactly one place rather than being re-derived everywhere.
      DONE — `data/browse-page.ts` is exactly that model: a tagged `BrowsePage` union
      (`home` | `list:<id>` | `favorites` | `custom:<id>`) with `pageKey`/`parsePageKey`
      round-tripping it through the `Selector`'s string API, `bridgePageOptions`/
      `comicalPageOptions` building the selector entries, `pageLabelMap` for display, and
      `defaultBridgePage(lists)` deciding the landing surface (the bridge's `featured` page
      list, else its composed Home, else its first page list). List pages are keyed by **id**,
      so a bridge list genuinely named `home` no longer collides with the built-in surface, and
      renaming a list can't strand the selection. `(tabs)/index.tsx` now branches on
      `page.kind` (`composedHome = isComical || page.kind === 'home'`) instead of the old
      `page === 'home' && !homeList` / `id === 'home' && l.page` conditionals. Covered by
      `data/browse-page.test.ts`.
- [x] Investigate if we can have varied height thumbnails without weird page shifting now that we use legend list
      ANSWERED, and the answer is "varied, but only downward from a fixed slot".
      `lib/aspect-ratio.ts`'s `clampThumbAspect` floors every tile's aspect at the default 2:3,
      so a thumbnail can be *wider/shorter* than the slot (it top-aligns and keeps its own shape)
      but can never grow taller than it. That's what lets both grids declare a constant row
      height — `series-grid.tsx`'s `cellHeight` and `PageThumbList`'s `getFixedItemSize={() =>
      slotHeightPx}` — so LegendList never re-measures a row mid-scroll. Genuinely unbounded
      heights are the thing that can't come back: the release profile traced the #1 JS cost
      (`propagateParentContextChanges`, 20%) to exactly that re-measure loop (see the A–D
      section), so uncapped tiles would buy visual variety at the price of the biggest perf win
      we have. Also note `usePrefetchedImage` was removed for the same reason — knowing a tile's
      real shape a frame earlier cost a second decode + re-render per card.
- [x] Apply the release-scroll card optimizations to the series page's **page-thumbnail cards**
      (`PageThumb`/`PageThumbList`, `components/series/chapters-section.tsx`): fixed-height cells so
      LegendList stops re-measuring on scroll (mirror `series-grid.tsx`'s `cellHeight` +
      `estimatedItemSize`), and build any per-render allocation (e.g. an href) lazily on press
      (mirror `series-card.tsx`'s `buildHref`). NUANCE: `PageThumb` renders in TWO places — the series
      page grid AND the card long-press popup (`series-card-context-menu.tsx`) — so the fixed height
      must NOT be baked into `PageThumb`; the series page and the popup should each wrap it in a
      container that defines the fixed height for THAT context. See the A–D plan for the why.
      DONE — `PageThumbList` (chapters-section.tsx) declares
      `getFixedItemSize={() => slotHeightPx}` alongside `estimatedItemSize`, where `slotHeightPx`
      is `tileW / DEFAULT_THUMB_ASPECT` — the constant 2:3 slot every tile is clamped into, so a
      row's height is known upfront and never re-measured. `renderItem` wraps each tile in a cell
      pinned to `width: tileW`, which also killed the old `spacer` cells that padded a short last
      row (an elastic cell was the only reason they existed). The nuance held: the height lives on
      the list's cell wrapper, not inside `PageThumb`, so the long-press popup
      (`series-card-context-menu.tsx`) renders the same component at its own size. The lazy-href
      half is moot now — the series page hosts the reader in place (#106), so a page tile takes an
      `onPress` callback and never builds an href at all.
- [ ] Investigate **app-side image downsampling** (decode to the displayed size, not the source size).
      Even with correct-aspect small covers, a source is often larger than the card renders — e.g. one
      bridge's smallest 2:3 cover variant is ~360×540 / ~80 KB where a grid card is only ~130–180px
      wide, vs another bridge's ~256px / ~40 KB thumbnail. Decoding to the view bounds cuts decode CPU +
      memory + GC per card. Check whether expo-image already downsamples to the view size on
      iOS/Android or needs an explicit target (e.g. a decode/thumbnail size hint); measure whether it's
      worth it — probably marginal now that the big source-side win landed (see A–D plan option D), but
      worth confirming on a fast fling through many cards. For a source whose only smaller variant is a
      square crop, downsampling its 2:3 variant app-side is the only remaining size lever.
      Checked 2026-12-20: half answered. expo-image's `allowDownscaling` is on by default, so
      Android already decodes a cover at its view's size, and the reader has its own `downsample`
      setting (AGENTS.md → "Downsampling is the reader's choice"). On iOS the default decodes the
      source whole and redraws it smaller afterwards unless `enforceEarlyResizing` is passed, and
      only the reader passes it (`components/reader/reader-page.tsx`). What is left: try it on the
      card's cover (`components/series-card.tsx`) and measure a fast fling on an iPhone. Early
      resizing reads the box once, and a card's box can change when the cover's aspect is learned,
      so look for a soft cover.
- [ ] Hunt down the spammy `[Reanimated] Reading from 'value' during component render` warning.
      Something reads a shared value's `.value` (or `.get()`) on the JS render thread instead of in a
      worklet/`useAnimatedStyle`/`useDerivedValue`. It floods the Metro logs and can cost frames.
      Surfaced during the downloads work (2026-07); a likely suspect is one of the animated download
      widgets (`download-radial.tsx` / `cumulative-radial.tsx` / `disk-space-bar.tsx` / the swipe row's
      derived values) or a shared-value read in a render body. Reproduce with reanimated strict mode on,
      trace the offending component from the (JS) stack, and move the read into a worklet.
      Checked 2026-12-20: not re-run, so whether it still fires is unknown. Of the suspects,
      `disk-space-bar.tsx` is gone (the storage bars are `storage-breakdown-bar.tsx` and
      `series-storage-bar.tsx` now); both radials are still in `components/downloads/`.
- [x] Infinite paging loading skeleton doesn't add skeleton entries to incomplete rows,
      it should ideally finish an incomplete row then add an additional row (the
      loaded grid already padded a short last row with invisible spacer cells so it
      wouldn't stretch, but that padding stayed blank even while a next-page fetch was
      in flight — the fresh skeleton rows below it always started a new row rather
      than finishing the one already on screen. Those spacer cells now render as
      skeleton cards instead of blank views while `loadingMore` is true.)
- [x] Page loading skeleton does'nt reflect mobile / multiple dimensions correctly
      DONE — `PageGridSkeleton` (chapters-section.tsx) derives its column count from
      `useWindowDimensions()` with the *same* breakpoints the real grid uses
      (`width >= 900 ? 5 : width >= 600 ? 3 : 2`, matching `PageThumbList`'s `cols`), so a phone
      shows 2 skeleton tiles rather than a desktop-width row. The series-card skeletons were
      squared away separately (see the `SkeletonCard`/`GRID_COLUMN_GAP` entry below). Verified by
      reading the two breakpoint expressions against each other, not on-device — if the tiles
      still look off at some width, it's the *shape* (`skelTile`), not the column count.
- [x] Series `isFavorite` check fires a slow per-series scrape on every open. The star
      state (`GET /bridges/{id}/favorites/{seriesId}`, `SeriesBody` in `series.tsx`) is
      requested ~immediately on opening any series with a bridgeId, and on some bridges it's
      a 1–4s scrape purely to fill the ★/☆ label. (1) DONE — the Favorite action button is
      now `disabled` while `favorited === null` (series.tsx), matching the reader panel; and
      `isFavorite` was actually added to `NO_PERSIST_KEYS` (query-client.ts) so a stale
      persisted value no longer rehydrates a tappable star / races the optimistic toggle —
      this also fixed the "favorite reverts almost instantly while the favorites page shows
      it favorited" flake (a late/stale scrape clobbering the optimistic `true`; the toggle
      now re-asserts the confirmed state in `onSuccess`). (2) TODO — investigate
      avoiding/deferring the scrape itself: only fire it for a favorites-capable bridge,
      and/or defer well past the open (e.g. on first interaction with the actions) instead
      of on mount. Keyed `['isFavorite', mock, bridgeId, seriesId]`, 5-min staleTime.
      (2) DONE — the whole flow moved into one shared `useFavorite` hook (`hooks/use-favorite.ts`),
      used by both the Series screen and the reader's settings panel, and it does both halves.
      Capability gate: `useFavoritesAvailability().isAvailable(bridgeId)` feeds the query's
      `enabled`, so a bridge that doesn't advertise `favorites` — or one whose favorites need a
      login the user hasn't given — never fires the scrape at all, and the star greys out instead
      (`available` is also false *while* the bridge summaries load, so it can't fire optimistically
      in the gap). Deferral: the hook takes an `enabled` option so a caller can arm the check only
      once it's needed — the per-card context menu uses it, which is what stops a full grid from
      fanning out into one status scrape per cell. `retry: false` keeps an unsupported/unauthed
      check from spinning. Same key and the same `onSuccess` re-assert from (1).
- [x] Virtualize the series screen's **chapter list** too (deferred from the page-thumb
      work above). Left as a plain `head.map`/`tail.map` (+ first-N/last-N collapse) for
      now: `ChapterRow` is two `Text`s (no image), so 200+ mounted rows is cheap relative
      to the page tiles, and virtualizing it forces the bigger disruption — on large
      screens chapters live in the right column beside the web sticky cover, which a
      single vertical list can't reproduce (chapters would have to move full-width below
      the hero). Not the nav stall either (Profiler cleared chapter render). Revisit only
      if a genuinely huge chapter list hurts on device.
      DONE — it did hurt, and the revisit happened as part of the combined series page (#106).
      `ChapterScrollList` (chapters-section.tsx) is now an `AnimatedLegendList` that IS the
      screen's scroller (hero/meta as `header`, related rails as `footer`), the chaptered
      counterpart to `PageThumbList`. The trigger was the tab switch, not scroll: All/Unread on a
      250-chapter series used to render every row synchronously on the tap. The large-screen
      objection above turned out to be answerable without moving chapters full-width — the cover +
      actions ride in a `leftColumn` *sibling* beside the list rather than inside it, so it stays
      pinned with no sticky machinery, and small screens fold it back into `header`. Deliberately
      NOT recycled and NOT `getFixedItemSize`'d, unlike the page grid: a chapter row expands inline
      to show scanlator versions so its height genuinely varies (`getItemType` +
      `estimatedItemSize={46}` instead), and rows carry their own state, so plain windowing was the
      better trade.
- [ ] Excluded tags don't appear to persist on iOS between restarts (unsure about genres).
      (1) DONE — `TagExclusionsControl`'s save (bridge-extras.tsx) never invalidated the
      `['bridgeSettings', bridgeId]` query its own `initialTags`/`initialLabels` come from,
      unlike `GenreExclusionsControl` (which does `invalidateQueries` after its PUT) and the
      parent screen's own settings save — fixed so it matches. (2) TODO — this only fixes
      same-session staleness; the actual on-device persistence path (host-rn's
      `NativeBridgeProvider.updateSettings` merging onto `asyncStorageSettings` — an
      AsyncStorage-backed `SettingsStore` in `data/embedded/settings-store.ts`, keyed
      `comical:embedded:settings:{bridgeId}`, shared with regular bridge settings) reads
      architecturally sound end-to-end from static inspection; confirming why it'd actually
      lose data across a real app-kill-and-relaunch on iOS needs on-device
      reproduction/logging, which wasn't done here.
      Checked 2026-12-20: (1) still holds under a new name: the control is `TagExclusionsEditor`
      in `components/settings/bridge-extras.tsx`, and its save invalidates
      `queryKeys.bridgeSettings(bridgeId)`. The genre control it is compared with no longer
      exists. (2) is unchanged: nobody has reproduced it on a device.
- [x] Buggy behavior when opening a bridge sub-page then changing the bridge, it uses the old bridge sub-page data
      DONE, by the page-surface model above. The `page` state is a tagged `BrowsePage` now, and
      `(tabs)/index.tsx`'s landing-page effect is ref-guarded per **bridge id**
      (`pageInitedForRef`): switching bridges no longer matches the guard, so the new bridge lands
      on its own `defaultBridgePage(lists)` instead of inheriting the previous bridge's selection.
      The Comical branch of the same effect drops a page carried in from a real bridge (and clears
      a `favorites`/`custom` selection that no longer exists) rather than stranding the selector on
      a dead option. `selectedList` resolves by list **id**, so even a same-named list on the new
      bridge can't be mistaken for the old one's data.
- [x] Loading skeletons for bridge series don't line up correctly with the legend list, this is worse on searches that have a "<- Home" button, we should account for that space
      DONE — two independent skeleton/grid mismatches, both in `(tabs)/index.tsx`: (1)
      `SkeletonCard` wrapped itself in the bare `cell` style instead of `gridCell`, so it
      lacked the same top/bottom padding real cards get — visible where it fills spare slots
      directly inside a real grid row (the `loadingMore` last-row filler) alongside
      `gridCell`-wrapped `SeriesCard`s. (2) `GridSkeleton`'s `skelRow` used `Spacing.three`
      (16px) as its column gap where the real grid's `columnWrapperStyle` uses
      `GRID_COLUMN_GAP` (8px) — double, so skeleton columns sat at different x-offsets than
      the real cards that replace them. Not actually caused by the back button's header row —
      the header (`listHeader`, including the back banner) is identical between the skeleton
      and loaded states of the same list instance, so it doesn't need separate accounting.
- [x] Navigating to a sub-page other then home, clicking a series, clicking a tag, then shows the search with "<- Home" instead of the correct sub page it came from
      DONE — the Series screen's `BrowseIntent` (`data/browse-intent.ts`) now carries an
      optional `originPage`. `series-card.tsx` forwards the Browse `page` it's rendered on as
      a `fromPage` route param (only from Browse's own results-grid card; other tabs omit it);
      `series.tsx` reads it and hands it back as `originPage` on a tag/meta tap; Browse's focus
      effect (`(tabs)/index.tsx`) does `setPage(intent.originPage ?? 'home')` instead of always
      forcing Home. From a different tab (no Browse sub-page to return to) it still falls back
      to Home, unchanged.
- [x] "<- Home" button feels very slow, it seems blocked on a network request maybe?
      DONE — not a network wait, a self-inflicted debounce: `exitDrilldown` cleared
      `filterValues`/`sortValue` but not the derived `committedFilters`/`committedSort` (only
      updated 500ms later by the filter-change debounce effect), and `inResults`/the back
      banner read the committed values — so a tag/filter-driven search (the only signal
      keeping `inResults` true, since it has no `query`) stayed on screen for up to
      `FILTER_DEBOUNCE_MS` after the tap. `exitDrilldown` now also clears
      `committedFilters`/`committedSort` synchronously.
- [x] Investigate legend state
      DONE — investigated, adopted, and now the documented house rule: TanStack Query owns
      server/async state, Legend State (`@legendapp/state` v3) owns local/client state, and there
      is no third layer. `lib/observable.ts` configures the AsyncStorage plugin once and exports
      `persisted$(key, initial)`, which replaced the hand-rolled "module var + listener `Set` +
      `notify`/`subscribe` + `useSyncExternalStore` + one-shot read + write-through" each
      preference store used to re-implement. It starts at `initial` synchronously so the first
      render (including the web static export pre-hydration) stays deterministic, then rehydrates.
      Reference implementations: `hooks/use-reader-settings.ts` (persisted) and `data/data-epoch.ts`
      (in-memory); `data/selected-bridge.ts` is the "observable over an id, derive the rest from
      the query cache" pattern. Deliberate holdouts stay hand-rolled: `lib/tab-bar-visibility.ts`
      (a Reanimated UI-thread value) and `lib/diagnostics.ts` (a ring buffer). Full rationale in
      `AGENTS.md` → State, and `docs/ARCHITECTURE.md` → "State management".
- [x] Come up with a way to open the app on iOS/android from a web button. This way a github repo can have a button that installs a registry with one click.
      (1) DONE — in-app half of the deep link: `comical://add-registry?url=<index.json
      URL>` now resolves (via expo-router's automatic scheme routing, `scheme: "comical"`
      in app.json) to a new confirm-and-add screen (`src/app/add-registry.tsx`) that calls
      `ds.addRegistry` and lands on `registry-browse`. Works today for anyone who already
      has the app installed; a bridge/tracker repo's README can link straight to it.
      (2) TODO — the "not installed yet" half. A plain `comical://` link silently no-ops
      if the app isn't installed, so a true one-click *install* needs Universal Links
      (iOS) / App Links (Android) on a verified HTTPS domain (comical-web's prod domain is
      the natural candidate) so the same `https://.../add-registry?url=...` link either
      opens the app or falls back to a landing page with store badges — this needs
      `.well-known/apple-app-site-association` + `assetlinks.json`, native config
      (`associatedDomains`/`intentFilters`), and an EAS rebuild (not OTA-able). Beyond
      that, carrying the registry URL *through* a fresh install (so it's auto-added on
      first launch rather than requiring a second tap) has no free solution on iOS short
      of a paid deferred-deep-link SDK (Branch/AppsFlyer/Firebase Dynamic Links) — ruled
      out as unwanted heavy deps; a lightweight fallback would be the landing page copying
      the registry URL to the clipboard before redirecting to the store, and the app
      offering to add it from the clipboard on first cold launch (accepts iOS's one-time
      "pasted from Safari" banner). Deferred pending appetite for the domain/EAS work.
- [ ] Universal Links / App Links for the add-registry link, so it also works before the app is
      installed. This is half (2) of the item above, which describes the work; it sat under a
      ticked box. Checked 2026-12-20: none of it exists. Nothing in `apps/mobile` sets
      `associatedDomains` or `intentFilters`.
- [ ] Have the URL show the bridge ID so we properly get back to the right bridge in various situations.
      STILL OPEN, but narrower than it was: the *series* route already carries `bridgeId` as a
      route param (`SeriesReaderParams` in `app/series/index.tsx`), as do the `/results` See-all
      params. The gap is the **Browse tab's own selection** — `data/selected-bridge.ts` is an
      in-memory Legend State observable (`observable`, not `persisted$`) with nothing in the URL,
      so a web reload or a deep link into `/` always falls back to the first visible bridge. Its
      own header notes the persistence swap is a one-line change; the URL half is the real work.
      Checked 2026-12-20: unchanged. `data/selected-bridge.ts` is still an in-memory observable
      and Browse's screen reads no route param.
- [x] A fair amount of flashing occurs when switching bridges ( on bot hthe filters and the cards )
      DONE — `(tabs)/index.tsx` now runs a full-home crossfade on a bridge OR page switch instead
      of hard-cutting. The key move is that the switch is *deferred*: `beginCrossfade` stashes the
      caller's commit in a ref, fades the surface to opacity 0 over `XFADE_OUT_MS` (140ms), and
      only applies the `setBridge`/`setPage`/`setSeeAll` in the fade-out's completion callback — so
      the OLD surface stays fully rendered and fades out as itself, rather than the new bridge's
      empty/loading state flashing in mid-fade. Fade-in (200ms) waits for `homeReady`. Two
      safety nets, because a stranded-invisible home is far worse than a hard cut: the `if
      (finished)` guard so a second select mid-fade can't have its commit dropped by the cancelled
      timing's callback, and an `XFADE_MAX_WAIT_MS` (1.8s) watchdog that force-applies any pending
      commit and fades back in if `homeReady` never arrives. Note the filters themselves moved off
      this screen to the pushed Search screen in the meantime, so only the cards crossfade now.
- [x] Enable resuming from series details page if not already (i.e. instead of Read Chapter 1, it's Resume Chapter 3 or something), this should work when clicking the big series cover as well.
      The cover tap and primary button already shared `startReading()`, which already
      resumed correctly (both navigated to the history entry's chapter/page) — only the
      *label* was stale, always showing the server's `readLabel` (first chapter's name,
      e.g. "Chapter 1") since that value has no notion of this device's local reading
      history. Added a `resumeLabel` in `series.tsx` derived from the existing
      `resumeEntry` lookup — "▶  Resume {chapterName}" when there's a history entry (or
      plain "▶  Resume" for a direct/chapterless series), falling back to `readLabel`
      otherwise — and used it for both the primary button label and the cover's
      `accessibilityLabel`. Verified empirically with Playwright against the live dev
      server: opening "Sakamoto Days" (a mock history entry at "Days 1") now shows
      "▶ Resume Days 1" as the primary button (screenshot-confirmed).
      Follow-up: the label went stale after backing out of the reader — reading
      progress (`recordChapterProgress`/`recordReadingHistory` in `reader.tsx`) never
      invalidated the `['history', mock]` query, so `historyQuery`'s 5-min `staleTime`
      kept showing the pre-read position on return to the series screen. Both write
      paths now chain `queryClient.invalidateQueries({ queryKey: queryKeys.history(mock) })`
      on success.
- [x] Navigating to a series view FROM a series view (i.e. recommended / related series) does'nt push the new series onto the nav stack, it replaces the current
- [ ] Related series scrolling seems bugged on iOS
      NEEDS RE-CHECK before any work: the whole series screen was rebuilt since this was filed
      (#106 — details + reader in one screen). Related rails are no longer inside a `ScrollView`;
      they're the `ListFooterComponent` of the `ChapterScrollList`/`PageThumbList` LegendList that
      now IS the screen's scroller. That's exactly the nesting the original bug is likely to have
      come from, so confirm it still reproduces on device before chasing it.
      Checked 2026-12-20: the structure is still as described (`ListFooterComponent` of both lists
      in `components/series/chapters-section.tsx`), and one more thing has changed since: inside
      an iOS tab the series page is a native push now. Still not re-checked on a device.
- [x] When there aren't any related series / any content below a direct series page thumbnails, don't show the "Show all" button at all, just paginate
- [x] Virtual recycled page thumbnails don't show the loading placeholder, they show stale images. Look at how the bridge series cards do it.
- [x] Add hovering to UI elements in series details view
- [x] Make the #tags to cut off until showing the +X tags button row / viewport size relative, we can comfortably show more on desktop
- [x] The chapters header bar (overview, all, etc) shouldn't expand all the way to the width of the page, however, the sort should come right after it as well.
- [x] Clicking the page settings button after it's already open should close it, not re-open it.
      Fixed at the shared `useAnchoredOverlay()` hook level (`overlay.tsx`), not per
      call-site: `OverlayProvider.open()` now returns the id it assigned, and the
      provider exposes `topId` (the currently-topmost item). The hook remembers its
      own opened id and, if a second press comes in while that id is still topmost,
      calls `closeTop()` instead of opening another one — otherwise it opens/stacks
      as before. This covers every `useAnchoredOverlay()` consumer (settings gear,
      filter rows, selectors, tracker panel, etc.) automatically, with no call-site
      changes needed.
- [x] When the page pill is selected, it should select all of the text inside it
      Added `selectTextOnFocus` to the page-jump `TextInput` in `progress-pill.tsx`
      (the same established pattern `filter-button.tsx`'s `NumberFilterRow` already
      uses), so tapping the pill and typing immediately overwrites the current page
      number instead of requiring a manual select-all first. While in there, also
      fixed a related bug reported after this: tapping the "Go" button did nothing
      (only Enter worked) because tapping "Go" blurs the still-focused `TextInput`
      first, and the old `onBlur` closed the editing row synchronously — unmounting
      "Go" out from under its own press before it could fire. `onBlur` now defers the
      close by 200ms so a tap on "Go" (or Enter, which calls `submit` directly) gets
      a chance to complete first.
- [x] Keyboard page navigation shouldn't animate, it should instantly go to the next page like tapping
      Fixed: keyboard nav (`reader.tsx`) routed through the animated `prev`/`next`
      callbacks; switched to the instant `turnPrev`/`turnNext` (same ones tap zones
      use) and deleted the now-dead `prev`/`next`. Verified empirically with
      Playwright against the live dev server — track element's `style.transition`
      reads `"none"` after each keypress.
- [x] A/D should work like arrow keys <-/-> in reader pages
      Fixed: same keydown handler now treats `d`/`D` as `ArrowRight` and `a`/`A` as
      `ArrowLeft`, respecting `settings.direction` (rtl swap) like the arrows already
      did. Verified empirically — all four keys advance/retreat the correct page.
- [x] Up/down/W/S should scroll the webtoon view (smoothly up and down, ensure holding doesn't result in weird behavior) (left and right should do the full transition as it is now, but ensure when it's held it doesn't stutter as it does right now)
      Fixed: two parts. (1) `webtoon-reader.web.tsx` gained a smooth-scroll effect —
      Up/Down/W/S set `held.up`/`held.down` booleans and drive a `requestAnimationFrame`
      loop that moves `scrollTop` by a fixed `900px/sec * realDeltaTime`, so scrolling is
      frame-rate-independent and constant-speed instead of jumping per keydown; the loop
      self-terminates once both keys are released, and `keyup`/window `blur` clear the
      held state. (2) The Left/Right/A/D stutter was the browser's own OS-level key-repeat
      (uneven, sometimes very fast `keydown` events with `repeat: true`) driving page turns
      directly; `reader.tsx`'s keydown handler now ignores repeat events and instead fires
      the first turn immediately then drives repeats itself via a fixed `setInterval` at
      180ms, cleared on matching `keyup` or window `blur` — same fixed-cadence approach as
      the reader-nav interval it now double-purposes. Also added an INPUT/TEXTAREA focus
      guard to both handlers so the progress-pill's page-jump text field isn't hijacked by
      these keys. Verified empirically with Playwright against the live dev server: holding
      ArrowDown in webtoon+fit-width mode produced smooth ~165-180px/180ms scroll deltas
      (matching the 900px/sec target) that stopped instantly and cleanly on keyup with no
      drift 400ms later; ArrowUp reversed direction correctly. In paged mode, holding
      ArrowRight for ~1000ms advanced pages 1→7 via the controlled 180ms-interval cadence
      and stopped dead at keyup (no further advance 500ms later); ArrowLeft held for 600ms
      correctly reversed and also stopped cleanly.
- [x] Center screen tapping in reader view to open overlay should be a larger percentage of the tappable area
      Fixed: widened the center chrome-toggle zone from 20% to 40% of width on both
      web (`paged-reader.web.tsx`) and native (`zoomable-page.tsx`), a 30/40/30 split
      instead of 40/20/40. Verified empirically — a tap at x=450 of a 1280px-wide
      viewport (inside the new center band, was inside the old left band) now toggles
      chrome instead of turning the page.
- [x] Enable mouse hovering to show overlay (near top of screen and bottom for settings / page selector)
      Fixed: web-only `mousemove` listener in `reader.tsx` calls the existing
      `showChrome()` whenever the cursor is within 80px of the top or bottom edge,
      re-arming the auto-hide timer on every move inside the band so chrome stays up
      for as long as the cursor sits there. Verified empirically — sustained hover at
      the top edge (jittered moves over 3.5s) kept the toolbar's opacity at 1 the
      whole time, vs. it auto-hiding to 0 after 3s when the cursor isn't in the band;
      bottom-edge hover also confirmed.
- [x] On web, can't select any of the page reader overlay buttons after the first time it's shown
      Fixed: `ReaderToolbar`/`ProgressPill`/`SettingsControl` all embedded `pointerEvents`
      inside their `Animated.View`'s `style` array alongside a Reanimated
      `useAnimatedStyle` object. Reanimated's web `Animated.View` updates the animated
      (opacity) part of that array imperatively on the UI thread but wasn't reliably
      re-diffing the static `pointerEvents` sibling on every JS re-render — after a
      hide/show cycle the DOM node's raw inline style could be left with a stale
      `pointer-events: none`, invisible to the eye (opacity still animated correctly)
      but blocking clicks, so taps fell through to the page image underneath instead
      of hitting the gear/toolbar/pill. Moved `pointerEvents` to its own component
      prop (React Native's recommended form, and one RNWeb resolves to a stable atomic
      CSS class instead of a per-render inline style) on all three. Verified
      empirically with Playwright: reproduced the stuck `pointer-events: none` via
      `getComputedStyle`/raw `style` attribute inspection before the fix, then
      confirmed a second gear click after a hide/show cycle now reopens the settings
      popover (screenshot-verified).
- [x] Filter popups don't have hover highlighting on desktop. Fixed: `TriRow` and the
      `MultiEditor` option rows (filter-editors.tsx) never wired `useHover` at all, unlike
      every other row-list in the app; both now tint `backgroundSelected` on hover like
      `FilterButton`/`SortButton`/`OverflowChip` already did. Follow-up: the bridge/page
      picker (`selector.tsx`) had the same gap — its option rows were an inline anonymous
      `Pressable` with no `useHover` wiring. Extracted a `SelectRow` component (mirroring
      `MultiRow`/`TriRow`) so it tints on hover too.
- [x] Filters for single entry fields (bools/ints/strings) could use a little reworking, they shouldn't open up a new popup / overlay, they should be editable directly (for example, a bool should just be clickable as the whole thing, then the whole thing changes color to reflect bool state (with text on left showing true/false etc). The style of the filters along with their header labels should be preserved.
      Fixed: `FilterButton` (filter-button.tsx) now dispatches by `def.type` — `toggle`/
      `string`/`number` render inline (`ToggleFilterRow`/`StringFilterRow`/`NumberFilterRow`)
      directly on the row with no overlay; `multi`/`includeExclude`/`tags` still open the
      anchored overlay as before (`OverlayFilterRow`). A toggle's whole row is the control:
      tapping flips it and the row background switches to the accent colour with an "On"/
      "Off" label; number gets an inline −/+ stepper; string gets an inline text field. Same
      row height/radius/label styling preserved throughout.
- [ ] Mock data isn't really well mocked right now, it should instead be an artificially injected bridge that serves data exactly the same way (with delays internal to it)
      Checked 2026-12-20: unchanged. Mock mode is still `data/mock.ts` (about 2,000 lines, with
      its own simulated delays) chosen in `data/source.ts`, not a bridge.
- [x] Add a bool filter to a fake bridge so the toggle-filter control can actually be tested.
      First added to the `direct-example` demo bridge ("Illustration Gallery (Demo)"), but it
      still wasn't reachable through the running app after a rebuild+restart, so per feedback
      the same toggle was added to `example-bridge` ("Example (Demo Library)") instead —
      `getFilters()` now also returns `{ type: "toggle", key: "ongoing", label: "Ongoing
      only" }`, and `getListItems`/`getSearchResults` narrow to `data-status="ongoing"` cards
      when it's on (`fixture-backend.ts`'s `seriesCard()` now stamps that attribute, matching
      `direct-fixture-backend.ts`). Mirrored identically into `comical-app/external/comical`
      (the submodule the app actually bundles/typechecks from). Tests added in both copies
      (`bridges/example-bridge/test/conformance.test.ts`); confirmed live via
      `curl localhost:3100/bridges/example/filters` after a dev-server restart. `direct-example`
      keeps its own toggle too, just isn't the one used for day-to-day testing.
- [x] Date/int filter selectors should allow clicking the value to type it in via keyboard,
      not just +/- stepper taps. Superseded by dropping the stepper entirely (see below) —
      `NumberFilterRow` is now just a label + an always-mounted `TextInput`, no separate
      edit mode to swap into.
- [x] Click-to-type on number filters was hiding/resizing the whole row instead of just
      enabling typing in place (regression from the first pass above, which conditionally
      swapped a `Pressable`+`Text` for a differently-styled `TextInput`). Fixed by dropping
      the +/- stepper UI entirely, per feedback: `NumberFilterRow` (filter-button.tsx) now
      renders a single always-mounted `TextInput` (same pattern as `SearchField`) — tapping
      the value just focuses it in place, numeric keyboard, select-on-focus, clamped to
      `min`/`max` on blur/submit. No popup, no stepper buttons, no layout shift.
- [x] When the filter bar is squashed, text should shrink instead of hiding filter controls
      (e.g. "Minimum chapters" was pushing the old +/- stepper out of its slot entirely).
      Root cause: `FilterButton`'s shared `label` style was `flexShrink: 0`, so a long label
      never gave up width, and the row (inside `FilterBar`'s `filterSlot`, `flex: 1`) simply
      overflowed its slot — silently clipped by the bar's own `overflow: 'hidden'`, hiding
      whatever came after the label. `label` is now `flexShrink: 1, minWidth: 0` with
      `numberOfLines={1}` (+ `adjustsFontSizeToFit`/`minimumFontScale` as a native-only
      progressive enhancement — react-native-web doesn't implement font auto-shrinking, so
      truncation is the cross-platform guarantee that keeps the value visible). The stepper
      itself is gone now (see above), which frees up most of the row's width anyway.
- [x] String filter's inline text field wasn't aligned with its label and had a distracting
      default focus ring instead of a real highlight. Reused the exact pattern from the
      app's `SearchField`: the row reserves a `borderWidth: 1` always (`transparent` at rest)
      and turns `theme.accent` while focused, plus a `Platform.select({web: {outlineStyle:
      'none'}})` reset so the browser's native `<input>` focus ring no longer shows through.
      Re-reported as still misaligned after that first pass — actual root cause was missing
      `lineHeight`/incomplete `padding` reset on the `TextInput` versus `ThemedText`'s default
      metrics (`fontSize: 16, lineHeight: 24`); both `StringFilterRow` and `NumberFilterRow`'s
      inputs now set `padding: 0` (both axes) and `lineHeight: 24` explicitly. Placeholder
      color also made more subtle (`${theme.textSecondary}99`, translucent) instead of full
      `textSecondary`, so it reads as a hint rather than real content.
- [x] Filters that have more content than the overlay / popup allows, have weird bars on the top and bottom that cutoff the internal content when scrolling. We should just use the bounds of the overlay/popup. But ensure when scrolled to the top, the inner content isn't flush to the top, there should be a bit of space to keep it looking nice at the top.
      First attempt threaded the popover's measured content bound down through a new
      `OverlayContentBoundsContext` so `useListMaxHeight`'s manual pixel-budget arithmetic
      (window/anchor height minus handle/insets/gaps/safety-margin constants) sized against
      the popover instead of the sheet formula — this only patched the popover path and the
      cutoff reportedly persisted, since the whole approach was fragile (every consumer had to
      measure its own header via `MeasuredHeader`'s `onHeight` and hold that height in state;
      any slightly-off constant reintroduces the same bug). Replaced entirely with plain
      flexbox: `OverlaySheet`/`OverlayPopover`'s outer container gets an explicit `maxHeight`
      (window- or anchor-space-based), every wrapper in between gets `flex: 1, minHeight: 0`,
      and `OptionList` itself is `flex: 1, minHeight: 0, maxHeight: LIST_MAX_HEIGHT` (a 7-row
      UX cap, not a correctness cap) — so it fills exactly whatever space is left after its
      sibling header, computed by the layout engine, with zero manual height math anywhere.
      `useListMaxHeight`, `OverlayContentBoundsContext`, and every `onHeight`/`headerHeight`
      plumbing line were deleted (`overlay.tsx` + 6 consumers). Also kept the small
      `paddingTop` on the list's content so a scrolled-to-top list isn't flush against its own
      top edge.
- [x] Fixing the cutoff above revealed a full 1px border around the whole desktop popover
      card (`styles.popover`, previously clipped at the bottom by the cutoff bug so it went
      unnoticed) — reported as reading like an unwanted boxed-in outline, particularly along
      the bottom. Changed to `borderLeftWidth`/`borderRightWidth` only (dropped top/bottom),
      same color.
- [ ] Build a committed **fixture-registry e2e harness**, so registry states no real registry can
      produce become testable. The immediate gap: the contract-**incompatible** entry rendering in
      `registry-browse.tsx` ("Unsupported" instead of Install, plus a "Needs contract X · this app
      has Y" note) has no automated coverage — the repo convention is a Maestro flow per screen,
      and this state is unreachable from one, because every real bridge/tracker declares exactly
      the contract version the runtime supports (`1.0.0` when this was written; the contract has
      since moved to `2.0.0` in `ecf4f9f` — the point stands, real entries are always compatible,
      only the literal numbers changed). It was verified once by hand against a throwaway
      `Bun.serve` registry. Commit that fixture instead (an `index.json` with a same-version pair
      of each kind — one at the contract version the runtime currently supports, one a major ahead
      — plus a stub bundle),
      start it alongside the web dev server in the e2e run, and add a flow that adds it as a
      registry and asserts the `registry-browse.{bridge,tracker}.<id>.unsupported` / `.install`
      testIDs. The same fixture then unlocks the other registry states real data can't reach: an
      entry with a pending update, a discontinued entry, and an id colliding across two registries.
      Checked 2026-12-20: still open. `app/registry-browse.tsx` still draws the unsupported state
      and no flow reaches it. The contract is at `2.1.0` now.
- [ ] Run the app's unit tests in CI. `apps/mobile` has a `bun test --isolate` suite (955 tests on
      2026-12-20) and no workflow runs it: `checks.yml` typechecks, lints, and checks testIDs,
      routes and licence notices, and the build workflows don't test. The core repo's CI does run
      its own tests. Found by the 2026-12-20 check.
- [x] Add an **app update notifier** — the app never tells you a newer version exists. iOS gets this
      free from the AltStore/SideStore source (it polls `ios-release` and shows an update badge), so
      this is really an **Android** gap: the only delivery path is the rolling
      `releases/download/android-latest/comical-android.apk` link in the README, and nothing
      prompts a user to revisit it. There's no `expo-updates`/OTA either, so this can't be a silent
      background update — it's a *notice*, plus a link. Sketch: poll the GitHub releases API for
      the newest `v*` tag, compare against `APP_VERSION` (`src/lib/build-info.ts` — note it's
      `<base>.<run>` on rolling channels and a bare `X.Y.Z` on release builds, so the comparison
      has to tolerate both, and `local-dev`/`ios-*` channels should opt out), surface it in the
      About screen and as a dismissible-once banner. Worth pairing with the release-notes gap: the
      workflow writes a generic body, so there'd be nothing meaningful to show as "what's new".
      DONE — `data/use-app-update.ts` (commits `2eba1ef`, `2d37a24`, `5819b90`, `fb0ce6d`), and it
      grew past the Android-only sketch: it covers `android-release`/`android-main`,
      `ios-release`/`ios-main`, and `web-pages`. Comparison is per-channel, because the channels
      don't mint versions the same way — iOS reads its own AltStore/SideStore `apps.json` and
      orders with `compareVersions` (tolerating both the bare `X.Y.Z` tag builds and the
      `X.Y.Z.<Nth build>` rolling ones, as required); Android and web instead compare the published
      `version.json`'s `commit` against `BUILD_COMMIT`, since the rolling counter restarts each
      release series, so version ordering can legitimately run either way. Dev/per-branch channels
      (`local-dev`, `ios-pr`, `*-e2e`, …)
      are `'unsupported'` and fire no request at all — the opt-out this asked for. Surfaced three
      ways rather than as a banner: a Settings → About row, a pip on the Settings tab
      (`use-settings-badge.ts`), and a once-per-session toast keyed on the detected version/commit
      (so a second distinct update later in a long session still toasts).
      `installAppUpdateAutoCheck()` from `app/_layout.tsx` drives it app-wide on launch (8s delay,
      after the activity auto-check) and on every foreground return, throttled to 1h; the query key
      carries `APP_VERSION+BUILD_COMMIT` so a verdict can't outlive the build that computed it.
      The release-notes gap this predicted is now CLOSED too: `release.yml` passes
      `--generate-notes`, so GitHub's commit list is appended to the install instructions, and
      `CHANGELOG.md` (written by `.github/scripts/prepare-release.sh`) carries the same history
      in-repo. One thing this entry got wrong in passing: it assumed `android-latest` was the one
      Android delivery path. It was, and that was the bug — a release build's check followed the
      same rolling lane main published to, so any commit on main offered a release user a main
      build. The lanes are now split into `android-release` and `android-latest`, and a build only
      ever checks its own.

## Publish `@comical/*` packages instead of tsconfig-paths/local-stub hacks

Checked 2026-12-20: what this section was written to fix has been fixed another way, and what is
left is a choice, not a blocker.

- **How it works now.** `comical` is a committed submodule at `external/comical`, and every
  `@comical/*` import (`contract`, `core`, `library`, `runtime`, `sync`, `downloads`, `registry`,
  `host-rn`, `host-server`'s router) resolves to its source: through `paths` in
  `apps/mobile/tsconfig.json` for types, and through `watchFolders` / `extraNodeModules` in
  `metro.config.js` for the bundle. The runtime packages are bundled and run on device today, so
  "blocked until a Hermes/QuickJS `BundleEvaluator` exists" no longer applies.
- **CI typechecks.** The `types-and-lint` job in `checks.yml` checks out the submodule, installs
  its dependencies, and runs typecheck (mobile and desktop) and lint at zero warnings. A broken
  type import that nobody notices, which this section warned about, can't happen now.
- **What publishing would still buy.** A real `package.json` dependency in place of the tsconfig
  paths and the Metro settings, and no submodule bump for each core change. What it costs: a
  publish pipeline in `comical`, and scope auth in this repo's CI (an `.npmrc` mapping the scope
  to `npm.pkg.github.com` and a `NODE_AUTH_TOKEN` with `read:packages` on every `bun install`
  step; both went when the old `@porksphere/core` stub did). The native hosts are consumed by
  source from the submodule either way (comical's `CLAUDE.md`, "Native hosts"), so the submodule
  would stay.
- [ ] Decide: publish, or keep the submodule as the one way in and delete this section.

History: PR #32 first replaced the hand-rolled `Api*` types in `data/api.ts` with re-exports of
`@comical/contract`'s, through a tsconfig path at a sibling checkout.

## ~~Perf: virtualize composed-home rails (mount/memory — NOT scroll)~~ — SHIPPED

**DONE.** The spike below was productionized, not dropped: `components/content-feed.tsx` +
`data/content-rows.ts` are the merged form of the `home-feed.tsx`/`home-rows.ts` spike. The
composed Home is now a flat, typed `ContentRow[]` (rails → non-terminal grid blocks → terminal
section head → terminal grid rows, plus their loading-skeleton equivalents derived from the
bridge's `lists` metadata) rendered as the `data` of ONE vertical list, so off-screen rails
actually unmount instead of every rail being mounted at once inside a never-virtualized
`ListHeaderComponent`. `HomeGridBlock` is its own file (keeping its own `useInfiniteQuery`, whose
pages survive unmount via the query cache), and `rail.tsx` exports `railRowHeight()` /
`SECTION_HEAD_HEIGHT` / `railStripHeight` so the feed can size rows without measuring. The row
model also generalized past the original spike: `BridgeScope`/`FeedCardEntry` let a row or a card
carry its own bridge identity, so a cross-bridge feed (the Comical aggregate home, and a future
Library) uses the same component as the single-bridge one.

The original plan and its caveats, kept for the reasoning:

From the card-scroll perf investigation (2026-07). Browse's composed home is already one
vertical scroll: a single `SeriesGrid` (`AnimatedLegendList`) whose `ListHeaderComponent`
(`listHeader` in `src/app/(tabs)/index.tsx`) holds *all* the rails + section blocks, with the
terminal section's cards as the grid's `data`.

The catch: **`ListHeaderComponent` is never virtualized.** So every rail on a composed home is
mounted at once (N rails = N live horizontal `AnimatedLegendList`s), even ones scrolled far
off-screen. That's a **mount/memory** cost, *not* a per-scroll-commit cost — during a vertical
scroll the rails sit static in the header and don't re-commit, so this is unrelated to the
`completeRoot`/`replaceContainerChildren` scroll cost (that's the terminal grid's row commits,
already optimized in the perf commits `8efaf7f`→`7f83bbb`).

**Fix (only if a rail-heavy composed home shows an enter/mount lag):** make the rails
**virtualized items of the vertical list** instead of header children — outer `data` =
`[rail-1 … rail-N, grid-rows…]`, `renderItem` switching on item type (`<Rail>` vs card-row), so
off-screen rails unmount (the Netflix-home pattern).

**Caveats / why it's not obviously worth it:**
- Does **nothing** for the scroll-commit jank (rails don't commit during scroll).
- Cards **still** can't recycle between a rail and the grid — horizontal vs vertical scroll axis =
  separate virtualization pools. Architecturally impossible, not a bug.
- Mixed item types + variable heights (rails tall, grid rows short) make `estimatedItemSize`
  fuzzier; LegendList recycling across item types is limited, so rails likely mount/unmount
  rather than recycle (acceptable — they're few).
- Re-tangles the crossfade / reveal-dim / sliding-header wiring on `index.tsx`.

**Decision gate:** first confirm a composed-home *enter/mount* actually lags at a realistic rail
count. Skip if homes are only ~3–5 rails.

### SPIKED on branch `spike/virtualize-home-rails` (2026-07-13, commit 69deefe)
Full-fidelity build of the fix above: a new `components/home-feed.tsx` (`AnimatedLegendList`,
`numColumns=1`) renders a flat `HomeRow[]` (`data/home-rows.ts`: rail / gridBlock / terminalHead /
gridRow + skeletons) built by `buildHomeRows` in `index.tsx`, which now branches
`!inResults ? <HomeFeed> : <SeriesGrid>`. `HomeGridBlock` was extracted to its own file (kept its
own `useInfiniteQuery` "Load more" — pages survive unmount via the query cache). `rail.tsx` exports
`railRowHeight()`/`SECTION_HEAD_HEIGHT` for `getFixedItemSize`. A "Rail Stress (Demo)" mock bridge
(18 rails) was added to profile against. Builds clean (typecheck: no new errors; web export OK).
**Still un-measured** — needs a browser/on-device run to (1) confirm off-screen rails unmount,
(2) profile enter/mount stress-home before vs. after, (3) check the two risks: the rail title-peek /
iOS long-press lift not being clipped by the virtualized item container, and the See-all↔exit
transition (now a HomeFeed↔SeriesGrid remount, not crossfaded — brief skeleton flash). Decide
merge-or-drop from that measurement.

**Outcome: merged** — as `content-feed.tsx`/`content-rows.ts` (see the section header). Note the
See-all↔exit flash risk resolved itself from a different direction: "See all" is a pushed
`/results` page now, not an in-place grid swap on this screen, so there's no HomeFeed↔SeriesGrid
remount to crossfade. The rail heading itself became the drill-down (`46be4c8`).

## Perf: release-jank investigation plan (A–D)

A **release** build was confirmed janky (2026-07) — so this is real, not dev-mode overhead. All the
dev-profile wins (`8efaf7f`→`7f83bbb`) shipped; remaining plan, in order:

Checked 2026-12-20: A is done, and its profile put the cost in render churn and allocation, both
fixed (below). B, C and D were the branches to take depending on that profile, and are kept as
what to reach for if a new release profile points there. Nothing here is open otherwise.

- **A. Get a release profile (DO FIRST).** `react-native-release-profiler` works in release. Link
  its pod into a release build, expose start/stop behind the Settings toggle instead of `__DEV__`,
  and — release has no Metro to receive the upload — have `stopProfiling(true)` save the trace to
  device Files and share it out (OS share sheet). One capture of the janky moment ranks B/C/D:
  Fabric commit vs image decode vs bridge marshaling. **Done**: a profiling release build exists
  (`PROFILING_ENABLED`, `docs/PROFILING.md`), and what the capture led to is below.
- **B. If it's the embedded bridge/fetch.** Scraping runs off-thread in the native engine
  (JSC/QuickJS), BUT the `@comical/host-server` router, the cross-engine proxy marshaling (JSON in/out),
  and result processing (`JSON.parse` + React-Query normalize/dehydrate) all run **on the Hermes JS
  thread**. So a big payload landing stalls the render thread. Manifests at **fetch boundaries**
  (loadMore mid-scroll, screen open, bridge/page switch), NOT pure scroll. Precedent: the ~400ms
  dehydrate stall `shouldDehydrateQuery` fixed. Fixes: defer result-processing via
  `InteractionManager.runAfterInteractions`; shrink payloads / defer heavy fields (tags, description)
  to the detail fetch; smaller pages; move marshaling `JSON.parse` off-thread if the native module allows.
- **C. If it's rendering (Fabric persistent commit).** Tune LegendList `drawDistance` down (smaller
  render window = fewer rows committed per step); virtualize composed-home rails (only if *enter*-lag —
  see section above); keep trimming the card's host-view count.
- **D. If it's image decode.** Ensure bridges serve **thumbnail-sized** covers, not full-res
  (downsample at source / via expo-image); limit concurrent decodes. Many full-res decodes during a
  fast fling is a classic RN scroll killer. (Cover-size audit of the API-based bridge in progress —
  it passes covers through from the source un-resized, so cover size = whatever the source stores.
  Checked 2026-12-20: that audit can't be followed up from here, the bridges live outside both
  repos.)

### What actually shipped from A (release profile, 2026-07-12)
Release profile (real binary, dev noise gone): **80% idle** — the felt jank is spikes, not load. Top
JS costs were **`propagateParentContextChanges` 20%** (React 19 context walk) and **GC ~11%** (the
biggest single stalls); Fabric commit was only ~7% (C was over-weighted). Both #1 and #2 traced to
**render churn + allocation**, not the commit. Fixes shipped:
- **GC:** build the card `href` lazily on press instead of per render (`series-card.tsx` `buildHref`).
- **Context walk (#1 cost):** the 20% was a *symptom* of LegendList re-measuring variable-height cards
  every scroll (`commitLayoutEffect → measure → set$/updateItemSizes → batchedUpdates → the walk`).
  Fixed by pinning every grid cell to a constant height (`series-grid.tsx` `cellHeight`, matching
  `estimatedItemSize`) so rows never re-measure. Theme itself was a red herring (stable, no new context).

### ~~TODO — extend the card fixes to series-page page thumbnails~~ — DONE
The two fixes above landed on the series-CARD grid only. The series page's **page-thumbnail grid**
(`PageThumb`/`PageThumbList`, `components/series/chapters-section.tsx`) has the same variable-row
re-measure problem and should get the same treatment (fixed-height cells + lazy per-render alloc).
IMPORTANT: `PageThumb` also renders inside the card long-press popup (`series-card-context-menu.tsx`),
so the fixed height can't be baked into `PageThumb` itself — the series page and the popup should each
wrap it in a container that supplies the fixed height for that context.

**Shipped**, and it went further than "same treatment": `PageThumbList` declares
`getFixedItemSize={() => slotHeightPx}`, not just an `estimatedItemSize`, so LegendList knows every
row's exact offset upfront and can jump straight to any scroll position (scrollbar drag,
`scrollToEnd` on a 1000-page grid) without rendering — and therefore mounting and fetching — every
row above it just to measure its way there. The height lives on the list's cell wrapper as
required, so the long-press popup renders `PageThumb` at its own size. Pinning the cell to `tileW`
also removed the `spacer` entries that used to pad a short last row. The lazy-alloc half is moot:
the reader lives on the series page now (#106), so a tile takes an `onPress` and builds no href.
See the matching checklist item above for the full detail.

## Zoom collapse: two threads left open (branch `claude/animation-tweaks-gujmgr`, 2026-08-23)

Both came out of a gesture trace of a held dismiss from History, taken while chasing the judder that
turned out to be the reading strip growing a segment mid-gesture (fixed — `collapsing` now gates
`addPrev`/`addNext` in `SeriesReaderInstance`'s stitching memo). Neither of these is that bug, and
neither blocks anything; they're the two things in that trace still unexplained.

Checked 2026-12-20: both are still unexplained, and the code has moved. The stitching memo is in
`components/series/reader-page.tsx` now; the `page mount` / `page loaded` traces still exist. The
reveal is `useZoomSurfaceList` in `lib/zoom-surface-list.ts`, still centring with
`viewPosition: 0.5`. Inside an iOS tab the series page opens by native push and none of this runs,
so both threads concern Android, the web and the root `/series` route.

### The same page reports `loaded` five times

`page loaded p=25` fires at 10578, 10655, 11041, 12370 and 12372 in one collapse, and eleven
`page loaded` lines land in a single frame at 12560 — the frame the trace measures at
`dt=187 rn=181`. So whatever this is, it is a real share of the cost of that stall, not just noise
in the log.

An image mounting five times for one page is wrong on its face. Three candidates, none checked:
the pager remounting on a `runKey` change; expo-image re-firing `onLoad` for a source it already
holds; or `resolveAssetSourceCached` handing back a new identity for the same path. Worth an hour
with `page mount` / `page loaded` and the resolve queue's own tracing before touching anything —
the pattern is only visible under load, so a fix aimed at the wrong one of the three would look
like it worked.

### The reveal costs a frame

`resolveZoomTarget`'s reveal scrolls with `scrollToIndex({ viewPosition: 0.5 })`, which centres the
row and so mounts a fresh window either side of it. Traced at one ~64ms frame
(`frame LONG dt=64.5` at 12294, between `reveal` and `reveal.done`). Small next to the 187ms above
and only paid when the row has actually moved off screen, which is why it was left alone.

`viewPosition: 0` would mount roughly half as much, at the cost of landing the card against the
top bar rather than in the middle of the screen — the centring is deliberate (see the comment in
`useZoomSurfaceList`), since the row can drift out either end. If this ever becomes visible, that
trade is the lever.

## Sync: what's left (branch `claude/sync-changelog`, 2026-10-02)

Sync is built and covered end to end by tests (two in-process phones against a real server), and
has been run in the browser and the desktop app. None of the below blocks it; the first item is the
one that decides whether it can be trusted.

Checked 2026-12-20: the four open items are still open. Rounds still run only on launch, on return
to the foreground and after local writes (`data/sync/index.ts`, `controller.ts`). The sync flows
are `scan-sync-server` and `library-sync`, both under `e2e/mobile`; nothing runs inside the
desktop shell.

- [ ] **Sync a real phone.** Never done. Export a backup first (Settings → General → Library
      backup), pair with the dev host-server or the desktop app, and check: the phone's library
      survives the first sync, a bridge installed on the phone appears on the hub, and one
      uninstalled on the hub leaves the phone. The native file pickers behind export/restore have
      not run on a device either.
- [x] **A key per phone.** The desktop's *Pair a phone* shows a one-time code; the phone's
      *Sync server* → *Scan a code* reads it (`app/scan-sync-server.tsx`, expo-camera — a new
      native module, so it needs a fresh build) and exchanges keys under it, so no two devices hold
      the same key and each is unlinked on its own from the desktop's list (2026-10-03). Replaced
      the single shared key outright: anything paired before has to pair again. Not yet run on a
      device.
- [ ] **A paired phone follows the computer to a new address.** The pairing is stored beside the
      address it was made at, so a computer whose LAN address changes is unreachable until the
      phone pairs again, though its key is still good.
- [x] **Recover from a sequence gap.** A `seq-gap` for the phone's own device (the hub was wiped or
      restored from an older backup) now pairs again in place — same as the toggle, nothing lost on
      either side — with a toast and a "Paired again" line in Settings (2026-10-02). `seq-conflict`
      was already the engine's own case.
- [x] **Seal the phone↔hub channel.** Every `/sync` body is XChaCha20-Poly1305 under keys derived
      from the phone's own pairing key (`@comical/sync`'s `sealedChannel`), the key never leaves
      the phone, and a round pulls before it pushes — so a device's deltas only ever go to a hub
      that has just proven it holds the key, and a stranger on a foreign network sees two opaque
      POSTs and a 404 (2026-10-02).
- [ ] **Sync while the app stays open.** Rounds run on launch, on return to the foreground and
      after a burst of local writes (`data/sync/index.ts`). A phone left open never hears about a
      change made elsewhere until one of those, or *Sync now*.
- [x] **Cancel the hub's debounce on shutdown.** `createSyncHost` has `stop()`; the desktop's
      `before-quit` calls it through `DesktopHost.close()` (2026-10-02).
- [ ] **Maestro flow for the desktop-only settings rows** ("Sync with your phone", "Pair a
      phone" and the paired-phone list, tray, open at login). They only render inside the desktop
      shell, which the flows don't run in.

## Page image bytes: a binary channel to the bridge (2026-12-20)

A bridge that declares `images.process.bytes` is handed each marked page's image and answers with
bytes of its own (`processPageImage`, see `docs/ARCHITECTURE.md` → "Processed page images"). On a
server and in the desktop shell the bridge runs in the host's process and the bytes are passed as
they are. On a phone every call to a bridge is JSON text, so the bytes go as base64, and that is
the whole cost of the feature there. No bridge in either repo declares `bytes` yet; this is the
work to do before one that matters does.

**What a page costs today.** One image, each way:

1. Hermes encodes the bytes to base64 in JS and `JSON.stringify`s the call
   (`pageImageToWire`, called from `@comical/host-rn`'s `proxy-bridge.ts`).
2. The Expo module takes the string, and the native context escapes it into a JS string literal
   and evaluates `comical_call("processPageImage", "<that literal>")`
   (`callJson` in `ComicalBridgeContext.swift` / `.kt`): the engine parses megabytes of source.
3. The harness `JSON.parse`s it and decodes the base64 in JS (`pageImageFromWire` in
   `host-native`'s `runtime.ts`), in an engine with no JIT.
4. The same three steps in reverse, for the bytes the bridge returns.

Timed for a 1.5 MB image, on a desktop CPU and not a phone: the harness's half alone (steps 3 and
its mirror) is about 145 ms in JavaScriptCore without its JIT and about 315 ms in QuickJS (its
WebAssembly build, slower than the native one the app links). Hermes pays about the same again
for its half, and step 2 is on top and unmeasured. A bridge's own work on the bytes comes after
that: a block cipher written in plain JS took 700–950 ms for the same image in those engines.

- [ ] **Measure it on a device first.** A dev build, a test bridge that declares `bytes` and
      returns what it was given, and the time from the image route's fetch to its response, on an
      iPhone and on a mid-range Android phone. Nothing above was timed on one.
- [ ] **Carry the bytes as binary.** The JSON call stays as it is, and the bytes ride beside it:
      - `@comical/host-rn`: `NativeBridgeRuntime.callBridge` gains an optional `Uint8Array`
        argument and result, and `proxy-bridge.ts` stops calling `pageImageToWire`.
      - The Expo module (`modules/comical-runtime`): Expo modules take and return typed arrays
        without a copy through base64.
      - iOS (`ComicalBridgeContext.swift`): call `comical_call` as a function with arguments
        (`JSValue.call(withArguments:)`), not as evaluated source, and hand the bytes over with
        `JSObjectMakeTypedArrayWithBytesNoCopy`.
      - Android (`ComicalBridgeContext.kt`): quickjs-kt maps `ByteArray` to `Int8Array` and
        `UByteArray` to `Uint8Array` in both directions; pass the bytes as a bound function's
        argument or result, not inside the evaluated call.
      - `host-native`'s `runtime.ts` takes the array as it comes and stops calling
        `pageImageFromWire` / `pageImageToWire`. Both native contexts change together, then
        `bun run build:native` and a fresh dev-client build (comical's `CLAUDE.md`, "Native hosts").
      - Nothing a bridge sees changes: it is handed a `Uint8Array` today and would be then.
- [ ] **`crypto.subtle` in the bridge's sandbox, only if a real bridge needs it.** With the
      crossing gone, what is left is the bridge's own arithmetic in an interpreter. The standard
      WebCrypto interface over CommonCrypto and `javax.crypto` would make a cipher native on the
      phones; Node, Bun and browsers have it already. It is a general platform feature and names
      no source, but it is a new capability in four places (`buildBridgeGlobals`, both native
      contexts, the docs), so it waits for a bridge that is too slow without it.
- [ ] **A cheaper Hermes half, if binary is far off.** `proxy-bridge.ts` could take a base64
      codec from the embedder (a native one) in place of the plain-JS one. Smaller than the real
      fix and thrown away by it.
