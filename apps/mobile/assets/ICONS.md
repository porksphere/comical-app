# App icon & logo assets

How the Comical logo and every derived icon are produced. There is **no build
script** — this is the manual recipe. `logo.svg` is the master; everything else
is derived from it by hand and must be kept in sync when the art changes. (The
one exception is the desktop set, which has a script: see "Desktop icons".)

## Source of truth

**`images/logo.svg`** — the master: an open book (graphite cover + curved white
pages under a halftone screen) with a translucent こ. The art is authored on
**transparent** and is designed to sit on near-black; the background is supplied
by whatever composites it (see the raster table below). It contains six drawn
elements and four defs:

| element | fill | notes |
|---------|------|-------|
| cover `<rect>` | `#cover` | rounded book cover, 2-stop `#4A4A4A → #181818` |
| left page `<path>` | `#leftPage` | radial, bright at the top-left corner |
| right page `<path>` | `#rightPage` | radial, bright at the top-right corner |
| left tone `<path>` | `#pageTone`, `opacity 0.42` | same `d` as the left page |
| right tone `<path>` | `#pageTone`, `opacity 0.42` | same `d` as the right page |
| こ `<path>` | flat `#111111`, `opacity 0.76` | see "The こ glyph" below |

Everything is authored in a **1024×1024** viewBox. Edit this file first; then
propagate to the derived files below.

The halftone is screened on by **re-drawing each page path** with the
`#pageTone` pattern rather than clipping a rect to it — same result, but it
keeps the file free of `<clipPath>`/`<use>`, which the more limited SVG
importers (notably Icon Composer) do not all support. Keep it that way. The
tone is texture only: if a renderer drops `<pattern>`, the pages fall back to
their clean radial gradients and nothing looks broken.

## The こ glyph (one-time, already done)

The こ is **not live text** — it's a static vector outline, so no CJK font is
needed to render the art. It was outlined **once** from **BIZ UDPMincho Bold**
(`BIZUDPMincho-Bold.ttf` 1.06, from google/fonts `ofl/bizudpmincho`; SIL Open
Font License 1.1, © 2022 The BIZ UDMincho Project Authors) with fontTools
(`getGlyphSet()` → `TransformPen` → `SVGPathPen`), placed in the 1024 space by
`x' = 0.24162·x + 312.035`, `y' = −0.24162·y + 655.650` (font units, 2048 to the
em). The resulting `<path d="M400.23…Z">` is pasted into `logo.svg` (and reused in
`ko-mark.svg`, `logo-mark.svg` and `comical-bridge.svg`). You only need to redo
this if you change the glyph, font, size, or position — otherwise leave the path
as-is.

Outline only from an openly licensed font. The first glyph came from a
commercial one that ships with the system and was redrawn for that reason; the
placement above is the one that laid the new glyph over the old.

## Derived files (keep in sync with logo.svg by hand)

Each is a straight subset of `logo.svg` — the `d`/`rect` geometry is copied
verbatim, so a change to a path in `logo.svg` is a mechanical copy-paste here.

- **`expo.icon/Assets/book-cover.svg`** — cover `<rect>` + `#cover` def only.
- **`expo.icon/Assets/book-pages.svg`** — both page paths + both tone paths +
  their three defs (`#leftPage`, `#rightPage`, `#pageTone`).
- **`expo.icon/Assets/ko-mark.svg`** — the こ path only.
- **`images/logo-mark.svg`** — **monochrome mask.** The left page `d` + right
  page `d` + こ `d` concatenated into one `<path fill="#FFFFFF"
  fill-rule="evenodd">`. Evenodd makes the こ knock out as holes. The cover rect
  and the halftone are intentionally excluded (silhouette = pages + glyph).
  Feeds the Android themed icon and iOS tinted/clear appearances.

### The iOS 26 layered icon (`expo.icon/icon.json`)

Icon Composer manifest. It references the three layer SVGs above (top→bottom:
`ko-mark`, `book-pages`, `book-cover`), with a neutral group shadow and
translucency. Expo consumes it via `ios.icon`.

