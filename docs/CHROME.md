# Chrome: bars, tabs, menus and settings screens

What draws the app's bars, menus, sheets and settings on each platform, and what was tried
before each of them. Read it before changing any of them. Paths are under `apps/mobile/src`
unless they say otherwise.

## Bottom nav: the system bar on iOS, a custom-rendered bar on Android and web

`apps/mobile/src/components/app-tabs.ios.tsx` is the iOS shell: `NativeTabs`
(`expo-router/native-tabs`) over the real `UITabBarController`, so UIKit itself moves the
bar to the side as a symbol-only column on a regular-width resizable scene and to a sidebar on iPad.
That is the whole reason it exists — a custom bar can only imitate that adaptation. The bar never
minimizes (`minimizeBehavior="never"`), as in most of Apple's own apps: iOS 26's `onScrollDown`
collapsed it to the selected item and re-expanded it only at the very top or on a tap, which is
UIKit's design (react-native-screens #3954), not a list bug — the earlier native shell chased
mid-scroll re-expansion for days and reverted, so don't. The scroll view the bar follows (for the
status bar's tap-to-top) is registered by
`ScreenScrollMarker` (react-native-screens' `ScrollViewMarker`, keyed with the list
it wraps) around each tab ROOT screen's list, under `TabRootScrollContext` from the tab's stack —
never a pushed page's: the registration is a hand-off to UIKit nothing takes back. That part
reaches the TAB screen only, never the stack screen holding the navigation bar. That screen is
told by the local module `apps/mobile/modules/content-scroll-view`
(`UIViewController.setContentScrollView`), because a list under wrappers goes unfound by UIKit and
the bar never slides away from it. So EVERY screen's main list goes through `ScreenScrollMarker`,
pushed pages and the series details included, or that screen's bar stays put; a page that is one
ScrollView uses `ScreenScrollView`. The reader takes no marker: its bar never slides. The screen also
finds the list by a walk of its own, each first subview down from it, to put its iOS 26
scroll-edge effect on the list. Every bar but the reader's has the system's frosted material
(`useBarMaterial` in `lib/native-bar.ts`, in each stack's `screenOptions`): UIKit never once
switched these bars from a bare scroll-edge appearance to the frosted standard one, with or without
the list handed to it, so there is no "bare until scrolled" to be had natively. The tab roots and
the pushed pages make their own (`components/bar-scrolled.tsx`): each stack's `screenLayout`
provides a screen's `scrolled`, the content-scroll-view anchor under the screen's list reports it
natively (a few points past the top, crossings only; `ScreenScrollMarker` for a React Native
list, the settings form for its SwiftUI one), and `TopBar` sets the material as an option on a
pushed page and `NativeTabHeader` on a tab root — `none` over the top of the page, the material
once content is under the bar, switched only as the list comes back UP on iOS 27 (scrolling down,
the bar is sliding away: a material switched then popped in and faded out with the slide) — with
`nav-bar-fade` crossfading the switch, as on the series page. The system's soft scroll edge
is hidden on those screens (`HIDDEN_TOP_EDGE`): UIKit fades it in behind the bar's buttons as
content slides under, a half-backed bar for the first points, and cuts it the instant the list is
back at the top. A pushed page's title is a custom title view (`barTitleStyle`), centred by UIKit,
where a plain-text title sat at the leading edge; a text title is also what UIKit registers with
that edge, which drew it behind the title. The tabs' bars are Photos' tab bars: UIKit's
large title on the bar's own row at the leading edge, in its `inline` display mode (the local
module `modules/nav-bar-large-title`, since react-native-screens sets only `always`, a row of its
own under the items that collapses into the inline title on scroll), never collapsing; the items
at the trailing edge; bare over the top of the page (a transparent large-title background, the
bar's scroll-edge appearance) and the material once content is under it, switched as a pushed
page's is (above), not by UIKit's scroll-edge appearance against the standard one, which came on
the moment the list left the top, on the way down too; and the whole bar, title and
material, sliding away on a scroll down and back on a scroll up (`NativeTabHeader`). The system
soft edge is hidden there; the material is the backing. The content pads by the bar's resting
extent as before (`bar-extent`), the title's row included. The series details' bar: bare over the
strip, the series' title a custom title view always in the bar that fades in, centred, with the
scroll as the page's own title (the tabs' heading metrics) goes under it (never an option: UIKit
draws a blank or whitespace text title as quotation marks, and where the back button sits in the
Duo's vertical bar an untitled bar collapses to no height), and the material switched as an option
once that title is past, on the way back up only, crossfaded by the local module
`modules/nav-bar-fade` (`components/series/details-native-bar.tsx`); its bar keeps the list's
edge hidden (`'bar'` in `bar-scrolled`). The folded iPhone Duo's bar takes the material like any
other: the gap above it (FB24859353) is gone on the current iOS, checked on a device. The soft
edge stays on under the material, which hides it while the bar is there; it backs the status bar
once the bar has slid away. Nothing
may be laid in ahead of the list there. Liquid Glass bars tint from the
WINDOW's interface style, not from the content, so `ThemeSchemeProvider` mirrors the theme
preference into `Appearance.setColorScheme` on iOS — without that a dark theme sits over a light
window and the bar glares white. It is
the one place SF Symbols are used instead of lucide, because the system bar draws its own items. Its
triggers are named by ROUTE (`(home)`, `library`, …); the custom shell's `TABS` table keys by tab name
(`browse`, …), and `app-tabs.ios.tsx` maps between the two for scroll-to-top. There are four tabs,
Browse, Library, Recent and Settings, and the system's search tab (`role="search"`, route `find`:
a tab directory named `search` would capture every push of the root `/search` from inside the
tabs). It is Apple's STANDARD search tab, the App Store's and TV's (WWDC26's "Search" session): a
landing page under a large "Search" with the field stacked under it at the top, the keyboard only
on a tap (`disableAutomaticSearchActivation`, which on iOS 27 also keeps the tab in the bar with
the others). The prominent kind, apart at the bar's end with the keyboard up as it opens, was the
first cut, and under it the tab's inline large title collapsed on scroll. Its large title is the
tabs' `inline` one, on the bar's own row beside the items, as the App Store's is, with the field
stacked under the bar; the standard one (`always`), on a row of its own under the items and
collapsing into the bar on scroll, stood under the bar where no other tab's does. Its list is the one the system insets by the
bars (`systemInsets`), as a native app's is: a title shrinking with the finger follows it only over
such a list, and padded for its bar by hand, as every other list here is, it snapped between its
sizes and the list jumped with the bar. While the field is in use the bar goes where its items
stand in a side column (the folded Duo, a phone on its side), the system's default
(`hidesNavigationBarDuringPresentation`), since the column stays when the bar goes; where the bar
runs along the top (`useMenuLeads`) it stays, with a small "Search" in it, since gone it took the
source, filters and sort with it and no scroll brings it back during a search. A row of
the source, filters and sort under the field, where Music puts its scope bar, was built and taken
out: the bar's own items were the better controls. Kept instead, the bar was a row with nothing in
it beside a side column, and one lone button over the field in portrait. Its title is the large
title set apart from the small one (iOS 26's `largeTitle`, the small `title` nil but for the
small "Search" of a kept bar, through `nav-bar-large-title`; `NativeTabHeader`'s `barTitle`): since iOS 26 a large title scrolls
with the content, and with the bar kept through a search the small title stood in the bar over the
large one still in the list. That tab is the
Search screen's `tab` mode: it starts on every bridge, a menu in the bar picks one source (and its
filters), and before anything is typed, on whichever source, it shows the sources as cards, that one outlined (`SearchSources` over
`SourceCards`), the way Music opens its search on categories: Everything and then each source, two
across a phone, each card tinted from its source's picture (`lib/source-tint`): the hue of its commonest
strong colour (the cover glow's `accent`, counted pixel by pixel over the reader's small copy,
`accentFromPixels`), at one lightness and a capped saturation for every card, and the plain surface
for a picture with no colour to speak of. Mixing a tone into the page kept the picture's lightness,
so a white icon's card came out a washed grey and a dark one's was lost on the page; and the glow's
tones are band averages, in which a mark on a plain ground averaged away to grey. The desktop's shell field shows the same cards, compact and three across, in a panel under it
while it is focused with nothing typed (`SourcePanel` in `sidebar-search.tsx`): Everything hands
focus back, since the field already searches everything, and any other opens that bridge's own
search in the pane through an `open` search intent, leaving Browse on its bridge. The first letter
takes the panel away, so it never covers a tab the field is narrowing. That menu is Browse's
kind (`useSearchSourceMenu` through `NavBarLeadingMenu`): the picked source's circle as the button
and each source's tile on its row, set in place; in the header config it went stale and doubled. Its list's bottom
inset follows the keyboard (`keyboardInsets`). It is where iOS finds things: Browse has no search button, and
Library's and Recent's magnifiers only narrow what the tab shows (`NativeTabHeader`'s filter; a
pull-down field under the title was tried and fought the `inline` title). The Search screen, every mode, matches your library almost as you
type and asks the sources once typing pauses (`SOURCES_DELAY_MS`, two letters at least) or at
once on submit; beside the desktop's shell field the sources wait for Enter, since typing there
narrows the tab under it. Per-tab safe-area
insets already include the system bar, so `BottomTabInset` is 0 on iOS and `useHideTabBarOnScroll`
leaves `tabBarProgress` at 0 there; a ROOT overlay (toast, request pill, card context menu) pads by
`RootTabBarInset` instead, since the root provider's insets don't know about the bar. The bar has no
testIDs, so the Maestro `tab.<name>` taps are Android/web only.

