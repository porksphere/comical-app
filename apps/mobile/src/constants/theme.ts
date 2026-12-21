/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform, type ImageStyle, type ViewStyle } from 'react-native';

import { navModeFor, SidebarBreakpoint } from '@/constants/size-class';

export const Colors = {
  light: {
    text: '#000000',
    background: '#ffffff',
    // Modal/overlay-sheet surface — between `background` and `backgroundElement`
    // so rows/buttons drawn on it (which use `backgroundElement`) still stand
    // out, matching the dark theme's tiering (see its comment).
    backgroundPanel: '#F7F7F9',
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    /** A letter tile's fill. A wash rather than a step on the ladder above, because a tile is drawn
     *  ON those steps — a sidebar row's hover and selection, a menu's surface — and an opaque one
     *  disappears into whichever of them it happens to equal. */
    tileWash: 'rgba(0,0,0,0.06)',
    /**
     * The desktop chrome's glass: the floating sidebar (`glassPanel`), its edge, and a row's hover
     * and selection on it or on a capsule. Washes, because what is behind them shows through a
     * blur and an opaque step would hide it. A bar's capsule is a flat fill (`glassFill`), denser
     * than the panel's since it holds a title over whatever scrolls by, with a hairline
     * (`glassCapsuleEdge`) and a shadow that only seats it (`glassShadow`).
     */
    glassPanel: 'rgba(246,246,248,0.66)',
    glassFill: 'rgba(255,255,255,0.74)',
    glassCapsuleEdge: 'rgba(0,0,0,0.07)',
    glassShadow: 'rgba(0,0,0,0.06)',
    glassEdge: 'rgba(0,0,0,0.1)',
    glassHover: 'rgba(0,0,0,0.05)',
    glassSelected: 'rgba(0,0,0,0.09)',
    /** A hovered cover's ring: the text colour, let through. At full strength it ran into the
     *  white of a cover drawn on white and stood as a white box round it. */
    coverRing: 'rgba(0,0,0,0.3)',
    /**
     * The RAISED surface ladder — an overlay's panel and the rows on it.
     *
     * Separate from `backgroundPanel` because a floating surface has a different job from an inset
     * one: `backgroundPanel` sits INSIDE the page and only has to be told apart from it, while an
     * overlay sits OVER the page and has to read as a thing in front of it. The inset tiering was
     * doing neither well — on dark, #17181b on a #000000 page is about a 6% lift, so a menu's
     * boundary was very nearly invisible and it read as a hole rather than a card.
     *
     * The dark values are sampled from iOS's own raised sheet (page #1C1C1D, card #2C2C2D, divider
     * #404042): a 16-point lift, and pure neutral rather than the blue-leaning inset tokens. Light
     * goes the other way and lands on white, because a raised surface on a light page is lighter
     * than it — which on a white page means the shadow, not the fill, is what separates them.
     */
    overlaySurface: '#FFFFFF',
    overlayHover: '#F0F0F3',
    overlaySelected: '#E0E1E6',
    /** The panel's own edge. Stronger than `barHairline`, which divides two things already on the
     *  same plane; this one has to hold a white panel off a white page. */
    overlayHairline: '#D8D9DF',
    textSecondary: '#60646C',
    // Shared accent + chrome tokens (mirrored in `dark`). Used by cards, badges,
    // chips and the series action buttons so colors aren't re-hardcoded per file.
    // The unread part of the series page's Read capsule: `text` a little way toward the page.
    inkUnread: '#666666',
    accent: '#3478F6',
    // Lighter tint of `accent` for hovering a solid accent-filled surface (the
    // primary action button) — brightens toward white rather than dimming via
    // opacity, matching the neutral-surface hover treatment (`backgroundSelected`).
    accentHover: '#5A90FF',
    accentOn: '#ffffff',
    badgeInfo: '#2563eb',
    badgeWarn: '#ca8a04',
    badgeSuccess: '#16a34a',
    badgeNew: '#f59e0b',
    badgeNewOn: '#111111',
    hairline: 'rgba(0,0,0,0.12)',
    // THE divider for both bars — the top bars' bottom edge and the bottom nav
    // bar's top one (see `barHairline` on dark for why it's its own token rather
    // than the generic `hairline`). `tabIconActive`/`Inactive` are the bottom
    // bar's selected/unselected icon tints.
    barHairline: '#E0E1E6',
    tabIconActive: '#000000',
    tabIconInactive: '#8E8E93',
    // Chips are tinted fills, the way iOS draws its tokens: a plain chip on the system's
    // translucent grey fill, an accented one on its own colour, faint, with no outline.
    chipBg: 'rgba(118,118,128,0.12)',
    chipFill: 'rgba(34,87,199,0.12)',
    chipText: '#2257C7',
    // A CG set's prints: the paper their pictures sit in, and the hairline that keeps a white print off
    // a white page (on black the paper holds its own edge).
    coverPaper: '#FBFAF7',
    coverPaperEdge: 'rgba(0,0,0,0.12)',
    // Destructive actions/errors (uninstall, remove registry, save failures) —
    // was hardcoded per-callsite as '#E5484D'; centralized here so it reads from
    // the theme like every other color and stays in sync across screens.
    danger: '#E5484D',
    dangerOn: '#ffffff',
  },
  dark: {
    text: '#ffffff',
    // Pure black, deliberately — NOT the reference site's `body { background:
    // #0f0f0f }`, which this used to mirror. The two aren't really solving the
    // same problem: a slightly-off-black keeps a browser page from looking
    // starker than the rest of the web, whereas this is a phone app on an OLED
    // panel, where pure black is what the platform's own dark surfaces do and
    // where #0f0f0f is a lit grey next to them. It also puts the bar divider
    // back on the footing it was sampled at (see `barHairline`).
    background: '#000000',
    // Modal/overlay-sheet surface. Reference uses a 3-tier scheme here —
    // `#filter-overlay-panel { background: #161618 }` vs. `button.ms-trigger
    // { background: #1c1c1e }` for the rows/buttons drawn on it — closer
    // together than `background`→`backgroundElement`'s jump, which is why
    // reusing either of those for the sheet either mismatched the page (this
    // token) or swallowed the rows' contrast (`backgroundElement`, below).
    backgroundPanel: '#17181b',
    backgroundElement: '#212225',
    backgroundSelected: '#2E3135',
    tileWash: 'rgba(255,255,255,0.12)',
    glassPanel: 'rgba(28,28,30,0.5)',
    glassFill: 'rgba(30,30,33,0.62)',
    glassCapsuleEdge: 'rgba(255,255,255,0.08)',
    glassShadow: 'rgba(0,0,0,0.25)',
    glassEdge: 'rgba(255,255,255,0.14)',
    glassHover: 'rgba(255,255,255,0.08)',
    glassSelected: 'rgba(255,255,255,0.16)',
    coverRing: 'rgba(255,255,255,0.42)',
    // The raised ladder — see `light.overlaySurface` for what these are and where they come from.
    // #2C2C2D is iOS's own raised card and #404042 its divider; the two steps between them are the
    // row's hover and selection, which an iOS settings list has no need for and a menu does.
    overlaySurface: '#2C2C2D',
    overlayHover: '#3A3A3C',
    overlaySelected: '#47474A',
    overlayHairline: '#404042',
    textSecondary: '#B0B4BA',
    inkUnread: '#999999',
    accent: '#3478F6',
    accentHover: '#5A90FF',
    accentOn: '#ffffff',
    badgeInfo: '#2563eb',
    badgeWarn: '#ca8a04',
    badgeSuccess: '#16a34a',
    badgeNew: '#f59e0b',
    badgeNewOn: '#111111',
    hairline: 'rgba(128,128,128,0.25)',
    // THE divider for both bars — the top bars' bottom edge and the bottom nav
    // bar's top one. Its own token, and a step BRIGHTER than the generic
    // `hairline` (which lands at ~rgb(43,43,43) over this background) and than
    // the old bottom-bar border (#242427): the bars are painted `background`,
    // exactly the colour of the page they sit on, so this line is the only thing
    // that marks one off at all, and what reads as a subtle edge on a card is
    // nearly invisible as the sole boundary of a whole bar.
    //
    // The value is sampled, not picked: rgb(49,52,54) off the bar divider in a
    // reference screenshot. That app draws it over pure black — and so, now, do
    // we (see `background`), so it clears its background by the same ~50 here as
    // it does there rather than the ~37 it managed over the old #0f0f0f.
    // Active icon is pure white, inactive the iOS system gray (reads on both themes).
    barHairline: '#313436',
    tabIconActive: '#ffffff',
    tabIconInactive: '#8E8E93',
    chipBg: 'rgba(118,118,128,0.24)',
    chipFill: 'rgba(138,180,248,0.16)',
    chipText: '#8ab4f8',
    coverPaper: '#F2F0EC',
    coverPaperEdge: 'rgba(0,0,0,0)',
    danger: '#E5484D',
    dangerOn: '#ffffff',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** What `useTheme` hands out: `Colors` for the scheme, or on Android the same tokens drawn from the
 *  Material palette (constants/material). */
export type Palette = { readonly [K in ThemeColor]: string };

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

/**
 * iOS's continuous corner curve — the superellipse Apple draws instead of a circular arc, so a
 * corner leaves the straight edge gradually rather than at a tangent.
 *
 * **iOS gets the real thing; web gets the closest CSS has; Android gets nothing.** `borderCurve`
 * sets `CALayer.cornerCurve`, so on iOS this is Apple's own curve — a circular arc spliced to
 * Bezier segments that ramp curvature up from the straight edge. It isn't in Android's view config,
 * so there it is ignored.
 *
 * The web value is NOT that shape. `squircle` is `superellipse(2)`, a true superellipse of exponent
 * 4, and Apple's corner is not a superellipse at all — the arc-to-edge transition differs, which is
 * the part that reads as iOS softness. Nothing available on the web is exact (the clip-path
 * libraries draw Figma's construction, also not Apple's, and clip borders and shadows besides), so
 * this is the closest analogue rather than a match.
 *
 * `cornerShape` is not a React Native style prop, and doesn't need to be: react-native-web's style
 * compiler hyphenates any key it doesn't recognise straight into CSS, so this reaches the DOM as
 * `corner-shape: squircle`. That is a real property in Chromium 139+; Safari and Firefox drop the
 * declaration and keep the ordinary round corner, which is the whole fallback story — there is
 * nothing to detect and nothing to polyfill. Unlike the SVG-clip-path trick usually used for those
 * browsers, it also shapes borders and shadows rather than clipping them, which our popover's
 * hairline and shadow both need.
 *
 * Pair it with a radius that already reads as rounded, and expect it to read SQUARER than the same
 * radius does circular: the curve keeps more of the corner (measured at 3x, a 16pt corner loses 26
 * device-px of area against a circular corner's 65). The effect scales with the radius squared, so
 * it is worth having on a panel and nearly invisible on an 8pt row highlight.
 */
export const ContinuousCorner = Platform.select({
  ios: { borderCurve: 'continuous' },
  web: { cornerShape: 'squircle' },
  default: {},
}) as ViewStyle & ImageStyle;

/** The plain arc, for a tile that is a circle: the continuous curve at half a tile's side is a
 *  rounded square, which is what stood in the round end of the desktop's glass capsules. */
export const CircularCorner = Platform.select({
  ios: { borderCurve: 'circular' },
  web: { cornerShape: 'round' },
  default: {},
}) as ViewStyle & ImageStyle;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

// Bottom padding a scrolling screen reserves so its last content clears the tab bar, on top of
// `insets.bottom`. Android and web draw their own absolute overlay bar (app-tabs.tsx) that the
// screen's insets know nothing about, so this is roughly its height there. iOS has the system bar
// (app-tabs.ios.tsx): each tab's safe area already includes it — and is zero where UIKit has moved
// the bar to the side — so a screen inside a tab reserves nothing beyond its insets. A ROOT
// overlay's insets know nothing of the iOS bar: it reads `useTabBarClearance` instead.
// Android's is Material's navigation bar (`MATERIAL_BAR_HEIGHT` in components/material-nav).
export const BottomTabInset = Platform.select({ ios: 0, android: 64, default: 48 });
/**
 * Breathing room between a top bar and the first content beneath it — added ON TOP of the bar's own
 * height (which only gets content *clear* of the bar, flush against it).
 *
 * EVERY screen with a top bar derives its content's top padding from this: the pushed screens
 * (series, settings, registries, …) and the three grids (Browse, Search, Library) alike. They used to
 * disagree — the grids sat at Spacing.three, the pushed screens at Spacing.four, and the series page
 * at zero — so content started at a different height depending on where you were.
 *
 * The gap belongs to the SCROLL CONTENT, not to a header block inside it. The Library used to pay it
 * via its controls' own `paddingTop`, which is the trap here: a screen paying for it twice (once here,
 * once in a header) ends up double-padded. If a screen looks too low, check its header isn't adding a
 * leading pad of its own.
 */
export const BarContentGap = Spacing.four;
/** Max width of the series-detail reading column (cover + metadata). */
export const MaxContentWidth = 800;
/** Max width of the top-level views (browse grid, library, settings, …),
 *  centred on wider viewports. Mirrors the reference's `body { max-width:
 *  1200px; margin: … auto }` so the whole app reads at one width. Tweak here to
 *  resize every top-level view at once. */
export const MaxTopLevelWidth = 1200;
/**
 * The screen-edge gutter for the top-level CARD surfaces — the Browse feed (rails, headings, grid
 * rows), the results grids, Library, Search. Every one of these must pad by the SAME value or their
 * content edges visibly disagree on one screen, so it lives here. Between the original Spacing.four
 * (24, too roomy) and the briefly-tried 12 (too flush): cards reach close to the screen edge while
 * keeping a real margin.
 */
export const TopLevelGutter = Spacing.three;
/**
 * How far a top-level view is inset on EACH side to centre it within `MaxTopLevelWidth` — WEB ONLY. On
 * native (iOS/Android) a phone or tablet fills its own screen; there's no desktop margin to reclaim, so
 * capping the content to 1200 there just leaves a weird border (most visible on an iPad). Native returns
 * 0 (full device width). Callers add their own edge gutter on top of this (`TopLevelGutter` for the
 * card surfaces).
 *
 * Takes the CONTENT width (`useContentWidth()`), not the window's: the sidebar is already subtracted
 * there, so subtracting it again here would double-count it and pull every top-level view 120pt left
 * of centre. */
export const topLevelCenterInset = (width: number): number =>
  Platform.OS === 'web' ? Math.max(0, (width - MaxTopLevelWidth) / 2) : 0;

/**
 * The side navigation, on viewports wide enough for it.
 *
 * Which nav a width gets — the bottom bar, the forced-collapsed rail, or the labelled sidebar — is
 * `navModeFor` in `constants/size-class`, which also owns `SidebarBreakpoint` (`MaxTopLevelWidth -
 * 160`; that module can't import this one, so the number is spelled out there and re-exported here).
 */
export { SidebarBreakpoint };
/** The rail's DEFAULT width. The live value is a preference — see `use-sidebar-width`. */
export const SidebarWidth = 240;

/**
 * How far the left nav insets content at this width — 0 when the sidebar isn't showing.
 *
 * A pure function of width, because the sidebar's presence really is derived from the viewport and
 * nothing else. Where it applies is a separate question and NOT derivable from width — only the tab
 * screens sit inside the padded slot, while search, results, series and the settings stack cover the
 * rail — so exactly one caller subtracts this (`app-tabs`, feeding `ContentWidthProvider`) and every
 * layout consumer reads the answer from `useContentWidth()`. Subtracting it a second time anywhere
 * downstream double-counts the rail.
 *
 * NOT web-gated, unlike `topLevelCenterInset`: a landscape iPad is exactly the case the sidebar is
 * for, and the padding has to apply there even though native content isn't width-capped.
 *
 * `railWidth` is a parameter, not a read of the store, so this stays a pure function of its inputs —
 * and so the BREAKPOINT never depends on it. Deriving "is the rail showing" from a width the user
 * can drag would let a resize flip the layout out from under them.
 */
export const navInsetFor = (width: number, railWidth: number = SidebarWidth): number =>
  navModeFor(width, Platform.OS === 'web') === 'bar' ? 0 : railWidth;
/** Standard height of a tappable row — the filter bar's own controls
 *  (`CONTROL_HEIGHT` in filter-types.ts) and every selectable list row inside
 *  an overlay (genre/tag checkboxes, bridge/page picker rows, …), so a row
 *  reads the same size whether it's on the bar or in a dropdown beneath it. */
export const RowHeight = 44;
/** Breathing room above and below a `RowHeight` control sitting on a bar. Below
 *  this the 44pt chips/buttons read as squashed against the bar's edges. */
export const BarVerticalPad = Spacing.two;
/** Content height (below the safe-area top inset) of the sticky top bars — the
 *  browse bridge/page bar, the series detail bar, and the search bar — so they
 *  read as one bar across views. Mirrors the reference's shared `--topbar-height`.
 *
 *  DERIVED, not a magic number: a bar is exactly a `RowHeight` control plus
 *  `BarVerticalPad` above and below it. That's what makes the Search screen's top
 *  bar and the filter bar directly beneath it the same height *by construction* —
 *  the filter bar holds the same 44pt controls, so any other value would leave the
 *  two bars visibly mismatched (and a shorter bar squashes the chips). Change the
 *  padding or the row height and every bar in the app tracks it together. */
export const TopBarHeight = RowHeight + BarVerticalPad * 2;
/** Taller top-bar height used on desktop (≥768px) only. Must stay >= TopBarHeight
 *  so the same "control + padding" floor holds on desktop too. */
export const DesktopTopBarHeight = 64;

// ─── Settings screens ────────────────────────────────────────────────────────────
// The three numbers every settings screen is built from. They live here, with the other layout
// tokens, rather than in the components that happen to use them — a screen shouldn't have to import
// a React component module just to read a measurement.

/**
 * The horizontal gutter every settings screen pads its scroll content by: the space between the
 * screen's edge and a settings card. Rows live INSIDE a card (`SettingsSection`), so their
 * background, press highlight and swipe-revealed pane reach the card's edge, never the screen's.
 * Anything in a section that isn't a row (save buttons, field editors, chips) simply keeps the
 * gutter it inherits.
 *
 * `useSettingsScrollPadding` is what keeps every settings screen padding by the same amount, so a
 * floating control pinned at the gutter (an add FAB, the select pill bar) lines up with the cards.
 */
export const SettingsGutter = Spacing.four;

/**
 * A settings card's horizontal inset: the distance from the card's edge to its rows' text, and the
 * amount a section's header and footer indent to line up with it. The inset divider between rows
 * starts here too.
 */
export const SettingsCardInset = Spacing.three;

/**
 * The colours a settings category's tile takes, under a white glyph: Apple's system palette, as
 * the system's Settings rows wear it. The same in either scheme, as there: a category is known by
 * its colour.
 */
export const SettingsTint = {
  red: '#FF3B30',
  orange: '#FF9500',
  green: '#34C759',
  mint: '#00C7BE',
  teal: '#30B0C7',
  cyan: '#32ADE6',
  blue: '#007AFF',
  indigo: '#5856D6',
  purple: '#AF52DE',
  pink: '#FF2D55',
  gray: '#8E8E93',
} as const;

/** Corner radius of a settings card. Uniform — a per-corner radius crashes Fabric on Android. */
export const SettingsCardRadius = 20;

/**
 * The height of EVERY settings row, on every settings screen. Fixed, not a minimum: descriptions are
 * clamped to one line (see `SettingsRow`) precisely so a row can't outgrow its neighbours. Before
 * this, height depended on whether a description happened to wrap — the landing's rows ran 82px, a
 * registry row (a wrapping URL) 70px, and a bridge row with no status line only 44px, so no two lists
 * lined up.
 *
 * Deliberately roomier than the two lines of text strictly need: at a snug 52 the list read as
 * cramped, and a label-over-description row wants air around it. This is the one number to turn to
 * retune the density of every settings screen at once.
 *
 * Android's is taller: its rows set Material's 16 and 14sp type (`settingsText`), which two lines of
 * fill a 56dp row edge to edge.
 */
export const SettingsRowHeight = Platform.OS === 'android' ? 64 : 56;

/**
 * Gap between a settings screen's top bar and its first card. A card flush under the bar reads as
 * part of it, so the first group gets the same air a section header would give it.
 */
export const SettingsTopGap = Spacing.three;

/**
 * The `paddingTop` for a scrolling list whose rows carry their OWN vertical padding (History, settings,
 * …): begin FLUSH under the top bar, so the first ROW starts at the bar's bottom edge and the row's own
 * padding is all the separation. This avoids the recurring papercut of ALSO adding `BarContentGap` on
 * top, which double-pads and pushes the first item too far down. Pass a deliberate `gap` only where the
 * first thing under the bar is artwork that wants air.
 *
 *   paddingTop: listPaddingTop(headerHeight)              // first row flush under the bar
 *   paddingTop: listPaddingTop(headerHeight, BarContentGap)  // … with a deliberate gap
 */
export const listPaddingTop = (headerHeight: number, gap = 0): number => headerHeight + gap;