**The background is the only thing that changes between appearances** — the
same three layers are used throughout. iOS is the only platform with a real
light/dark app-icon mechanism, so this split is iOS-only: the Android adaptive
background, `icon.png` and the favicon stay dark everywhere.

| appearance | background |
|------------|------------|
| Default / light | `solid extended-srgb:1,1,1,1` = **white** |
| Dark | `automatic-gradient extended-srgb:0.07843,…,1` = **`#141414`** |
| Clear / Tinted | system-derived, no fill of ours |

Encoded as a top-level `fill` plus a `fill-specializations` array of
`{ appearance, value }` entries — the schema says `fill` applies only "when
fill-specializations is not present", so **`light` is listed explicitly**
rather than left to fall through to `fill`, and `fill` is kept as the
matching white so either reading gives a white light icon. Validate edits
against Apple's schema (`icon-schema.json`, bundled in giginet/
apple-icon-composer-skill) rather than eyeballing them.

Light uses `solid` where dark uses `automatic-gradient` on purpose: an
automatic gradient *derives* its ramp from the base color, and what it derives
from pure white can't be previewed anywhere but macOS — so the light
appearance takes the deterministic fill and is exactly white. The mark
survives on white because the graphite cover frames it; the pages read as
light gray inside that frame rather than dissolving into the background.

Clear/Tinted are system-derived from the layers' luminance/alpha — the white
pages carry the silhouette and the dark こ knocks through it. `icon.json`
otherwise only changes if you add/remove/reorder layers — editing the SVGs'
contents needs no manifest change.

## Rasterized PNGs (regenerate when logo.svg changes)

All live in `images/`. Each is the master (or the mono mask) placed on a
background at a fixed **scale of the frame** and exported at a fixed size. Scale
= art size ÷ frame size; the art is centered.

| file | size | source | scale | background | mode |
|------|------|--------|-------|------------|------|
| `icon.png` | 1024 | logo.svg | 0.90 | gradient | RGB (opaque) |
| `favicon.png` | 196 | logo.svg | 0.94 | gradient | RGB (opaque) |
| `comical-logo.png` | 512 | logo.svg | 1.00 | none | RGBA |
| `splash-icon.png` | 512 | logo.svg | 1.00 | none | RGBA |
| `android-icon-background.png` | 1024 | — | — | gradient | RGB (opaque) |
| `android-icon-foreground.png` | 1024 | logo.svg | 0.72 | none | RGBA |
| `android-icon-monochrome.png` | 1024 | logo-mark.svg | 0.72 | none | RGBA |

- **Background gradient** (opaque tiles): linear **135°**, `#1C1C1C` (top-left) →
  `#000000` (bottom-right).
- **0.72** for the Android foreground/monochrome keeps the art inside the
  adaptive-icon safe zone (center ~66–72%).

### How to render

Any deterministic SVG→PNG rasterizer works; the art uses only rects, paths,
gradients, and one pattern. The last regeneration used **Playwright + Chromium**,
one page per row, with the SVG inlined as a `data:` URI inside a frame div:

```js
const page = await browser.newPage({
  viewport: { width: size, height: size },
  deviceScaleFactor: 1,
});
await page.setContent(`<style>
  html,body{margin:0;padding:0}
  #f{width:${size}px;height:${size}px;background:${bg};
     display:flex;align-items:center;justify-content:center;overflow:hidden}
  img{width:${art}px;height:${art}px;display:block}
</style><div id="f"><img src="${dataUri}"></div>`);
await page.screenshot({ path: out, omitBackground: !opaque });
```

Two things to get right:

- **Set the viewport, not a window size.** Chrome's older `--headless
  --window-size=N,N` screenshot path reserves ~87px of window chrome, so the
  page viewport comes back *shorter* than the image and a full-size element is
  clipped along the bottom edge — with a transparent band left behind. Anything
  that sets the viewport directly (Playwright, `--headless=new` + CDP
  `Emulation.setDeviceMetricsOverride`) avoids this. Verify a regenerated tile
  paints all `size` rows before trusting it.
- **Inline the SVG as a `data:` URI.** A `setContent` page has an opaque origin
  and cannot load `file://` subresources, and inlining keeps each SVG's gradient
  and pattern ids scoped to its own image.

