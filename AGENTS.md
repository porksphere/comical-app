# Comical app

Expo / React Native comic reader for iOS, Android and web, with an Electron desktop shell. Bun is
the package manager.

- `apps/mobile` is the app, and where nearly all work happens. `apps/desktop` wraps its web
  export. `apps/site` is the website (it has its own `AGENTS.md`).
- `external/comical` is a git submodule, the `@comical/*` packages. Change it in its own repo,
  push there, then bump the pointer here.

## Commands

```bash
bun run setup            # fresh clone: submodule, installs, native harness
bun run typecheck        # every workspace

cd apps/mobile
bun run lint:ci          # zero warnings
bun run lint:testids     # every interactive element has a testID
bun test --isolate
bun run check:licenses
```

Run all five checks before calling a change done. Native builds and Maestro flows run only in CI
or on a device: say which of them a change was not tried on.

## Rules

- **Expo.** Its APIs change between SDKs. Read the versioned docs for the SDK in
  `apps/mobile/package.json` before using an Expo API.
- **Comments.** Only what the code cannot say: a constraint, the bug a shape defends against, a
  decision that looks wrong until you know why. That reason goes beside the code, not in this file.
- **Platforms.** iOS uses the system's bars, menus and sheets; Android and web draw their own. On
  iOS, reach for the system's control before drawing one: a bar button, menu, sheet, form, list
  or segmented control the system has is hosted (`Stack.Toolbar`, a form-sheet route,
  `@expo/ui/swift-ui`), and only what it has no control for is the app's own. A
  platform's version of a component is a `.ios.tsx` / `.android.tsx` / `.web.tsx` sibling, and
  each sibling gets a line in `src/types/platform-contracts.ts`, because tsc checks only the base
  file. A missing native behaviour is a local Expo module in `apps/mobile/modules`, never a patch
  to a dependency.
- **Icons.** `lucide-react-native` everywhere, except items the system draws itself (SF Symbols).
- **Data.** Screens call `useDataSource()`, never `data/api.ts` or `data/mock.ts`. A production
  build never falls back to mock data.
- **State.** Server data is TanStack Query (options and keys in `data/queries.ts`). Local state is
  Legend State: `persisted$` from `@/lib/observable`, read with `use$`, or with `useSelector` when
  the argument comes from render. No third kind of store, and no server data copied into one.
- **Per-item state.** To reset state for a new prop, keep the previous prop in `useState`. Don't
  compare a ref during render or reset in an effect. A lint suppression is
  `// eslint-disable-next-line <rule> -- <the reason at this site>`, and only for a timer or async
  step, a gesture callback built during render, or a one-shot latch.
- **Lists.** A LegendList row renders again only for a new item or new `extraData`. Anything else
  a row reads goes in `extraData`; sizes worked out from the window go through `useListLayout`.
- **Window size.** `useWindowSize`, never React Native's hook.
- **Dependencies.** After adding or updating one, run `bun run licenses` in `apps/mobile` and
  commit the result. Never edit `notices.json` or `embedded.json` by hand. If the generator
  refuses a licence, stop and ask: don't add to `ALLOWED` or `REVIEWED`. Code copied from another
  project is listed by hand in `scripts/licenses/components.json` and `THIRD_PARTY_NOTICES.md`.
- **Source-agnostic.** The app is a reader for whatever a bridge serves, and knows a source only
  as the data its bridge returns. So nothing here names where content comes from: no site,
  service, publisher or group, no domain, and nothing captured from one (markup, responses,
  images). That holds in code, comments, tests, sample data, docs, commit messages and pull
  requests. Other apps aren't named either: describe the behaviour, not whose it is. The
  exceptions are the integrations the project publishes itself (the self-hosted library servers
  and the trackers in `data/mock.ts`), the platforms and libraries the app is built on, a
  platform's own apps where they set the convention a screen follows, and licence notices, which
  name what they must. When a task seems to need a name, write the general case ("a source that
  pages by cursor") and ask.
- **Commits.** Subjects are quoted in the app's release notes. Write each as a plain statement of
  what changed.
- **Tests.** A new screen, tab or interactive feature needs a Maestro flow in both `e2e/mobile`
  and `e2e/web` (`apps/mobile/e2e/README.md`).

## Read before you change

These areas have rules that can't be seen from one file. Read the doc first.

| Area | Doc |
|---|---|
| Tab bars, top bars, toolbars, menus, sheets, settings screens | `docs/CHROME.md` |
| Opening and closing the series page: its zoom and swipe away | `docs/SERIES-ZOOM.md` |
| The reader: page fit and zoom, page curl, decoding and slicing | `docs/READER.md` |
| Data and state, page images, web checks, downloads and offline, the Home poster, folds and resizing | `docs/ARCHITECTURE.md` |
| Home-screen widgets | `docs/WIDGETS.md` |
| Builds, release notes, licence notices | `docs/DEVELOPMENT.md` |
