# Development

Building Comical from source, running it locally, and the CI/release pipeline. For the
architecture (on-device runtime, bridges, why RN), see [ARCHITECTURE.md](ARCHITECTURE.md); for
finding performance bottlenecks on-device, see [PROFILING.md](PROFILING.md).

Bun is the package manager. Node is still used under the hood — Metro and the native build
phases (Gradle/Xcode "bundle React Native code") shell out to `node`.

## First-time setup — one command

```bash
bun run setup
```

`setup.ts` runs the full fresh-clone sequence, in order: checks out the `external/comical`
submodule → `bun install` (app + workspaces) → `bun install --linker hoisted` inside
`external/comical` (hoists its transitive deps — hono/zod/cheerio/@noble — to
`external/comical/node_modules`, the only place `metro.config.js` searches; bun's default
per-package layout leaves them unresolvable → "Unable to resolve module hono") → `bun run
build:native` (generates the QuickJS harness `comical_harness.js`, an APK asset the on-device
runtime loads; missing it fails every bridge with "FileNotFoundException: comical_harness.js").
Re-running is safe. After a native build you can iterate with `bun run android` / `bun run dev`.
See `apps/mobile/modules/comical-runtime/SETUP.md` for the full story.

## Develop

```bash
bun run setup          # first-time / fresh clone: submodule + deps + native harness (see above)
bun install            # install all workspaces (subset of setup; web-only work)
bun run dev            # local web dev in a browser (hot reload) → http://localhost:8081
bun run dev:device     # Metro for a native device (dev-client) — iterate on a phone from any OS
bun start              # expo start (apps/mobile) — dev menu for iOS/Android/web
bun run ios            # or: bun run android
bun run typecheck      # tsc across app + core
```

`bun run dev:device` is the **Windows-friendly native loop**: it starts Metro bound to your LAN IP
and prints a QR. Install the **dev-client** shell once (below), open it on a phone on the same Wi-Fi,
connect to this server, and every JS/TS edit hot-reloads on-device — no Mac needed for JS work. Full
story (incl. profiling over it): [PROFILING.md](PROFILING.md) → "Iterative dev & profiling from Windows".

### Local web dev (`bun run dev`)

The fastest loop while iterating on shared screens: run the app in a desktop browser
via react-native-web, no simulator or device needed.

```bash
bun run dev            # → http://localhost:8081  (opens automatically, hot reload on)
```