The two 0.72 rows place the art at a whole **737** px (0.72 × 1024, rounded),
not 737.28: the other rows take their fractional size as it is.

`omitBackground: true` gives the RGBA rows a truly transparent frame; the opaque
rows paint the gradient on the frame div itself, so they save as RGB. Match each
file's exact size/mode from the table so nothing downstream (Expo config,
splash, web favicon) has to change.

## Desktop icons (`apps/desktop/assets/`)

Windows and Linux draw an icon exactly as given — no mask, no plate. `icon.png`
on a taskbar is therefore a black square with a small book in it, so the desktop
app carries its own pair: **the book alone, on transparent, cropped to its own
bounds** so it fills the frame (2% margin per side; the book is wider than tall,
so the bands above and below are simply empty).

| file | sizes | used for |
|------|-------|----------|
| `icon.ico` | 16, 20, 24, 32, 40, 48, 64, 256 | the Windows `.exe`, installer, window, taskbar and tray |
| `icon.png` | 512 | the Linux icon set, the tray off Windows, notifications |

Regenerate both with `bun run icons` in `apps/desktop` (`scripts/render-icons.ts`)
and commit the result. It reads `logo.svg` directly and measures the art's
bounding box itself, so a change to the master needs nothing but a re-run.

Every size in the `.ico` is rendered **from the vector at that size**, not
scaled down from a large bitmap — Windows picks the entry its display scaling
calls for (24px on a 100% taskbar, 16px in the tray) and resamples whatever is
missing, poorly. That is why the `.ico` is committed rather than left for
electron-builder to derive from a PNG.

macOS is deliberately not on this list: a dock icon is expected to be a tile,
so the Mac build keeps `icon.png`.

On a dark taskbar the graphite cover all but disappears and the white pages
carry the mark; on a light one the cover frames them. Both read — check both
when the art changes.

## The bridge mark (`images/comical-bridge.svg` → `.png`)

A **separate icon, not a derivative of the app icon** — the only asset here that
isn't. It stands for the synthetic cross-bridge "Comical" bridge
(`COMICAL_BRIDGE_ID` in `src/data/selected-bridge.ts`), which is a front door
listed alongside real bridges, and it is wired up as `COMICAL_ICON` — nothing
else uses it.

It exists because of where it renders: `BridgeThumbSize` is **28pt**, beside real
bridges' thumbnails, which are full-bleed square site logos. The full book at
28pt is mush — the page gradients, the halftone and the こ all collapse into a
gray smudge. So this is **just the こ**, taken from `logo.svg` (the same outlined
path, transformed only — never re-outlined), scaled so its longer side is 62% of
the frame and re-centered on its own bounding box (x 346.6–690.2, y 290.6–661.7
in the 1024 space, so centre 518.4,476.1 — not 512,512).

Two things it deliberately does differently from the app icon:

- **Full-bleed tile, light-on-dark.** `#2E2E2E → #141414` at 135° with an
  `#F5F5F5` glyph. A white tile would vanish into the light theme's `#ffffff`
  background while every neighbouring bridge shows a bounded square; dark-on-light
  keeps a defined edge on `#ffffff` **and** stays legible on the dark theme's
  `#000000`.
- **No baked-in corner radius.** The call sites clip it — `bridgeThumb`
  (borderRadius 8) in the Browse top bar, `optionThumb` (6) in the selector — the
  same way they clip remote thumbnails. Keep the art square.