The TOP bar follows the same split (`apps/mobile/src/hooks/use-native-header.ts`, `NATIVE_HEADER`):
on iOS each tab directory is its own native Stack (`components/tab-stack.ios.tsx`; a plain `Slot`
elsewhere), so the tab screen gets a UINavigationBar INSIDE the UITabBarController — which is
what lets UIKit carry its toolbar items into the side column together with the tabs. Those screens
render `Stack.Title` / `Stack.Toolbar` / `Stack.SearchBar` items instead of `TabTitleBar`. Every
pushed settings-reachable screen (categories, bridges, registries, downloads, …) is registered
with `useSettingsScreen()` (`lib/native-bar.ts`) so it takes the system bar; its `TopBar` then IS
that bar on iOS — it retitles it and renders the structured `actions` as trailing
`Stack.Toolbar.Button`s (an SF Symbol, or the Select / Done words from `useSelectToggle`),
and draws the custom overlay with the same actions as lucide buttons elsewhere. The system bar
draws its own items, so its `Stack.Toolbar.Button`/`MenuAction` icons are SF Symbols too, and it
has no testIDs either: `screen-title.*`, `*.search-icon`, `browse.bridge-selector`,
`library.collection-selector` are Android/web only. Content pads by `useTopChromeHeight()` (the
native bar's height on iOS, status bar + custom overlay elsewhere), so a screen swaps bars without
relayout. Web keeps the custom `TopBar`/`TabTitleBar` overlay, and so do Android's Browse and
pushed pages; Android's other tabs take Material's own bar (below, under Android).

The iOS status bar belongs to the view controllers (`UIViewControllerBasedStatusBarAppearance` in
app.json): a build against the iOS 27 SDK ignores the app-wide calls React Native's `StatusBar`
makes, so never mount it (or expo-status-bar's) on iOS — under this appearance it reports an
error on every update. A screen sets its glyphs or hides the bar with `ScreenStatusBar`
(`lib/status-bar.tsx`), which on iOS asks the ROOT stack's screens to carry it, since iOS asks
the root stack and react-native-screens looks no further than the tab bar controller or a modal
that is not full screen. Elsewhere it is expo-status-bar's.

What goes IN the iOS bar follows Apple's tiering, not the custom bar's row. The bar holds the
tab's large title, its menu and its filter (`NativeTabHeader`, above). The BAR slides away
as the content scrolls down and back as it scrolls up: iOS 27's bar
minimization, the way Settings' own pages behave, asked for on every tab and pushed bar
`SLIDE_AWAY_BAR` in `lib/native-bar.ts`, react-native-screens' header config through
expo-router's `unstable_nativeProps`). The props come with react-native-screens 5.0, on its BETA
here (`5.0.0-beta.2`, npm's `next`) until it ships stable, and so do the tsconfig line pointing its `reanimated` types at the folder
its build writes them to and the `metro.config.js` redirect that sends web to its TurboModule
stub (without it web crashes at load). The reader's bar never slides (`never`): it follows the chrome. The title names the view on Browse ("<bridge> <page>") and
Library ("<view> <kind>", the kind only while the view holds more than one), and is the tab's
name elsewhere; on every tab it is also the NSFW hold target, because the bars hold only SYSTEM
items and a `UIBarButtonItem` has no long-press of its own (holding one opens its menu): the
title is UIKit's text, so the local module `modules/nav-bar-hold` reads the bar's touches on its
label and reports the press and its end to the same ramped hold (`useHoldAction`). Each has ONE
`Stack.Toolbar.Menu`, leading the title where the bar runs along the top, where Android's and web's
selector sits (`useMenuLeads`: UIKit's `verticalBarEdge` through the local module
`modules/vertical-bar-edge`, the window's shape before iOS 27.1), and elsewhere (a phone on its side, the Duo folded or open, all of
which lay the bar out as a side column) among the trailing items: Browse's alone, the Library's
in one group with the arranging `⋯` menu, what the tab shows and how it is arranged,
flat — inline sections, never submenus, so every pick is open and tap — Browse the current
bridge's thumbnail as a circle over the bridges and then the pages as checkmarked rows
(`components/browse-native-toolbar.tsx`), Library the view's mark (the
collection's initial, All's asterisk) with the views and "Manage collections…" and then the
kind, Series / Chapters / Pages, as a second section while the view holds more than one
(`LibraryCollectionMenu` in `components/library/library-native-toolbar.tsx`) — so UIKit lays
the bar out itself (an image item joins the vertical bar of a folded or landscape display). The
image button keeps its Liquid Glass capsule: a bare circle
(`hidesSharedBackground`, the way a round account picture is itself the button in Apple's bars)
was tried and dropped, because the capsule is what morphs into the pushed series page's back
button, and a bare circle left that button growing out of nothing. (The capsule comes off a
plain image item that way, but NOT off a custom-view item — a title-slot cluster of RN views
was tried and could not be made bare, which is why nothing custom stands in the bar any more.)
A menu row takes its
image only as a local FILE it reads itself, so `lib/menu-thumb-files.ts` renders each bridge
thumbnail down to a 28pt PNG at the screen's scale once per
session; the navigation bar's items and menus read it through React Native's loader as a plain
image, so the SHAPE is in the file: the local Expo module `apps/mobile/modules/shaped-image`
(Swift, iOS only, `null` elsewhere) clips a rendered tile to a corner or a circle and
`menuThumbFile(source, radius)` keeps one file per shape. Neither tab's menu button
or menu is in the header config, though: react-native-screens replaces EVERY bar item,
unanimated, on any change to the config, so a pick that changed the button's picture and the
rows' checks popped the whole bar. Both render `NavBarLeadingMenu`
(`components/nav-bar-leading-menu.tsx`), which gives the config a placeholder that never
changes and hands the live picture, label and menu (inline sections of rows) to the local
module `apps/mobile/modules/nav-bar-leading`, a zero-size view in the page that sets them on
that item in place (found among the bar's items, either side, by the placeholder's label), and again whenever the items are rebuilt,
as they are on every return to the screen. It decodes the files itself: through React Native's loader the bar reads one off
the main thread, uncached, so the button was blank for the first part of every pop back, and a
menu row's never showed, landing after the menu was built (a bar item keeps a copy of its
menu). Without the module the menu goes back into the config. A row without art shows its initial
as an SF `x.square.fill` (`lib/initial-symbol.ts`; `x.circle.fill` for a bar button), and
everything at once — Library's All, and Comical among the bridges and sources — an `asterisk`
(`allSymbol`; `BridgeThumb`'s `all` draws lucide's off iOS and in the app's own rows) — the
other place SF Symbols stand in for lucide. The native bar has NO
sticky-header primitive (no title menu, palette or scope bar in react-native-screens 4.30), so
the page picker is a menu in the bar, not a strip under it. Nothing pins under the bar at all:
every surface tried there failed (a band floated, a scrim running up to the bar read as a second
bar, a glass capsule hugging the heading was a badge drifting over the covers), so on iOS
`StickySectionHeader` draws nothing (`IN_BAR`); the inline headings scroll away like any other
row. (A section's label taking the bar's title, measured against the bar's slide by a module
reading the bar's layers, was built and dropped with the title itself.) A series opened from a tab is a real pushed card of that tab's stack (route
`in-tab/series/index` — the tab's `in-tab/series/` directory has no layout on purpose, so the
page IS the pushed screen and its `Stack.Screen` addresses it), so the tab's leading item morphs into its
back button and the slide and edge-pop are the system's; `useNativePush` in
`components/series/viewport.ts` is what the zoom rig gives up there.
The settings screens themselves are ONE model and a renderer per platform, the reader's pattern below:
`components/settings/settings-form.ts` is a screen's sections of fields (toggle, select, link,
check, action, value, note, custom), the only place a row is added, with `fieldTestID` giving each row
the id its component had; `settings-list.tsx` draws them as the app's cards and rows (web, the
desktop panes; `app-settings-list.tsx`), `settings-list.android.tsx` as Material's list in Compose
(below, under Android) and `settings-list.ios.tsx` as a SwiftUI `Form` filling the screen under the
system bar, its rows the system's switches, menu pickers, buttons and label–value rows, a `custom`
field hosted in a row through `RNHostView`. Each renderer's switch over the kinds is complete or the
typecheck fails. Every settings screen is on it, the list screens and Downloads included: a
section with `onReorder` is a draggable list (the app's `ReorderableList`; Android's
`material-reorder` column; SwiftUI's `List.ForEach` move), a `link` row's `actions` are its swipe
actions (`SwipeableSettingsRow`; SwiftUI's `SwipeActions`; on Android its ⋮ menu), and a section's
`selection` is the screen's select mode (the animated check circle on the app's rows; Material's
checkbox on Android's; a check circle the iOS row draws, since the form never enters the list's
edit mode). A section that is `unbounded` (Downloads, a series' chapters) is the screen's
recycled list on the app's renderer, plain rows with the other sections around them, where a drag
down the check circles sweeps; the iOS form is lazy already. A list's `focus` names a row to bring into view and mark for a moment, what the
screen was opened to show (`use-focus-row.ts`). A `text` field is the system's text or secure field on iOS, a `stepper` its
stepper, a `multi` field the overlay's checklist everywhere (a system menu holds one check).
The chrome around a list follows: the add button (`components/add-fab.tsx`) and the select
mode's verbs and staging menu (`components/multi-select/select-pill-bar.tsx`) are the floating
button and pills on Android and web, and on iOS the screen's system bottom toolbar
(`add-fab.ios.tsx`, `select-pill-bar.ios.tsx`: `Stack.Toolbar placement="bottom"`, which hides
the system tab bar while it is on screen, since UIKit lays the toolbar out beneath the tab bar; a
`SelectVerb` and a `MenuRowSpec` carry the SF `symbol` the toolbar draws). On iOS the settings
pages pushed from the Settings tab open INSIDE that tab's stack (their copies under
`app/(tabs)/settings/in-tab/`, `SETTINGS_PATHS` in `lib/nav.tsx`): popped on the root stack they
landed on the bar-less tabs screen and the bar's title drifted as UIKit hid it under the swipe. A selecting row on iOS is plain content
with tap and hold gestures, not a button: a long press on a SwiftUI button swallows its tap.
A bridge's or tracker's descriptors become fields through `useDescriptorFields`
(`components/settings/setting-field.tsx`), one hook holding every sign-in row's state by key;
`bridge-extras.tsx` gives the per-bridge sections as hooks. Colour is one rule: the thing that
acts is tinted (an action's `verb` where it has one, else its label; red when destructive) and
nothing else, which the iOS renderer names explicitly since a SwiftUI button tints its label and a
hierarchical style inside one resolves against that tint. On iOS the enum rows are the form's menu
pickers, so the select row (`SettingsSelectRow`, `select-row-overlay.tsx`, the anchored overlay
picker) is reached only through the app's own renderer, on Android and web. (An iOS row of the
app's own, with a local `menu-anchor` module laying an invisible UIButton's UIMenu over it, was
built for the days before the form and deleted with them; `@expo/ui`'s SwiftUI `Menu` before that
needed a vendored patch to decode pictures at the screen's scale, which is why it went: a missing
native behaviour gets a local Expo module, never a patch, and the repo carries none.) On iOS 26 the tap that closes any
of these UIKit menus is hit-tested through to the view beneath, and React Native's touch handler
(a gesture recognizer, which UIKit does not suppress) would press it: the local module
`apps/mobile/modules/menu-touch-gate` (an app-delegate subscriber, no JS) puts a window-level
recognizer in at launch that has that handler ignore touches while a menu's container is on the
window — the same gate expo-modules-core ships but installs only from its SwiftUI host view,
which these menus never mount. A UIKit menu has no second line, so an OPTION's `description` is not
shown on iOS, and the option test ids (`settings.select.<label>.option.<value>`) are not
reachable there — only the row's. Multi-select enum fields (`MultiEnumRow` in
`setting-field.tsx`) stay on the overlay everywhere: a system menu can't hold several checks.
Long-press menus are the system's context menu on iOS, through the local module
`apps/mobile/modules/system-context-menu` (`components/system-context-menu.tsx`): a
`UIContextMenuInteraction` on the held content, which lifts (or the `SystemContextMenuTarget`
inside it does), and a UIMenu built from the same `MenuRowSpec`s the custom hold menu draws on
Android and web. The rows are asked for when the hold begins and published by the root
`SystemContextMenuHost` while that menu is up, so their queries run once per open, never once per
row of a list: a SwiftUI context menu mounted per card was removed once for exactly that scroll
cost. A row's `symbol` is its SF Symbol there, the third place SF Symbols stand in for lucide.
UIKit has no bold row, so a leading `primary` row gets a section of its own and trailing
`destructive` rows (red there, and red in the custom menu to match) close the menu in another.
`HoldMenu` takes one rows builder and wears whichever menu the platform has (chapter rows use it,
except on Android);
`SystemContextMenuTarget` marks what lifts when that is less than the whole held view. The system
menu's rows carry no test ids, so Maestro reaches these menus on Android only.
On Android a chapter row holds nothing, since a long press in an Android list selects: its
actions sit behind the row's ⋮ (`components/overflow-menu.android.tsx`), Material's dropdown
hosted from Jetpack Compose by `@expo/ui` and mounted only while it is open. Each item draws the
Material Symbol paired with its row's SF Symbol in `components/icons/material-symbols.ts`, so a
row names its glyph once; a symbol missing there draws nothing on Android and warns in
development. Each item carries its row's test id as a Compose test tag.
Series cards there keep their own popup, the cover lifted, with Material's items under it (`MaterialMenuPanel`).
A row of a list hands its own actions to the menu (`rowActions`: History's Remove, New chapters'
Mark read and Clear), so they are a hold away as well as a swipe, on every platform's menu
(`withRowActions` orders them among the series' rows, destructive last).
Series cards and the History and Activity rows wear it through `series-card-menu.ios.tsx`: a
card's cover, or a row's thumbnail, grows into the cover alone (`SeriesCardPreview`), as large as
fits over the menu, the way Books and Photos preview a held item; Android's hold popup grows the
cover to the same size (`coverPreviewSize`). Both draw it as the book the card is (`BookCoverArt`,
which the series page's cover draws too). UIKit clips the grown preview to a rounded rect whose
radius no API sets, so the book sits inside a transparent margin (`platterPreviewSize`) and the
clip cuts only that, never the book's own corners. Tapping the preview does what tapping the item does
(`onOpen`), and Save on a saved series is the collections submenu, checks kept in place.
The preview is drawn by the root host into one native view kept out of the window
(`SystemContextMenuPreviewSlotView`), the way expo-router hands UIKit a link's preview, so a grid
mounts no preview per card.
Secondary controls leave the title: Library's filter/sort share one trailing `⋯`
`Stack.Toolbar.Menu` (`components/library/library-native-toolbar.tsx`) — NOT a
`placement="bottom"` toolbar, which is the navigation controller's toolbar and lays out UNDER
the floating tab bar. The native toolbar
only reads `Stack.Toolbar.*` elements that are its DIRECT children — a component wrapping one is
invisible to it — so shared menus are builder FUNCTIONS returning the element (`libraryFilterMenu`,
`librarySortMenu`, `collectedSortMenu`), one toolbar component per kind, and a screen's trailing
items all go in ONE `Stack.Toolbar`: expo-router keeps each toolbar's items as one option, and a
second trailing toolbar replaces the first's items outright (`navBarLeadingMenuItem` is the tab
menu's item for that toolbar, `NavBarLeadingMenu` the module's view beside it). `useNativeHeaderHeight()`
reports the RESTING height — the stack reports the sliding bar's height as it goes, but the content
pads once, by how far the bar reaches at rest. Each screen whose bar slides measures that itself
(`components/bar-extent.tsx`, the stacks' `screenLayout`: the screen's own safe area, which holds
still while the bar goes), so no row moves under the finger. Its measuring view sits BESIDE the
page: wrapped around it, it put a settings page's list one view deeper, and on a device one wrapper
more around the list stopped the bar sliding.

Pushed screens stay INSIDE the tab on iOS. A series page, a search and its results open in the
focused tab's native stack, not the root stack, so the system tab bar (or its side column) stays up
under them as it does in Apple's apps: every tab directory carries an `in-tab/` copy of
`series/`, `search` and `results` that re-exports the root screens, and `lib/nav` rewrites a push to `/series`,
`/search` or `/results` to the focused tab's copy (`lib/focused-tab.tsx` tracks the tab from the
segments) — on iOS only; Android and web keep the root routes. A new pushed screen that should
behave the same gets a stub in each tab's `in-tab/` and its path in `IN_TAB_PATHS`. Only the ROOT `series` route has
the nested in-series stack (`app/series/_layout.tsx`), so series code asks `useSegments()`, not the
pathname, to know which copy it is in. The series page takes the system bar in BOTH its modes —
one bar, so the back button and the items morph between them: details bare over the strip, the
series' title fading in as the page's own scrolls under the bar and the frost following it, a
toolbar chevron in place of the custom one;
the reader the chapter's name as a plain text title between the back button and save + settings
(`components/reader/reader-native-toolbar.tsx`), the bar
following the chrome's auto-hide through `headerShown` — with every `Stack.Toolbar` unrendered while
it is down, since a mounted one sets `headerShown: true` over the page's own options — and the
system's scroll edge left on to back that text, which does not read over any page as the glass
items do —
and hides the tab bar while the reader is expanded through
`lib/native-tab-bar.ts`, a pin counter like `tab-bar-visibility`'s. The reader's settings are ONE
model and two renderers: `components/reader/reader-settings-form.ts` (`useReaderSettingsForm`) is
the fields in order, each with its value, choices, note, section and what a change sets, and is the
only place a setting is added; both renderers group by the same sections (`readerSettingsSections`).
`settings-panel.tsx` draws it as the custom panel in the shared overlay (Android, web), a choice as
segments, and `settings-panel.ios.tsx` as a SwiftUI `Form` in a system form sheet route, a choice as a
menu row the way Settings' own are, a section's notes under it
(`app/reader-settings`), counted as a system sheet (`holdSystemSheet`) so the reader keeps its holds
under it. Each renderer's switch over the field kinds is complete or the typecheck fails, so a new
kind of field is drawn on both before it ships, and a new field of a known kind appears everywhere. The reader's bottom bar
(`components/reader/chapter-navigator.tsx`) is real Liquid Glass (`expo-glass-effect`) in one
`GlassContainer`, and nothing holding a `GlassView` may fade: UIKit renders an effect wrongly
under any ancestor alpha below 1, and a glass faded out and back can stay gone, so the glass
comes and goes through `glassEffectStyle` and only what sits on it fades; the tab stack's `screenLayout`
applies the series backdrop scale/dim to the screen underneath. Search takes the bar as the
stack's field (`Stack.SearchBar`, `integratedCentered`, uncontrolled: told the committed query,
focused after the push settles) with sort as a trailing menu; the route has no title, so the field
shares the chevron's row instead of sitting under an empty one; its filters are a trailing bar
button opening a system form sheet (`app/search-filters`, `presentation: 'formSheet'`), not the
shutter the custom bars keep. The sheet is a settings screen: `components/filters/filter-form.ts`
maps the filters onto settings fields (`filterFields`, the way `useDescriptorFields` maps a
bridge's settings), drawn by the settings renderers, so a filter is the system's field, switch,
stepper or menu picker, and a filter of several of a list is a row naming what is chosen that
pushes its checklist (`filterOptionSections`: `check` rows, a tap cycling include, exclude and neither where the filter excludes (`filterExcludes`: a tag filter only where its bridge says `excludable`, and then its value goes out as `{ include, exclude }`, otherwise as the tags kept), the
bar's search field over a tag search or a long list). A new filter kind is added there. The sheet
is its own view controller and the app-root overlays render behind it, so it runs a stack of its
own and pushes each checklist as a screen; the Search screen hands it its filters through
`data/filter-sheet.ts` (a one-slot module store, like `search-intent.ts`), since a root-stack modal
cannot reach the screen's state by context. Android takes the same fields as a Material bottom
sheet (`app/filter-sheet`, the same `formSheet` presentation, opened from a filter button beside
the field), drawn by the app's settings renderer; an Android sheet can't hold a stack, so there a
checklist takes the sheet's place, the back arrow and the system back returning to the filters.
The web keeps the shutter of chips under the field. Search and results share the tab's one UINavigationBar with the screen under
them, so their push animates the bar natively, as does an in-tab series page's. The tab copies
live under each tab's `in-tab/` on purpose: expo-router resolves a plain `/series` to whichever
matching route shares the most groups with the current one, so a copy at `<tab>/series` captures
every push made from that tab on every platform, and off iOS the tab is a `Slot` the page would
replace. Only `tabHref` (lib/nav) names them. The ROOT
`/series` route (deep links) is still a `containedTransparentModal` with its own zoom entrance,
so its first page's bar does not (a page pushed over it in its nested stack is a card again); that modal hosts a nested Stack and the page's `Stack.Screen`/`Stack.Toolbar`
address the nested screen they render in, never the modal: on iOS react-native-screens re-wraps a non-push
screen's content whenever `headerShown` flips (`ScreenStackItem`'s `isHeaderInModal`) and remounts
it, state and all. The
series page flips it twice per visit (details ⇄ reader, the search layer), and when the flip hit
the modal itself the search layer vanished on open and every open mounted the page twice.

`apps/mobile/src/components/app-tabs.tsx` is the Android + web shell (`expo-router/ui`'s headless
`Tabs`/`TabList`/`TabTrigger`, plain `Pressable`s): the sliding bottom bar on phones, the side
navigation on wider windows, and the web-only panes. Its bar and its rail carry a Search tab as
iOS's does (route `find`, the Search screen's `tab` mode), the way the Play Store's and Google
Photos' bars have one: the source cards before anything is typed, the picked source's picture
beside the field opening the sources (`Selector`'s `thumbOnly`), the bottom bar sliding away with
its list, and a re-tap going to the top and the field, as the Play Store's does. The labelled
sidebar lists only destinations with a scope, so it keeps a Search entry of its own (on the web,
the shell's field). Browse carries no search control of its own anywhere but beside the desktop's
sidebar, where its button opens a bridge's own search with its filters.

History and New chapters (the activity feed) share ONE tab, Recent (`app/(tabs)/recent`), so a
phone's bar has room for Settings and the Search tab. Recent, not Reading: a Library
collection called Reading is common, and the sidebar showed the two one above the other. Which
list it shows is a persisted scope of the tab (`hooks/use-recent-view.ts`), the way a bridge is Browse's: the views are
`components/recent/history-view.tsx` and `activity-view.tsx`, each a hook handing its rows and its
empty state to the tab's ONE list (`components/recent/recent-feed.tsx`), and `RecentSwitch` switches
them as that list's first row (above an empty state too) — the system's segmented control on iOS
(`recent-switch.ios.tsx`), tabs on Android and web. In the list rather than pinned under the bar,
because on iOS nothing may stand between the bar and its list. One list, not one a view: with a
list each, each drew its own switch, and a pick replaced the control under the finger with one
already on the other side, so the thumb never slid (holding the view back until the slide had run
was the stopgap). Both views' data is asked for while the tab is open, so a switch shows rows at
once; their row keys carry the view, or a series in both lists would carry its reorder transition
from one list's place to the other's. The labelled sidebar lists the views
as rows of their own (`sidebar-recent.tsx`), so there the screen leaves the switch out and titles
its bar with the view (`RecentBar`, `useSidebarListsScopes`); everywhere else the bar says
"Recent". `/recent?view=new` opens New chapters (the desktop's notification). The digit keys kept
their actions: 3 is History, 4 New chapters.

The side navigation has two forms (`components/app-sidebar.tsx`, chosen by `navModeFor`). The
SIDEBAR, from `SidebarBreakpoint`, is a panel floating in from the window's edges the way a desktop
sidebar is drawn: groups of rows under small headings, and Settings at one end of it. In the Mac
shell that end is a top row, which exists to hold the window's own traffic lights (the shell's
`trafficLightPosition` in `apps/desktop/src/main.ts` and the row's metrics are one pair of numbers,
change them together), with Settings as a button at its end. Everywhere else the window has
nothing in that corner and there is no such row: the groups start at the panel's top and Settings
is a row at its foot, the restart-to-update button beside it. (The app's mark stood in the row
where the traffic lights would be, and read as a row with nothing in it.) It holds no search field. A heading's LABEL is its tab
(Browse, Library, Recent: the same `TabTrigger` the bottom bar's button is, so `tab.<name>` and
its label still reach it) and the caret beside it opens and closes the group, whose rows are the
tab's scopes. A heading's press resets the scope to its first row only where the sidebar lists the
scopes; on the icon rail it is just the tab. A group longer than `SIDEBAR_FOLD_AT` rows folds the
rest behind a More row (`lib/sidebar-fold.ts`), keeping the selected row in view. It is resizable
and NOT collapsible: the collapse toggle and its stored preference were taken out for this layout's
first pass. The RAIL is the icon column a regular width short of the breakpoint gets on a device.

Beside that sidebar a tab's own top bar is bare (`useGlassChrome`, `BarSurface`'s `bare`): no fill
and no rule, its title and its controls in glass capsules (`components/glass-surface.tsx`) over a
soft fade of the page, standing still (Browse's does not slide away there), and nothing pins under
it (`StickySectionHeader` draws nothing, as under the iOS bar). A capsule is plain: a flat fill, a
hairline and a shadow of a pixel or two, over a blur that barely saturates, and the picture in its
round end a circle (`CircularCorner`: the continuous curve at half a tile's side is a rounded
square). Lit from above, with a gradient, a top highlight and a deep shadow, it read as imitation
glass. The fade is what keeps a cover scrolling
under the bar from reading against the capsules and the window's own buttons, so it stays wherever
content passes under; Home goes without it over its poster (`docs/ARCHITECTURE.md` → "Home poster"). It is a tint, two fifths of
the page's colour at the top: from the whole colour it was a dark band the covers scrolled into.
The fade runs on under the glass sidebar with the bar's backdrop, and it is part of the bar the
window is moved by (`windowDragRegion`; a drag region takes the mouse whatever is painted over
it), so the sidebar is marked `windowControlsLayer` and its rows are cut back out: unmarked, the
window took every press on the panel's top rows. Beside that sidebar the strip
the shell paints behind its caption buttons is clear (`useClearWindowControls`, the shell's
`clearCaptionStrip`): painted the page's `theme-color`, it stood in the bare bar as a block. The desktop has ONE search field,
at the end of that bar on every tab: the shell's (`ShellSearchField` in `sidebar-search.tsx`, drawn
by `app-tabs` over the content region, the bars keeping `SHELL_SEARCH_RESERVE` clear for it), so it
is the same field, text and focus kept, over the results pane it opens. It searches every bridge.
What else a bar searched is folded into it rather than being a second field. A tab's in-place
filter has no field there: on Library and Recent what is typed into the shell's field
narrows that tab as it is typed (`useTabFilter` reads it for the tab's own pane key), and the
results pane waits for Enter, where on Browse it opens with the first letter. An icon that opened
the filter in the title's capsule was built first and was two search bars on screen again. A
bridge's own Search, with its filters, opens from a filter button on Browse while a bridge other
than Comical is picked. The field stands down while a series, a "See all" or that bridge search is open over the
content region with a bar of its own, and comes back while it is being typed into. Web only, since the glass is a backdrop blur, and only on a tab's own screen
(`ContentWidthProvider`'s `tabRoot`): a pane over the content region keeps its opaque bar. On
Android the sidebar's panel is the opaque panel colour and the bars are unchanged. The content
region starts beside the sidebar, not under it, but what a tab's screen paints behind its content
may run on under the glass (`useLeadBleed`, the sidebar's width where it is glass and 0
elsewhere): the Home poster's colours do, and the bare bar's fade over them, where they used to
end in a straight edge short of the panel. A scroller clips what it holds at its own edge, so a
list holding such a backdrop reaches under the sidebar itself, its content padded back to where it
was (`RecyclerList`'s `leadBleed`). The page's colour under the sidebar is then the navigator's,
not the sidebar column's, and it comes back over the screen's while a pane covers the content
region (`SidebarPaneCover` in `app-tabs`). At the window's other edge nothing is reserved for a
scrollbar: the desktop shell asks Chromium for overlay scrollbars on Windows and Linux (macOS has
them already), since a classic one's gutter stood beside the poster as a dark strip. Styling
`::-webkit-scrollbar` at all brings the gutter back.

The visible bar there is NOT the `TabList`. Its slide is a Reanimated animated style, which a
`TabList` can't carry (it renders a plain `View`, and `asChild` routes through a Slot that
flattens and object-spreads the style). So routes are registered by a `display: 'none'`
`TabList` — Expo's documented custom-tab-bar structure — and the bar is our own
`Animated.View` of href-less `TabTrigger`s alongside it. That registration `TabList` must
stay INLINE in `Tabs`: discovery matches `child.type === TabList`, so wrapping it in a View
or extracting it to a component silently yields zero screens (expo/expo#37796).

## Headings are set in the title typeface, and nothing else is

Shippori Antique B1 (`lib/title-font.ts`) sets the tabs' titles (off iOS, Browse's and Library's
are their bars' selectors, `useSubtitleSelectorStyle`: a heading that opens a menu, and the rows of
those menus are too, `OptionRow`'s `titleFace`, since a pick becomes the title), the series page's title (and the
bar's copy of it), the feeds' section headings and the empty screens' headlines. The heavier
mincho and gothic faces were tried and read too serious for a comics app. Text that is read
or tapped — cards, rows, buttons, settings, the reader — stays in the system face: at card sizes
a display face loses its shape. The bundled file is cut down to Latin, so a heading whose words
aren't ours (a series' name, a bridge's section) takes it through `useTitleFontFor`, which falls
back to the system face for a title it can't set whole; iOS would otherwise fill the missing
letters from the system face one by one, one title in two typefaces.

## Android is Material 3 Expressive

Android is moving off the custom chrome it shares with web and onto Material's, as iOS moved onto
the system's. `docs/android-material3-plan.md` is the plan, phase by phase; these are the rules
already in force.

- **The colours are a Material palette.** On Android `useTheme()` hands out the same tokens drawn
  from Material's roles (`paletteFromMaterial` in `constants/material.ts`): the wallpaper's on
  Android 12 and later, else one seeded from the app's blue, with the dark page on black when the
  reader asks (Settings → General). Never read `Colors` directly, and never set fixed white or
  black on `accent` or `danger`: Material's dark primary and error are light, and what goes on
  them is `accentOn` and `dangerOn`. Every value is `#RRGGBB`, so an alpha can be appended.
- **A Compose island is hosted by `MaterialHost`** (`components/material-host.tsx`), never
  `@expo/ui`'s `Host` directly: it is what gives the island the palette the views around it have.
  A host is costly to mount, so few and large, mounted on demand, never one per row of a list.
- **A press ripples** (`useRipple`): Material's state layer. A pressable whose child paints its
  own background asks for it in the `foreground`, and one that ripples need not also dim
  (`RIPPLES`).
- **Nothing is frosted** (`FROSTED` in `context-menu-material.tsx`): a floating surface is an
  opaque tone (`surfaceFill`) over a scrim.
- **Haptics are the system's effects** (`lib/haptics.ts`), which follow the user's touch-feedback
  setting. Call the helpers there, never expo-haptics directly.
- **A Compose component draws Material Symbols.** `icons/material-symbols.ts` pairs each SF Symbol
  a menu row or select verb names with a drawable, and types those fields by its keys: a new
  symbol needs its drawable (Google's Rounded, weight 400, 24dp, the `tint` attribute taken off)
  or the typecheck fails.
- **What pops up is Compose's.** A menu of `MenuRowSpec` rows is `MaterialMenu`; an
  `openContextMenu` request, an `openConfirm`, a `showToast` and an overlay sheet each have an
  `.android.tsx` renderer beside a base stub (`material-context-menu`, `material-confirm`,
  `material-toast`, `overlay/material-overlay-sheet`), picked by their host. A new surface of
  these kinds goes through the same call, never a view of its own. The host of a dialog, a sheet
  or a menu at a point is a 1pt view in the page: the surface is a window of its own.
- **A Compose view takes a call only once it has composed.** A function on a ref
  (`showSnackbar`, `hide`) asked for in the mount effect is refused with a cast error: the
  handler is registered during composition, a frame or more later. Ask again
  (`material-toast.android.tsx`), or ask only from something that happens later.
- **React Native content inside a Compose sheet is in another window.** It needs a
  `GestureHandlerRootView` of its own, and it is sized by `RNHostView matchContents` around a
  view given the window's width.
- **The tab bar and rail are Compose's** (`modules/material-navigation`, `material-nav.android.tsx`):
  Expressive's short navigation bar and wide rail, which `@expo/ui` does not ship. The shell still
  owns the routes, the slide and the reselect. Its symbols are keyed by tab name
  (`icons/material-nav-icons.ts`), so a new tab needs its Material Symbol or the typecheck fails.
  A Compose view of the app's own is measured at exactly its host's size, and a Material container
  hands that minimum on to its children: wrap the content in a `Box` or every item is as wide as
  the screen. A local module with a Compose
  view applies `expo-module-gradle-plugin`, and repeats `@expo/ui`'s Compose versions
  (`check:android-compose-deps`).
- **A bar drawn in React Native is Material's** (`BarSurface`, `MATERIAL_BARS`; Browse's and the
  pushed pages'): no rule, the
  page's surface over the top of the page and the container tone once content is under it. That
  comes from the list, through `ScreenScrollMarker` (the `content-scroll-view` module's Android
  half), so a new screen's list goes through it on Android as it does on iOS. A bar that gives its
  surface up for a while (Browse's over a flat hero) hands `BarSurface` how much of it is left as
  `surface`, rather than a background in `style`, which would paint over the Material tone.
- **A tab's top bar is the native one, but Browse's**: each tab is a stack of our own
  (`components/material-stack.tsx`) over react-native-screens' Stack v5, since expo-router's hands
  the bar only a title, each screen under Material's `MaterialToolbar` in an `AppBarLayout`, which
  scrolls away with the list (enter-always, snap) and lifts to the container tone by itself. A tab
  fills it through `MaterialTabHeader` in the iOS bar's shape: the title at the leading edge in the
  title typeface, the NSFW hold on it (`MaterialTabTitle`); the tab's filter trigger, its field in
  the title's place while open; the tab's controls; and last a round `MaterialMark` with its menu,
  where Material puts an account's picture. Library's (`library-material-header.tsx`) are the
  search, one ⋮ menu whose Filter and Sort open their rows in its place, and the view's mark.
  Search's field is its bar (`field`), pinned over the results (`pinned`) as the Play Store's is,
  then the filters, the sort and the source's mark. The slots are React Native views the bar lays
  out natively (`useMaterialHeader`), rendered outside the screen's tree, so only app-wide context
  reaches them. The content starts below the bar (`useTopChromeHeight` is 0 under it), the list is
  handed to the bar by `ScreenScrollMarker` (react-native-screens' `ScrollViewMarker`), and it
  scrolls the bar only through nested scrolling (`nestedScrollEnabled`: `RecyclerList`, Recent's
  list, `ScreenScrollView`). A list sent to its top in code leaves the bar away, so a re-tap takes
  the bar's scroll away for a moment (`MaterialBar.expand`). The bar's own menu (`toolbarMenu`) is
  not used: its popups are baseline Material, not the app's palette. Browse keeps a bar of its own
  in the same shape, its title and then the bridge's mark over the bridges and the pages
  (`browse-bridge-mark.tsx`), at the native bar's 64dp (`MATERIAL_BAR_HEIGHT`): it is bare over the
  Home poster, and the native bar draws a page under it only as `transparent`, where it took the
  first 64dp of every drag to slide while the list stood still and left a band where it had been
  (react-native-screens supports `transparent` only without scrolling).
- **A bar control's short menu is Material's dropdown.** Give `OptionMenuButton` a `material`
  renderer, or hang a `MaterialOptionMenu` under `useMenuMount` (`selector.tsx`), beside the
  overlay menu web draws. A slot added to a Compose item after it has composed is never drawn:
  anything that can come and go while a menu is up (a check) stays mounted and is tinted away.
- **Pull to refresh is read at the list** (`content-scroll-view`'s `tracksPull`, `screen-pull`).
  React Native cancels a touch for JavaScript once a native scroll view has the drag, so a
  gesture that has to follow a finger over a scrolling list on Android cannot be built on touch
  events; the anchor every list already has reports it.
- **A settings screen is Material's list in Compose** (`settings/settings-list.android.tsx`): ONE
  island per screen, sized to its content inside the screen's React Native scroll view, so the
  bar's tone, the pull, a tab's reselect and a focused row stay the scroller's. A group is
  Expressive's segmented list (rows 2dp apart, the outer corners large, the inner small), its rows
  Compose's list items, switches, sliders, text fields and badges. React Native goes into a
  row only for what Compose has no part for here: a `custom` field, the app's chips, a row's picture (`RowIcon`,
  hosted at its own size: a hosted React Native root stretches to what it is offered) and
  selectable text. A list of things takes Android's gestures, not iOS's: a row held and dragged
  into order (`modules/material-reorder`, ours, since Compose has no reorderable list yet: move to
  the official one when it ships), its actions behind a ⋮ where iOS swipes (each item the id the
  swipe pill has, `swipe-action.<row>.<action>`, so `SettingsRowAction.symbol` is a table key),
  and the select mode's checkboxes. A view under the list that claims a gesture (the held row)
  asks its ancestors not to intercept it, and the pull is one of them (`cancel`). An `unbounded`
  section is still the app's recycled list, drawn by `MATERIAL_LIST`'s rules (`settings-row.tsx`):
  an island holds every row it draws. A choice is Material's dialog
  (`settings/material-choice-dialog`): radio buttons for a `select`, checkboxes for a `multi`.
  A Compose view of the app's own that composes its React children hands each its view: `Child(index)`
  ties only the last child's scope to the children changing (`material-reorder`).
- **Content is drawn from Material's tokens** (`Shape`, `Motion`, `StateLayer` in
  `constants/material.ts`). A spinner is `Spinner`, never React Native's `ActivityIndicator`
  directly (the lint holds it): Android's takes the primary colour, and a screen's wait (`page`) is Expressive's
  loading indicator. A button in content is `MaterialButton` on Android, round at rest and
  squaring off under the finger; the series page's actions and the Home poster's do the same. Chips stay the app's
  capsules in their group's colour; a settings category's tile is its colour's Material tonal
  pair (`tonalTile`).
- **The series card's hold menu is Material's items** (`MaterialMenuPanel`), drawn in place under
  the lifted cover by the popup that places them; a finger lifted over a row chooses nothing, and
  Save's collections take the menu's place.
- **Back is the system's while it would only leave the app** (`lib/back-press.ts`,
  `modules/system-back`). Predictive back is on, which on Android 13 to 15 works only because the
  module registers React Native's back callback there (React Native does it itself only from 16;
  without it every back press left the app). Android previews the home screen behind the
  app only while no back callback is enabled; React Native keeps its own enabled for the
  activity's life, so the root hook (`useSystemBackAtRoot`) switches it off whenever no navigator
  can go back and none of the app's back listeners is up, and on again the moment either changes.
  Every listener of the app's own goes through `addBackPress`, which counts them (the lint forbids
  `BackHandler.addEventListener` elsewhere): an uncounted one would be skipped, and back would
  leave the app instead of closing what it was meant to. Screens still never preview each other:
  the stack expo-router renders has no predictive back of its own.
- **Web does not move.** A base file keeps web's look; Android's goes in a `.android.tsx` sibling
  or behind the palette.