`dev.ts` (this repo's root) frees the Metro/web port first, then runs `expo start --web`.
The port-free step matters on Windows: Metro re-parents a worker that keeps holding the
socket, so a stale server from a prior run otherwise makes `expo start` drop into an
interactive "use another port?" prompt. Ctrl-C tears everything down and sweeps the port.
Override the port with `PORT=8090 bun run dev`. First time only: `bun install`.

It also presets `EXPO_PUBLIC_COMICAL_SERVER` to the sibling `comical` repo's host-server
(`http://<your-lan-ip>:3100`, detected automatically, no `/api` prefix — that only exists behind
the production reverse proxy) so the app talks to a real local backend without any manual
export — start that server first with `bun run dev` from the workspace root (one level up), which
runs both it and this app. The LAN IP (not
`localhost`) is used deliberately so a phone on the same network can load the printed
`http://<lan-ip>:8081` URL and reach the API too. Override the backend port with
`COMICAL_SERVER_PORT=...`, or set `EXPO_PUBLIC_COMICAL_SERVER` yourself to point elsewhere
(e.g. a reverse-proxied deployment, which would need `/api`).

## Testing

`bun run typecheck` and CI's `lint:testids` gate (every interactive element needs a `testID`) run
on every push. Beyond that, **new user-facing screens/flows need a Maestro e2e flow** —
`apps/mobile/e2e/` has the full authoring/running workflow (writing a flow, verifying it locally
against a dev-client or a static web export, the mobile/web selector quirks). CI's
`check:flow-coverage` job nudges (advisory-only, never fails the job) when a new tab/screen/Settings
category has no flow referencing it yet — see `apps/mobile/e2e/README.md`.

### New screens need a flow

A new top-level screen, tab, or interactive feature needs a Maestro e2e flow, not just a testID.
See `apps/mobile/e2e/README.md` for the authoring/running workflow (two copies per flow — `apps/mobile/e2e/mobile/` and
`apps/mobile/e2e/web/` — plus the web-only selector/gesture quirks to check against before assuming a mobile
flow ports over as-is). CI's `check:flow-coverage` (advisory-only) flags a new tab/screen/Settings
category with no flow referencing it yet, but can't tell when an *existing* flow has gone stale
because a screen it already covers changed — that's on the PR author, not the check.

## Build (GitHub-hosted runners, local builds — no Expo cloud)

Native projects are generated on the fly (`expo prebuild`, CNG); `ios/` and `android/` are
git-ignored. The native builds (iOS, Android, desktop) run on every **pull request** (build +
installable artifact, so branches are verified — see the dev channel below), **nightly** on `main`,
and via manual dispatch. `main` is not built per push: the nightly is what proves `main` still
builds, keeps the caches warm and publishes the **`ios-nightly`** source and the
**`desktop-nightly`** Release, skipping itself when nothing it depends on changed since its last
success
(`.github/scripts/nightly-gate.sh`). Caches keep repeat builds fast: iOS caches Bun + CocoaPods +
**ccache** (native compile), Android caches Bun + the **Gradle** cache. Only `main` *writes* those
caches — in practice, the nightly; every branch/PR restores them read-only, so the shared 10 GB
Actions cache budget holds one authoritative warm cache instead of being thrashed per branch. The
nightly is also what keeps them inside GitHub's seven-day eviction window. Two iOS-specific notes on the
native compile: RN core itself isn't compiled at all (prebuilt via
`ReactNativeDependencies.xcframework`/`React-Core-prebuilt`, default on RN 0.80+); and the
third-party pods that *do* compile go through **ccache** — but only because the "Route ccache"
step patches RN's `ccache-clang.sh` wrapper to hard-code the ccache path. RN's wrapper otherwise
relies on the `CCACHE_BINARY` build setting reaching the compile env, which Xcode 26 doesn't do
([RN #55381](https://github.com/facebook/react-native/issues/55381)), so without the patch ccache
silently never fires (0 hits/misses). With it, ~99.9% of compiles are cacheable:

- **Android** (`ubuntu-latest`): `expo prebuild` → `gradlew assembleRelease` → installable
  `.apk` artifact (release is signed with the auto-generated debug keystore). On a PR it's
  published to an `android-pr-<N>` Release (see "Android distribution" below).
- **iOS** (`macos-26`): `expo prebuild` → `pod install` → `xcodebuild archive` with code
  signing disabled → packaged into an **unsigned `.ipa`** artifact. Every build here is a
  **profiling** build; on a PR it's published to the aggregate **`ios-pr`** source, and the
  nightly `main` build to the **`ios-nightly`** source (see "iOS distribution" below).
- **Desktop** (`windows-latest` + `ubuntu-latest`): the web export packaged by electron-builder
  into an unsigned Windows installer, an AppImage and a `.deb` (`build-desktop-reusable.yml`). PR
  builds stop at the run artifacts; the nightly `main` build is published to the
  **`desktop-nightly`** Release (see "Desktop distribution" below).
- **Versioned releases:** `release.yml` builds every binary (iOS **clean** Release — no profiler),
  attaches them to an immutable `vX.Y.Z` Release, publishes the versioned web image, and refreshes
  the public **`ios-release`** source and the **`android-release`** and **`desktop-release`**
  download links. Those are the channels normal users follow; the `ios-pr`/`android-pr-<N>` lanes
  are for dev/perf testing. See "Cutting a release" below.

### Cutting a release

Two dispatches with a PR in between — both runnable from GitHub Mobile, which is why neither step
requires creating a tag by hand:

1. **Actions → Prepare release → Run workflow**, picking `patch`, `minor` or `major`.
   `prepare-release.yml` raises `expo.version` and `expo.android.versionCode` together, generates
   the new `CHANGELOG.md` section from the commits since the last tag, and opens a `release: X.Y.Z`
   PR. To see that diff before dispatching anything, run the same script locally:
   `bash .github/scripts/prepare-release.sh patch && git diff`.
2. **Review and merge that PR.** It arrives with no check runs — GitHub doesn't start workflows for
   events raised by `GITHUB_TOKEN` — but the merge to main runs the full suite, and step 3
   re-validates the version before it builds anything.

   > **One-time setting:** step 1 can only open the PR if **Settings → Actions → General → Workflow
   > permissions → "Allow GitHub Actions to create and approve pull requests"** is enabled. With it
   > off, the workflow still bumps the version, writes the changelog and pushes `release/X.Y.Z` —
   > it just can't open the PR, and prints a one-click link to open it yourself instead.
3. **Actions → Release → Run workflow** (from `main`). `prep` reads the version out of `app.json`,
   refuses to re-cut a shipped one, and checks the `versionCode` moved past the previous tag's;
   then both binaries build, and the `vX.Y.Z` tag is created **at the end**, by the release step,
   so a failed build never leaves a dangling tag or a tag without its binaries.

Pushing a `v*` tag by hand still works and skips step 1–2, but `app.json` must already agree with
the tag. Do **not** use the web Releases form to create the tag: it creates the Release object too,
and `gh release create` then fails — after both builds have run.

**Release notes reach six places, from two generators.** `CHANGELOG.md` is the source for anything
TAGGED and `.github/scripts/changelog-section.sh` quotes one version's section out of it; the
rolling channels have no release to quote, so `.github/scripts/rolling-changelog.sh` lists the
commits each has picked up since it last published (it measures from a `built-sha` marker the
channel's own Release body carries). Between them they fill:

| Surface | Notes from |
| --- | --- |
| The `vX.Y.Z` GitHub Release body | GitHub's own `--generate-notes` commit list |
| `ios-release` source — every version in `versions[]` | `changelog-section.sh` for that tag |
| `android-release` / `desktop-release` — `version.json` `notes` + the Release body | `changelog-section.sh` for that tag |
| `ios-nightly` source — its one version + the Release body | `rolling-changelog.sh ios-nightly` |
| `desktop-nightly` — `version.json` `notes` + the Release body | `rolling-changelog.sh desktop-nightly` |
| GitHub Pages `version.json` `notes` | `rolling-changelog.sh web-pages` |

The app reads the SAME artifacts its update check already fetches, so Settings → About → the
**Version** row shows both the update's changes and the running build's with no second request — see
`src/data/release-notes.ts`. That is why the iOS source lists the full history rather than only the
installable head: an install that skipped three releases gets all three.

**Version strings.** `expo.version` in `app.json` is a *base* that only moves on a release.
Everything else derives from it in `.github/scripts/compute-build-version.sh`: a release build
carries the bare `X.Y.Z`, and every rolling build carries `X.Y.Z.<Nth build of this release
series>`, counting commits since the bump. The counter restarting each series is safe because the
base outranks it — `0.2.0.1` still beats `0.1.1.4287`. All five lanes stamp the computed string
into the artifact *and* bake it into the JS bundle as `EXPO_PUBLIC_COMICAL_APP_VERSION`, which is
what the About screen shows; `Constants.expoConfig.version` would only ever report the bare base.
iOS additionally gets `CFBundleVersion` set to the total commit count — the one number that never
resets, which is what the OS orders two builds of the same version by.

### Web (same codebase, react-native-web)

The Expo app also targets web via react-native-web (`build:web` = `expo export --platform web`,
static output to `dist/`). `deploy-web.yml` builds it — together with the website in `apps/site`
— and publishes both to **GitHub Pages** on each push to `main` (other branches don't deploy),
giving a public URL you can open on a phone — no computer in the loop:

> **https://porksphere.github.io/comical-app/** — the site
> **https://porksphere.github.io/comical-app/demo/** — the app

`experiments.baseUrl` in `app.json` is `/comical-app`, which is what local exports are served
under (the e2e flows and the screenshot capture both depend on it); the workflow appends `/demo`
before exporting so only the published demo moves. One-time setup: **Settings → Pages → Source:
GitHub Actions** — the workflow lays the site and `dist/` out together and uploads that straight
to Pages via `actions/deploy-pages`; there is no `gh-pages` branch.

### Website (`apps/site`)

Astro + Starlight. `bun run dev` there serves it with hot reload; `bun run build` writes `dist/`.
Both first run `scripts/sync-docs.ts`, which copies this file, `ARCHITECTURE.md`, `PROFILING.md`
and the `CHANGELOG` into the site as pages — edit them here, not in the site. The screenshots it
shows are the ones in `docs/media/`, copied into `apps/site/src/assets/screens/`.

The public Pages build runs in demo mode (`EXPO_PUBLIC_COMICAL_DEMO_MODE=1`, set only in
`deploy-web.yml`) since static hosting has no backend to reach — see `components/demo-banner.tsx`.

The *real*, backend-connected web build ships as a container image,
`ghcr.io/porksphere/comical-app-web`, built by `publish-web-image.yml`: `:latest` and `:sha-<short>`
on every push to main, plus `:X.Y.Z` and `:X.Y` when `release.yml` calls it as part of cutting a
release. It's **called** rather than tag-triggered on purpose — a `push: tags: ['v*']` trigger
cannot fire for a tag that `gh release create` made, because GitHub doesn't start workflows for refs
created with `GITHUB_TOKEN`. That trigger silently published no versioned image at all between
v0.1.1 and the switch; the workflow header has the full story.

### Release notes ride the update check's own fetch

Settings → About → tap the **Version** row (`app/settings-whats-new.tsx`) — the notes belong to a
version, so the version is what opens them. The screen shows two things: the changes in the update
on offer, and the changes in the build already installed. Both come out of the manifest
`useAppUpdateCheck` already fetches — `versions[].localizedDescription` in the iOS SideStore
sources, `notes` in the Android/web `version.json` — so there is no second request and no way for
the screen to disagree with the row that sent you there. Adding a surface means teaching a
PUBLISHER to write notes into the artifact the checker reads, never adding a fetch here.

Parsing lives in `data/release-notes.ts`, deliberately free of react-native imports so it can be
tested; `data/use-app-update.ts` keeps the fetching, caching and the launch/foreground trigger. The
toast stays a pointer ("Update available — see Settings") — a changelog is read when you choose to,
not put over the screen.

Which generator fills a channel is set by whether it is TAGGED: `changelog-section.sh` quotes
`CHANGELOG.md`, `rolling-changelog.sh` lists the commits since the channel's last publish. See
"Release notes reach six places", above, for the full table.

## iOS distribution via SideStore

There is **no paid Apple Developer account** in this setup. CI emits an *unsigned* `.ipa`;
**SideStore** re-signs it on-device with your free Apple ID (7-day refresh, handled by
SideStore).

Every channel publishes to a **GitHub Release**, which gives a stable, public, **direct-download**
URL — the only thing SideStore/AltStore can actually fetch. (Do **not** point a sideloader at the
`comical-ios-unsigned-ipa` *Actions artifact*: artifact downloads require a logged-in GitHub
session, so an unauthenticated fetch returns an HTML login page, which the sideloader reports as
`Encountered unknown tag html on line 1` / `isn't in the correct format`. Artifacts are also
double-zipped.)

### The four iOS channels (SideStore sources)

| Channel | Source URL (`…/releases/download/<tag>/apps.json`) | Trigger | Build | Bundle id |
|---------|-----------------------------------------------------|---------|-------|-----------|
| **release** (public) | `ios-release` | `v*` tag (`release.yml`) | clean Release, **no profiler** | `com.porksphere.comical` |
| **nightly** (following `main`) | `ios-nightly` | nightly on `main`, when it moved (`build-ios.yml`) | **profiling** (Release + on-device Hermes profiler) | `com.porksphere.comical` |
| **PR** (branch testing) | `ios-pr` | each open PR (`build-ios.yml`) | **profiling** (Release + on-device Hermes profiler) | `com.porksphere.comical` |
| **dev-client** (iterate over Metro) | `ios-devclient` | manual only (`build-ios-devclient.yml`) | Debug + `expo-dev-client` | `com.porksphere.comical` |

**All four share the production bundle id**, so exactly one is installed at a time — switch lanes by
picking a source/version in SideStore, and whatever you install replaces what was there. That is
deliberate for the dev-client too: coexistence and a shared data container are mutually exclusive on
iOS (the container is keyed by bundle id), and iterating over Metro against your real library beats
iterating against an empty one. See `apps/mobile/plugins/with-devclient-variant.js`.

Every nightly and PR build is a **profiling** build on purpose (the app is marked "Comical (profiling)"), so
any of them can be perf-tested on device without a special manual build; the clean **`ios-release`**
channel carries no profiler and is what a normal user subscribes to (see the
[README](../README.md#ios)).

### `ios-release` — the public channel (all tagged versions)

`release.yml` (on a `v*` tag) builds every binary, attaches them to an immutable `vX.Y.Z` Release,
then refreshes the `ios-release` source. Because each `vX.Y.Z` Release is immutable and keeps its own
IPA forever, this source lists the **full version history** and every entry stays installable — the
build passes the tag (minus `v`) as the version override so the IPA's `CFBundleShortVersionString` and
the manifest agree (AltStore rejects a mismatch). Produced by
`.github/scripts/refresh-ios-release-source.sh`, which enumerates every `v*` Release, newest-first —
stateless, so deleting a bad release self-heals the source on the next tag.

### `ios-nightly` — `main`, between releases

The nightly `main` build, as a source of its own:

> `https://github.com/porksphere/comical-app/releases/download/ios-nightly/apps.json`

It lists **one** version — whatever `main` last built, versioned `X.Y.Z.<N>` so every build outranks
the last — with the commits picked up since the previous nightly as its notes. A night where `main`
hasn't moved publishes nothing. For a build right now, dispatch **Build iOS** on `main`. Produced by
`.github/scripts/publish-ios-nightly-source.sh`.

### `ios-pr` — the rolling dev channel

`ios-pr` is an **aggregate** listing every open PR, so you add it **once** and every branch shows up
inside it — no adding a source per branch. Add it in SideStore/AltStore → Sources → +:

> `https://github.com/porksphere/comical-app/releases/download/ios-pr/apps.json`

The `ios-pr` app's version list is ordered **newest build first** (`PR #<N>: <title>`, sorted by
build/run number). SideStore/AltStore pick the installable "latest" by array order — not by comparing
version numbers — so whatever you built most recently is `versions[0]` and installs with one tap;
older builds sit below and are still selectable from SideStore's version list.

These are **Release** builds (carrying the profiler) — installable on-device to eyeball a PR's UI or
capture a real release-mode Hermes trace, but with no Metro dev menu. (An offline "dev build" from CI
isn't practical: Expo intentionally skips embedding JS in debug builds; use the dev-client channel
below for a live-Metro loop, or a local `expo run:ios --device` build — see [PROFILING.md](PROFILING.md).)

How the PR aggregate is produced (see `.github/workflows/build-ios.yml` +
`.github/scripts/refresh-ios-pr-source.sh`):

- Each PR build publishes its IPA to an `ios-pr-<N>` **prerelease** (just the IPA + a small
  `meta.json`). `main` is **not** in this aggregate — nothing publishes main builds.
- A concurrency-locked `refresh-dev-source` job then regenerates `ios-pr/apps.json` from scratch by
  enumerating the `ios-pr-<N>` releases — stateless, so opening/closing PRs converge without races.
- Closing/merging a PR deletes its `ios-pr-<N>` release; the next refresh drops it from the list.

Android needs no equivalent — its per-PR `android-pr-<N>` prerelease already exposes a direct,
stable APK download URL (there's no "source" concept to aggregate).

## Android distribution

Android has no source manifest to subscribe to, so a channel is just a Release whose APK sits at a
stable, public, unauthenticated URL:

| Channel | Download URL (`…/releases/download/<tag>/comical-android.apk`) | Refreshed by | For |
| --- | --- | --- | --- |
| **`android-release`** | `android-release` | `release.yml` (a `vX.Y.Z` release), via `.github/scripts/publish-android-channel.sh` | normal users — this is the README's download button |
| **`android-pr-<N>`** | `android-pr-<N>` | `build-android.yml` (each open PR) | testing a branch |

`android-release` also carries a `version.json` (`{commit, version, notes, publishedAt}`). The
in-app update check (`src/data/use-app-update.ts`) compares its `commit` against the running
build's — equality, not ordering, because `versionName` doesn't move between builds within a
release series.

## Desktop distribution

`release.yml` attaches the Windows installer, AppImage and `.deb` to each `vX.Y.Z` Release under
fixed names (`.github/scripts/collect-desktop-installers.sh`), then refreshes the rolling
**`desktop-release`** Release with the same three plus a `version.json`
(`.github/scripts/publish-desktop-channel.sh`). Its stable URLs are what the README links. PR builds
stop at the run artifacts. A `desktop-release` build checks that `version.json` the way Android
does (commit equality, in `src/data/use-app-update.ts`) for the notice and the notes. The Windows
installer and the AppImage also update themselves, through electron-updater and the `latest.yml` /
`latest-linux.yml` feeds published beside them; a `.deb` gets a link to the Release page instead.
See `apps/desktop/README.md` → "Updates".

The nightly `main` build goes to a rolling Release of its own, **`desktop-nightly`**
(`.github/scripts/publish-desktop-nightly.sh`), for following `main` between releases:

> `https://github.com/porksphere/comical-app/releases/tag/desktop-nightly`

Same three installers, same fixed names, and a `version.json` whose notes are the commits picked up
since the previous nightly. A night where `main` hasn't moved publishes nothing; for a build right
now, dispatch **Build desktop** on `main`. A nightly gets the same in-app notice and updates itself
the same way, from the feeds published beside its own installers — never from `desktop-release`.

### Dev-client builds — iterate on a device from any OS (incl. Windows)

Separate from the Release builds above: the **`Build iOS dev-client`** workflow
(`build-ios-devclient.yml`) builds a Debug + `expo-dev-client` shell — via the reusable workflow's
`configuration: Debug` + `dev_client: true` inputs. It carries the shared `com.porksphere.comical`
bundle id (the env-gated `with-devclient-variant` plugin, active only when `COMICAL_DEVCLIENT=1`),
so installing it *replaces* whatever Comical is on the device and inherits its data.

It publishes to the rolling **`ios-devclient`** source, on a **manual `workflow_dispatch` only**.
This is the shell for the Windows iterative loop: install it once, then drive it from
`bun run dev:device` (Metro over your LAN).

It is deliberately **not** built per PR, and not on a timer. The shell embeds no JS, so a pull
request's changes are invisible to it unless they are native — which almost none are; a per-PR build
spent most of a macOS runner hour producing a shell identical to the last one. Rebuild by hand after
a native change (a native module, a config plugin, an SDK bump, a `bun.lock` or submodule move) and
not otherwise. Dispatch from `main` where you can: the cache save steps are gated on the default
branch, so a run from a feature branch reads the cache but leaves nothing behind.

Android has the same shell: **`Build Android dev-client`** (`build-android-devclient.yml`) runs
the reusable Android build with `dev_client: true` (`assembleDebug`, the variant the dev launcher
is compiled into) and publishes `comical-devclient.apk` to the rolling **`android-devclient`**
Release, also on a manual dispatch only. It has the release APK's applicationId and debug-keystore
signature, so it installs over it and keeps its data. It reads main's caches and saves none.

It's the sanctioned Expo development-build flow — the JS loads from Metro (online), which is why it
works where an offline debug build can't. Full walkthrough: [PROFILING.md](PROFILING.md) →
"Iterative dev & profiling from Windows".

**What manual-only costs, and why it's still the right call.** ccache is keyed by build flavor
(`BUILD_FLAVOR` in `build-ios-reusable.yml`): SDK × configuration × dev-client, with Release left
implicit so the long-standing `device`/`sim` entries keep their names. A Debug build shares
essentially no object code with the Release lanes, so nothing else in the repo can warm this
flavor's entry — and only the default branch writes caches at all. Fixing the key is what took this
lane off its old ~30 minutes (it had been restoring a cache warmed exclusively by Release compiles
and missing on nearly everything). But GitHub evicts a cache entry after **seven days without
access**, and nothing here runs on a timer, so a dispatch following a quiet week still compiles cold;
only a second dispatch inside that week is quick. That's the accepted trade — the cost lands on
whoever wants a shell after a lull rather than on every PR. If it starts to bite, the fix is a
scheduled run on `main` often enough to stay inside the eviction window (twice weekly is plenty),
not a wider trigger.

Constraint: avoid entitlements a free Apple ID can't grant (push) for now. The one entitlement
the IPA carries is the App Group the app shares with its home-screen widgets, which a free account
can register; the packaging step ad-hoc signs it into the app and the widget extension, since a
signer reads what to register off the binary's signature (see `docs/WIDGETS.md` → "Rules for a change").
The widget extension is one more App ID out of the ten a free account may register in a week. A future TestFlight/App Store path can be added as an extra `eas.json` profile + signed
CI job without reworking the pipeline.

## Licence notices

The app ships other people's code, and their licences ask for their text to be kept with every
copy. It is kept in `apps/mobile/src/data/licenses/notices.json`: every package the bundles hold,
and every component in `apps/mobile/scripts/licenses/components.json`, each with its licence text.
The app shows it under Settings → About → Open-source licenses, and the desktop installer, the web
image and the site carry it as `third-party-licenses.txt`.

The file is generated and committed. Every production bundle, Metro's and the desktop shell's, is
checked against it as it is written, and stops if it holds a package the file does not list for
that platform or lists under another licence. When a build says so:

```sh
cd apps/mobile && bun run licenses
```

That builds each platform's bundle (a few minutes), reads what each one holds, and rewrites the
file. It writes nothing, and says why, when:

- **A package's licence is not one the app ships under** (`scripts/licenses/policy.js`). The app
  is distributed without its source, so only licences that ask for no more than their notice pass.
  This is a decision to make, not a list to extend: replace the package, or read its licence and
  record the review in `REVIEWED` there.
- **A package ships no licence file and names no author.** Add its copyright holder to
  `scripts/licenses/holders.json`.

What no bundler sees is listed by hand in `components.json`, each with its text beside it: the
libraries inside a package's prebuilt binary (Skia and what Skia is built with, QuickJS), the font,
the Material Symbols, and source adapted from another project. Code copied or adapted into the
repository gets an entry there and in `THIRD_PARTY_NOTICES.md`.

`bun run check:licenses` (CI) confirms the committed file is well formed, within the policy, and
in step with `components.json` and `embedded.json`, and that it covers the native harness (built
in the submodule, so the one bundle not checked as it is written) and every package the
autolinkers link.

### Rules

`src/data/licenses/notices.json` holds every package the bundles ship or the native builds link
and every hand-listed component, each with its licence text; Settings → About → Open-source licenses shows it. A
production bundle that holds a package the file does not list stops the build
(`scripts/licenses/metro.js`; the desktop shell's in `build-main.ts`), so a new or changed
dependency means `bun run licenses` in `apps/mobile` and committing the file. Rules:

- **A licence the generator refuses is the owner's decision.** The app ships without source, so
  the policy passes permissive licences only. Don't add to `ALLOWED` or `REVIEWED` in
  `scripts/licenses/policy.js` to get a build through.
- **Code copied or adapted from another project, and anything inside a prebuilt binary, is listed
  by hand**: an entry in `scripts/licenses/components.json` with its licence text beside it, and in
  `THIRD_PARTY_NOTICES.md`. No bundler sees either.
- **A library a native build links is named in `scripts/licenses/native.json`** with the entry
  that accounts for it: a pod CocoaPods fetches, a Maven artifact, a Swift package inside one of
  Expo's prebuilt frameworks. The Android release build (`scripts/licenses/android.gradle`) and
  the iOS build's step after `pod install` stop on one that is not. An installed package's own
  native code needs no line: the autolinkers name it and `bun run licenses` lists it.
- **`scripts/licenses/embedded.json` is written by `cli.js embedded`**, from the notices the
  Gradle build reads out of Google's Android libraries. Never by hand.
- **Never edit `notices.json` by hand.** `check:licenses` compares it with `components.json` and
  `embedded.json`, and the next `bun run licenses` rewrites it.

### What the native builds link

A native build links more than its bundle holds: the pods CocoaPods resolves on iOS, and Gradle's
release classpath on Android. They are of three kinds.

- **An installed package's own native code** (`expo-image`, `react-native-screens`). The two
  autolinkers name these, and `bun run licenses` lists each for the platform that links it,
  whether or not its JavaScript reached the bundle. The packages only a development build links
  are among them.
- **A library a package brings with it** (OkHttp, Glide, Folly, Hermes, AndroidX): somebody
  else's work, fetched by CocoaPods or Gradle. Each has an entry in `components.json`, and
  `scripts/licenses/native.json` says which entry accounts for which library. `pods` goes by pod
  name. `maven` goes by `group:artifact`, by group, or by `prefix.*` for a group and every group
  under it, the most exact winning. `swift` holds the Swift packages Expo's prebuilt frameworks
  were built with, read from each package's `spm.config.json`. The entry named can be a package,
  where the library is that package under another name (`com.facebook.react` is `react-native`).
- **Notices inside a library**, below.

Each build checks itself:

- **Android.** `plugins/with-licence-notices.js` applies `scripts/licenses/android.gradle` to the
  app. A release build lists what its classpath resolved to and stops on an artifact `native.json`
  does not name, a project whose package is not listed for Android, or a notice that is not kept.
  `./gradlew :app:checkLicenceNotices` runs that alone, with nothing compiled.
- **iOS.** `node scripts/licenses/cli.js linked ios ios/Podfile.lock`, a step of the iOS build
  after `pod install`. A pod installed from a package's folder, or from a podspec inside one (how
  a prebuilt module arrives), is that package, and a pod from one of the app's own modules is the
  app's. Every other pod has to be named in `native.json`: one from a spec repository, or from
  React Native's `third-party-podspecs`.

When one stops on a package, run `bun run licenses`. When it stops on anything else: find the
library's licence at the version linked, put its text under `scripts/licenses/components/`, add
its entry to `components.json` and its line to `native.json`, and then run it. A hand-kept entry
is not put to the policy, so read the licence first. The same decision applies to it as to a
package.

Two of those entries are not open-source licences. Google Play services (with the Install
Referrer and ODML libraries) is under the Android Software Development Kit License, and ML Kit
under Google's ML Kit terms. `expo-camera` brings ML Kit and the Play services it scans with,
`expo-application` the Install Referrer, and `expo-notifications` Firebase Messaging, whose own
code is Apache-2.0.

### Notices inside Android libraries

Google's Android libraries are closed binaries, and each carries the notices of the open-source
work inside it as `third_party_licenses.json` in its AAR. The Gradle task reads them out, and
`scripts/licenses/embedded.json` keeps them: a text that a longer one of the same name already
holds is dropped, and names whose texts say the same thing share one. Each name becomes an entry
of its own, its licence given as “See its notice”, or joins the entry of that name where the file
already has one.

A release build stops when a library carries a notice `embedded.json` does not hold, which a
version bump of those libraries can bring. The build has written what it read to
`android/app/build/licence-notices/embedded.json`, and CI uploads that folder as
`licence-notices-linked` when the build fails:

```sh
cd apps/mobile
node scripts/licenses/cli.js embedded android/app/build/licence-notices/embedded.json
bun run licenses
```

The first command rewrites `embedded.json` whole from what was read, so it also drops a notice
the libraries no longer carry.

## Crash monitoring

Crashes report to Sentry (org `comical`, project `comical-app`; SDK init in
`apps/mobile/src/lib/sentry.ts` / `_layout.tsx`).