No halftone: it's invisible at 28pt and only adds noise. Rasterize to
`comical-bridge.png` at **256** (RGB, opaque — it's a full-bleed tile), which
covers 28pt at 3x with room to spare. Same renderer as the table above.

The app logo still serves the larger surfaces — the 84pt splash mark and the
128pt "no bridges yet" onboarding both stay on `comical-logo.png`.

## The splash (native only)

There is **no JS-drawn splash**. `expo-splash-screen`'s config plugin generates
real native resources at prebuild — this repo is CNG, so `ios/` and `android/`
are gitignored and regenerated — from one block in `app.json`:

```json
["expo-splash-screen", {
  "backgroundColor": "#0B0B0B",
  "image": "./assets/images/splash-icon.png",
  "imageWidth": 160
}]
```

Keep `image`/`imageWidth` at the **top level**, not under `android`. The plugin
resolves each platform as `{...topLevel, ...platform}` (`getIosSplashConfig` /
`getAndroidSplashConfig`), so an android-only `image` leaves iOS with
`image: undefined` — a bare colored screen and no logo at all. That was the case
here until the splash became native-only and the omission started to show.

What it generates:

| | |
|---|---|
| iOS | `SplashScreen.storyboard` — one `imageView`, `scaleAspectFit`, centre-constrained, sized `imageWidth`; background from a `SplashScreenBackground` colorset. |
| Android | `Theme.App.SplashScreen` with `windowSplashScreenBackground` + `windowSplashScreenAnimatedIcon`, and `splashscreen_logo.png` at five densities on a 288dp canvas. |

**`imageWidth` sizes the whole PNG, not the visible art.** `splash-icon.png` is
the master on a transparent 512 square, and the book spans only **78.9% of its
width and 60.4% of its height** — so `imageWidth: 160` puts a **126×97pt** book
on screen. Multiply, don't eyeball. The previous `76` dated from when the native
splash was a brief stopgap behind a JS overlay; as the only splash it rendered a
60pt book that read as a speck.

Android caps how far this can usefully go: with no icon background color the
system shows the inner two-thirds of the 288dp icon canvas, so keep the art
inside **192dp**. At `imageWidth: 160` it is 126dp — comfortable. Verify a change
by running `npx expo prebuild --platform android` and measuring the generated
`drawable-mdpi/splashscreen_logo.png` (1px = 1dp there) rather than guessing.

### Releasing it

`src/components/splash-gate.tsx` is the only JS involved. It draws nothing — it
decides *when* the native splash goes, and how.

**How:** `SplashScreen.setOptions({ fade: true, duration: 400 })`, set at module
scope before any `hideAsync`. The animation is the platform's own — iOS runs a
`UIView.transition(.transitionCrossDissolve)`, Android a
`setOnExitAnimationListener` → `.animate().alpha(0)` — so it stays smooth even
while JS is busy with the first render. **iOS defaults to `fade: false`** (an
instant cut) and Android defaults it on, so the option exists mainly to fix iOS;
setting it explicitly keeps the two the same.

**When:** the persisted query cache has restored (`useIsRestoring`) **and** the
landing screen has content — `lib/splash-ready.ts`, set by the Browse screen off
the same `homeReady` its bridge crossfade uses. The restore alone is not enough:
it finishes long before the cross-bridge rails do, so the splash used to cut away
to an empty home that filled in a beat later. The wait is capped at 2.5s from the
restore, so a launch that never reaches Browse (a deep link, an offline start)
still ends.

Note that cover images are a further async layer this does not wait on — the
rails are laid out when the splash goes, but individual covers still stream in.

Delete the component and its `_layout.tsx` mount for stock behavior: the splash
then disappears the instant the first frame renders, empty screen and all.

## Colors that track the logo

Two backgrounds outside the icon set track the same near-black palette:

- `app.json` → `expo-splash-screen.backgroundColor` = `#0B0B0B` — the entire
  splash background on both platforms (see above).
- `app.json` → `android.adaptiveIcon.backgroundColor` = `#000000`.

`#208AEF` — the old blue logo's splash color — is now **fully retired**; a grep
for it should come back empty. It was never the app's accent: that is `#3478F6`
(`constants/theme.ts`, hardcoded alongside it in a dozen components). Its last
holdouts went two different ways, on purpose:

- The `error-boundary.tsx` retry button and the `dev-profiler.tsx` toggle → the
  real accent `#3478F6`. They are controls, and controls take the accent.
- `tintColor` in the four SideStore/AltStore source manifests under `.github/`
  (`build-ios.yml`, `build-ios-devclient.yml`, `refresh-ios-pr-source.sh`,
  `refresh-ios-release-source.sh`) → graphite `2E2E2E` (no `#` — that field
  wants a bare hex). That one themes the store listing *around the icon*, so it
  tracks the mark rather than the accent. Keep all four in sync.
