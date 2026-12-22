# Android: Material 3 Expressive — plan

The iOS overhaul moved iOS off the shared custom chrome and onto the system's own: UIKit bars and
menus, SwiftUI forms, system sheets. Android and web were left sharing one set of custom-drawn
React Native components, many of them drawn to look like iOS (frosted menus, the sheet that pushes
the app back, the spoked refresh spinner, Apple's system tints). This plan does for Android what
that did for iOS, toward **Material 3 Expressive**, the current revision of Material 3 (Android 16).

Phases 0 to 5 are built (each section says what moved to a later one). Versions checked against the pins in `apps/mobile/package.json`:
`@expo/ui` 58.0.23, `expo-router` 58.0.26, `react-native-screens` 5.0.0-beta.1.

## Where Android stands

- Three files host Jetpack Compose: `overflow-menu.android.tsx` (the chapter row's ⋮ menu) and the
  two sliders (`range-slider.android.tsx`, `int-stepper.android.tsx`). Everything else is the
  custom view web also draws.
- Ten `.ios` files have no Android sibling: `app-tabs`, `tab-stack`, `add-fab`, `select-pill-bar`,
  `settings-list`, `settings-panel`, `series-card-menu`, `int-stepper`, `range-slider`,
  `zoom-cover-copy`.
- There is no Material theme: no colour roles, no dynamic colour, no shape, type or motion scale.
  `constants/theme.ts` has one fixed palette (pure black, an iOS blue accent, raised surfaces
  sampled from iOS); radii and shadows are set per file.
- A forced light or dark theme never reaches the Android window (`ThemeSchemeProvider` calls
  `Appearance.setColorScheme` on iOS only), and each Compose host is handed its scheme and colours
  by hand.
- The models the iOS renderers read already exist and are the seam for this work:
  `settings-form.ts`, `reader-settings-form.ts`, `MenuRowSpec`, `SelectVerb`, `TopBarAction`.

## What the pinned packages give Android

Read from the packages' source, not from memory.

| Piece | On Android | Verdict |
|---|---|---|
| `@expo/ui/jetpack-compose` | Compose Material 3 1.5.0-beta01; every `Host` is wrapped in `MaterialExpressiveTheme` with wallpaper colours on Android 12+, or a `seedColor` / `colorOverrides`. Ships `NavigationBar`, `DropdownMenu`, `ModalBottomSheet`, `AlertDialog`, `Snackbar`, `FloatingActionButton` (four sizes), `HorizontalFloatingToolbar`, `ListItem`, `Switch`, segmented buttons, `ToggleButton`, chips, `SearchBar`, `LoadingIndicator`, `LazyColumn`, `RNHostView`. `getMaterialColors()` hands the palette to JS synchronously. | The route. It is to Android what SwiftUI and UIKit were to iOS. |
| `@expo/ui` gaps | Its `NavigationBar` is Compose's original 80dp bar, not Expressive's `ShortNavigationBar`, and there is no navigation rail. `TopAppBar` is the small bar only, with no scroll behaviour. No reorderable list, no swipe-to-dismiss row. | Each is either drawn by the app to Material's spec or a local Expo module. expo-modules-core's Compose views (`ExpoComposeView`), which `@expo/ui` is itself built on, are open to a local module. |
| expo-router `NativeTabs` | Material Components' `BottomNavigationView` (a View, not Compose), dynamic colours, badges. Never a rail. Its `testID` is a view tag Maestro cannot read. | Not taken: see Navigation. |
| Stack header (the legacy stack expo-router renders) | An AppCompat `Toolbar` with scroll flags of 0. Large titles, hide on scroll and native bar menus are all no-ops on Android. | Not taken. |
| react-native-screens "Stack v5" | `MaterialToolbar` in a `CollapsingToolbarLayout`, scroll flags, native toolbar menus, predictive back. Marked experimental, and expo-router 58 does not render it. | Taken for the tabs, under a navigator of our own (`material-stack`): every tab's bar but Browse's. |
| expo-router `Stack.Toolbar` on Android | Compose icon buttons and a `DropdownMenu` laid into the legacy header's left and right views. | Not needed without that header. |
| `formSheet` | Material `BottomSheetBehavior`; no nested stack on Android. | Not taken: Compose's sheet is. |
| Link zoom, `Link.Preview`, `Link.Menu` | iOS only. | The app's own zoom stays. |

## Principles

1. **One model, three renderers.** The base file stays as web's and the desktop's; Android gets a
   `.android.tsx` sibling reading the same model, with its line in `platform-contracts.ts`. A
   renderer's switch over field kinds is complete or the typecheck fails, as on iOS.
2. **What pops up is Compose; what scrolls is React Native.** Menus, sheets, dialogs, the snackbar,
   the navigation bar, the FAB and the selection toolbar are Material's own components. Lists,
   cards, chips and anything a list holds by the dozen stay React Native views, drawn from Material
   tokens. A `Host` is costly to mount (`IntStepper` already waits 600ms for its own), so: few
   large hosts, mounted on demand, never one per row.
3. **One palette.** A single `MaterialHost` wrapper gives every Compose island the scheme, seed and
   overrides; `useTheme()` on Android is derived from the same `getMaterialColors()` result, so a
   React Native row and the Compose switch on it cannot disagree.
4. **Icons.** Lucide in React Native content, as now. Material Symbols where a Compose component
   draws its own items, the way SF Symbols stand in on iOS. A row still names its glyph once:
   `material-symbols.ts` pairs each SF name with a drawable. It maps 8 today against about 35 SF
   names in use; the map becomes typed on the union of those names so a missing pair is a
   typecheck error, not a blank icon.
5. **A missing native behaviour gets a local Expo module, never a patch.** Unchanged.
6. **Test ids survive.** A Compose item carries its row's id as a test tag, which Maestro reads
   (`series.chapter-menu.*` already works this way). 30 of the 31 mobile flows tap `tab.<name>`.
7. **Web does not move.** No base file changes its look for web in this work.

## Decisions

Settled:

1. **Colour.** Wallpaper colour (Material You) on by default on Android 12+, with Settings →
   General gaining "Use wallpaper colours" and "Pure black dark theme"; when off, a palette seeded
   from the app's blue. Material's dark surface is a tinted near-black, not #000, which is why
   pure black is its own switch (`colorOverrides` on the surface roles). The reader's chrome stays
   dark over the page under either.
2. **Bottom navigation.** A Compose navigation bar drawn inside the existing shell, with labels and
   Material Symbols, in place of the icon-only bar — and it is Expressive's bar,
   `ShortNavigationBar`, which `@expo/ui` does not ship, so it comes from a local module (phase 2).
   `NativeTabs` was the iOS answer because UIKit moves the bar to the side by itself; on Android
   it never becomes a rail, Maestro cannot reach its items, it cannot slide away with the scroll,
   and it would replace the tab routing the series zoom and its backdrop are built on.
3. **A long press on a series card** stays a menu, as Material's (the cover lifting, a
   `DropdownMenu` beside it, no blur). The Android convention is that a long press in a list
   selects, which chapter rows already follow; doing that for cards needs a card select mode that
   does not exist yet, so it is a follow-up, not part of this.

4. **Predictive back** goes on. It is switched off in `app.json`
   (`predictiveBackGestureEnabled: false`) for no reason the docs or the reachable history give.
   The flag flips in phase 5, with the back handlers checked on a device, not before.

## Phases

Each phase ships by itself and leaves the app whole. The order follows the iOS overhaul's where it
can: transient surfaces and the reader's settings first, bars and the settings screens after.

### 0. Foundations (built)

No screen is redesigned here; colours and feedback change everywhere at once.

- `constants/material.ts`: the colour roles mapped onto the existing token names
  (`background` → surface, `backgroundElement` → surfaceContainer, `backgroundSelected` →
  surfaceContainerHighest, `overlaySurface` → surfaceContainerHigh, `accent` → primary,
  `accentOn` → onPrimary, `danger` → error with a new `dangerOn`, `textSecondary` →
  onSurfaceVariant, the hairlines → outlineVariant, the chip tokens → secondaryContainer), so
  call sites do not change. The status colours and the prints' paper keep the app's own. Plus the
  scales the theme lacked: shape, elevation, state layers, and Expressive's spring motion scheme
  for Reanimated.
- `useTheme()` on Android reads that mapping (`lib/material-colors.android.ts` reads the palette,
  again each time the app comes back, since the wallpaper can change meanwhile). The two
  preferences from decision 1 are one persisted store and two rows in Settings → General.
- `MaterialHost`, and the three existing Compose files moved onto it. The sliders take Material's
  own colours now.
- `ThemeSchemeProvider` sets the window's scheme and background on Android too.
- `useRipple`: Material's pressed state layer for a `Pressable`. Every existing ripple and the
  chips take it.
- `lib/haptics.ts` asks for the system's feedback effects on Android (`performAndroidHapticsAsync`,
  the four constants every Android version has), where expo-haptics' own calls are raw vibrator
  waveforms that ignore the user's touch-feedback setting.
- Floating surfaces are opaque on Android (`FROSTED` in `context-menu-material.tsx`). expo-blur
  draws no blur there without a blur target, which none of these named, so the "frosted" menus,
  toast and pills were see-through tints over the page.
- `material-symbols.ts` is typed: `MenuRowSpec.symbol` and `SelectVerb.symbol` take only names
  with a drawable.
- `build-android-devclient.yml`, beside the iOS one. Not run yet: a manual workflow can only be
  dispatched once its file is on the default branch.

Moved out of this phase, because each needs a device to judge:

- The type scale behind `ThemedText` (phase 4): line heights feed layout constants throughout.
- Ripples on series cards and the series page's buttons (phase 4): a cover is a book's shape and
  a round button's pressable includes its label.
- The navigation bar's contrast on gesture and three-button devices: to be looked at on the first
  dev-client build.

### 1. What pops up (built)

Lowest layout risk, largest change in feel; everything here mounts on demand. Each surface is a
platform pair: a base stub and an `.android.tsx` the host picks on Android.

- **Menus.** `MaterialMenu` (`components/material-menu.tsx`) draws any `MenuRowSpec[]` as
  Material's dropdown, hung from the view it is laid over; a `primary` row and trailing
  `destructive` rows are divided off, and an `active` row is checked. The chapter row's ⋮ and
  every `openContextMenu` request (`material-context-menu.android.tsx`: hold menus, the select
  mode's staging menu) use it. Nothing is peeked under a held finger on Android: the menu opens
  and a row is tapped.
- **Sheets.** An overlay item that is a sheet is Compose's `ModalBottomSheet` holding the same
  React Native content through `RNHostView` (`overlay/material-overlay-sheet.android.tsx`);
  `useOverlay`'s API does not change. The page neither dims nor scales back under one. The
  settings select row, the filter editors and the reader's settings all arrive this way.
- **Dialogs.** `confirm-popup` is an `AlertDialog` (`material-confirm.android.tsx`), the verb and
  Cancel its two text buttons; `useConfirmRun` is the async and error handling both renderers
  share.
- **Snackbar.** `toast` is a `Snackbar` (`material-toast.android.tsx`), with Material's two
  lengths in place of the request's own.
- **Reader settings.** `reader-settings-fields.android.tsx`: `reader-settings-form.ts` drawn as
  one Compose column inside the sheet — a choice as segmented buttons, a toggle as Material's
  switch, a stepper as the slider.

What the reader settings showed for phase 3 (the **spike**): a Compose column sized to its content
(`matchContents`) inside a React Native scroller works. It lays out, its controls take taps, and
the scroller scrolls with a finger on it. How long it takes to mount could not be judged on
software emulation and still has to be timed on a phone.

Moved out of this phase:

- The Browse and Library title selectors and the sort and filter menus (to phase 2, where they
  are built): option lists with sections, hung from the bars that phase redraws.
- The collection picker: a floating card of its own, not an overlay item. It is opaque now and
  otherwise unchanged.

Not checked: the mobile Maestro flows against these surfaces (each control keeps its id as a
Compose test tag, and `confirm.cancel` is now the Cancel button, not the backdrop), and whether a
drag down from the top of a sheet's list takes the sheet with it.

### 2. The shell (built)

- **Navigation bar and rail.** A local module, `modules/material-navigation`, hosts Expressive's
  two navigation components: `ShortNavigationBar` on a compact window and `WideNavigationRail`
  (collapsed) on a wider one, in place of the app's own icon rail. One module, one set of items
  (icon, selected icon, label, badge, test tag), composed inside a `MaterialHost` so it takes the
  palette every other island has. `material-nav.android.tsx` is the view the shell puts where its
  own bar and rail were; it switches tabs through `useTabTrigger`, and the slide on scroll, the
  reselect scroll-to-top, the badges and the `tab.<name>` ids are the shell's as before.
  `BottomTabInset` is the bar's 64dp. The tabs are main's five, Browse, Library, Recent, Search
  and Settings (Recent holds History and New chapters, and carries the unread count; Search is the
  Search screen's `tab` mode, route `find`), in the bar and the rail alike, so the rail has no
  header. The icon table is keyed by tab name (`TabName`), so a tab without its symbol fails the
  typecheck. From `SidebarBreakpoint` a window gets the
  app's labelled sidebar, as on the web: its rows are the tabs' scopes, which Material's rail has
  no place for (its expanded form is a later question). The icons are Material Symbols as path data
  (`icons/material-nav-icons.ts`), outlined and filled, since the module draws vectors and not
  the app's drawables. The module repeats `@expo/ui`'s Compose and Material 3 versions;
  `check:android-compose-deps` holds them equal in CI.
- **Top bars.** The tabs' are Material's own: each tab a react-native-screens Stack v5 under a
  navigator of our own (`material-stack`), since expo-router hands its bar only a title, filled by
  `MaterialTabHeader` in the iOS bar's shape (the title in the title typeface with the NSFW hold at
  the leading edge, the controls trailing, a round mark with its menu last). The bar scrolls away
  with the list (enter-always, snap) and lifts to the container tone by itself; the Search tab's
  field is its bar, pinned. Browse's stays React Native in the same shape at the native bar's
  64dp: it is bare over the Home poster, and the native bar is bare only as `transparent`, where
  it took the first 64dp of every drag to slide while the list stood still. Browse's and the
  pushed pages' bars are drawn to Material's spec and behave as the enter-always bar does
  (`use-sliding-bar`). `BarSurface` on Android has no rule under it and takes the container tone
  once content is under it: `content-scroll-view` has an Android half, a view around the screen's
  list (`ScreenScrollMarker`) that reports the list's crossings as its iOS half does, and each tab
  keeps its own `bar-scrolled` state. Browse's bar is bare over a flat home hero at the top of the
  page (main's rule for every platform); on Android `BarSurface` takes how bare it is as `surface`
  and fades its Material fill by it, so the bar comes up into the right tone, never the page's. A
  pushed page's bar is Material's small top app bar: an arrow, the title at the start in
  title-large, 48dp buttons with ripples. The pushed pages keep 60dp on a phone, where Material's
  is 64.
- **Search.** `search-field` on Android is Material's search bar in shape and tone (a step above
  the bar, no focus outline); the field stays a React Native `TextInput`. Beside it on the Search
  tab, the source's picture, the filter button and the sort are icon buttons with ripples, the
  source and the sort hanging Material's dropdown, and a pushed search leads with the arrow. The filters are main's bottom sheet (`app/filter-sheet`, the
  system's sheet on Android, in `surfaceContainerLow`): its header is the small top app bar's
  shape, the arrow while a checklist has the sheet, the title at the start in title-large, Reset a
  text button and Done a filled one, and its fields are the settings list's Compose renderer.
- **Bar menus.** The sort and filter buttons and the Browse and Library title selectors hang
  Material's dropdown (`overlay/material-option-menu.android.tsx`, over `MaterialMenu`) when the
  list is short; a long one is still the Material sheet from phase 1. The dropdown's rows are
  text and a check: a bridge's thumbnail is in the sheet's rows, not the dropdown's. The filter
  menu stays up between picks.
- **FAB.** `add-fab.android.tsx`: Compose's floating action button.
- **Select mode.** `select-pill-bar.android.tsx`: `HorizontalFloatingToolbar`, a single verb in
  its FAB slot; a lone verb with no staging menu is a FAB alone.
- **Pull to refresh.** The spinner on Android is Material's contained `LoadingIndicator`
  (`pull-spinner.android.tsx`), its progress written on the UI thread through `@expo/ui`'s
  observable state while the list is pulled and running free during the refresh; its host is
  mounted only for a pull or a refresh. The gesture had to move with it. It was read from touch
  events on the screen's outer view, and React Native cancels a touch for JavaScript the moment a
  native scroll view takes the drag, so on Android a pull never got past its first points. The
  list's anchor (`content-scroll-view`) now reports the finger itself, and the screen's
  `usePullToRefresh` takes it through `screen-pull`; the pull's arithmetic is unchanged
  (`use-touch-pull-to-refresh`).
- **Recent's switch** (main's `recent-switch.tsx`) is already Material's primary tabs in shape; on
  Android it takes their colours (the active label in the primary colour, the unread count as a
  badge in the error colour) and a ripple.
- **Back is an arrow.** `ChevronLeftIcon`, the back glyph of every bar the app draws, is
  Material's arrow on Android.

Found on the emulator and fixed here: a Compose view measured at its host's exact size hands
that size to its children as a minimum, which made every navigation item a screen wide (a `Box`
around the bar loosens it); a slot added to a menu item after it has composed is never drawn, so
a check that can come and go is always mounted and tinted away; the selection menu hangs from its
button, whose place is worked out from Material's metrics since Compose lays the toolbar out.

Not checked: the mobile Maestro flows against these surfaces; how the navigation bar and the
menus feel at a phone's frame rate (the emulator draws a frame every few seconds); the rail on a
real tablet or foldable. A tall dropdown (the Library's filter) is placed by Compose over its own
button when the window has no room below it, as Material's menu does.

### 3. Settings screens (built)

Built in two passes. The first drew the app's renderer to Material's list, with Compose only where
a row opens something; it read like Android's Settings but was not them, so the second moved the
settings screens onto Compose (`settings/settings-list.android.tsx`), the way iOS's are a SwiftUI
form. The first pass's rules still draw the one list Compose does not (below).

- **One island per screen, in React Native's scroller.** A screen's sections are one Compose
  column inside a `MaterialHost` sized to its content, in the screen's own scroll view. The
  principle this section first broke (the list is React Native) is kept where it mattered: the
  bar's container tone, the pull, a tab's reselect and a focused row all read the scroller, so
  they work unchanged. The question the spike could not answer, a hosted form's mount on a phone,
  is one host per screen, mounted with it.
- **Rows.** A group is Expressive's segmented list: rows 2dp apart on the page, the group's outer
  corners large (`SettingsCardRadius`) and the corners between rows 4dp, each row Compose's list
  item on the group's tone. A section's title is title small in the primary colour; its footer
  body medium under the group. A toggle's whole row is the switch's target (`toggleable`), the
  switch only showing its state. A `value` row sets the fact under its name, as About phone does.
  A link row's value trails, Material's trailing supporting text; its picture is Material's 40dp
  avatar (`RowIcon`), hosted from React Native at its own size, its count or dot Material's badge
  on it. There is no chevron.
- **Fields.** A `text` field is Material's filled text field on the row's tone, labelled by the
  setting, with a reveal on a secret; a `stepper` the discrete slider phase 1 made it; `chips`
  the app's own, hosted; a `note` a block in the group; a `custom` field the screen's own
  React Native, hosted in a row. Selectable text (a commit, a logged failure) is React Native's,
  hosted, since Compose's selection container is not in `@expo/ui`.
- **Choices.** A `select` row opens Material's list-preference dialog (radio buttons; a pick
  closes it) and a `multi` row its checkbox dialog (live, with Done), both Compose
  (`settings/material-choice-dialog.android.tsx`), each option tagged `<row>.option.<value>`;
  the list asks them beside its island, a dialog being an island of its own.
- **Lists of things.** Bridges, Trackers, Registries and Custom pages take Android's list
  gestures rather than iOS's. A row is held and dragged into order: Compose has no reorderable
  list (foundation 1.14 and Material 3 1.6 have none; issuetracker b/181282427), so
  `modules/material-reorder` is ours: a Compose column over the rows React hands it, the held row
  lifted (fully rounded, raised) and placed from the finger in window coordinates, its
  neighbours gliding aside, the screen scrolled when it nears an edge, the system's haptic ticks
  as it passes each row, Move up and Move down for TalkBack. **When Compose ships a reorderable
  list, this module goes and the column is that.** A row's actions are behind its ⋮, Material's
  dropdown, where iOS swipes (each item carrying the swipe pill's id); the select mode leads each
  row with Material's checkbox, a tap toggling it and a hold filling the range.
- **The pull lets a held row go.** The list anchor reads the pull from raw touches; a view that
  claims the gesture asks its ancestors not to intercept it, which the anchor hears and turns
  into the pull's `cancel`.
- **What stays React Native.** A section that is `unbounded` (Downloads, a series' chapters) is
  the app's recycled list: a Compose island holds every row it draws, and `@expo/ui`'s lazy list
  reports no scroll for the bar. Its rows keep the first pass's rules (`MATERIAL_LIST`,
  `settingsText`, `settingsDivider`, `useSettingsDividerColor` in `settings-row.tsx`), the
  Material 3 switch drawn in React Native (`ThemedSwitch`), and its swipe.

### 4. Content (built)

React Native views throughout, drawn from Material's tokens (`constants/material.ts`: `Shape`,
`Motion`, `StateLayer`), with Compose where something waits or a menu is chosen from.

- **Spinners.** `Spinner` (`components/spinner.tsx`) is every spinner: on Android a control's wait
  is the platform's spinner in the primary colour, and a screen's, sheet's or panel's wait
  (`page`) is Expressive's `LoadingIndicator`, hosted only while it lasts. The list screens'
  first load, the bridge and tracker settings, the tracker panel and the sign-in sheet take it.
- **Buttons.** `MaterialButton` is Material's 40dp button in content (`filled`, `tonal`, `text`),
  round at rest and squaring off under the finger, Expressive's shape morph on the spatial spring;
  the retry state's Sign in, Verify and Retry are it. The series page's actions keep their
  layout and the Read button its ink, and take Material's sizes and type (56dp Read, title
  medium; 40dp bar buttons, label large), the tonal secondary container for the rest, the ripple
  and the same press morph. The Home poster's Resume and details buttons press the same way
  (`HeroButton`), Resume in ink, details tonal, at the 48dp the poster's height is given for.
- **Badges.** A cover's unread count and rank are Material's large badge in the primary colour;
  a bridge's own badges keep the tones it chose.
- **Chips stay the app's capsules**, filled in their tag group's colour, on every platform for
  now, the settings list's included (hosted, as the iOS form hosts them). Material's 32dp chips
  on the small corner were built and taken back out: an official chip is outlined and unfilled,
  which loses the group colour that tells a genre from an artist.
- **Skeletons** pulse on the highest container tone, so they take the wallpaper's tint.
- **Settings tiles.** `SettingsTint`'s Apple colours become Material tonal pairs on Android
  (`tonalTile`): the primary container of a palette seeded from each category's colour, the glyph
  in its on-container tone, as Android's own Settings draw their categories.
- **The card's hold menu** (decision 3). The popup lifts the cover as before, over the opaque
  scrim, and its menu is Material's items on Material's menu container, drawn in place under the
  cover (`MaterialMenuPanel`) so the popup's placement and resize still carry it. Each row draws
  its Material Symbol leading. Android has no hold-and-drag through a menu, so a finger lifted over
  a row chooses nothing; Save's collections take the menu's place rather than unfolding over it.
- **The zoom keeps its springs.** Expressive's motion is springs too, and the zoom's are a port
  tuned with the drag maths built on them (`docs/SERIES-ZOOM.md`); its corner is the card's,
  which keeps the book's shape.

### 5. The system (built)

- **Predictive back is on** (decision 4; `predictiveBackGestureEnabled`, which writes
  `enableOnBackInvokedCallback`), and it is why the flag was off. React Native registers its back
  callback with the activity's dispatcher only on Android 16 and later (a target of 36 on a device
  of 36); before that it relies on `onBackPressed()`, which Android 13 to 15 stop calling once an
  app opts in. With the flag alone, every back press on those versions skipped the app and left
  it, from any screen (seen on the Android 14 emulator). `modules/system-back` registers React
  Native's own callback there, the way 16 does it, as the activity comes to the front; React
  Native's exit switches it off before leaving, so nothing loops. Popups, the series layers, the
  reader and the search layer then take back in the order they always did (the latest listener
  first). Compose's sheets, menus and dialogs are windows of their own and follow the finger on a
  back swipe.
- **The home preview.** Android shows the home screen behind the app as a back swipe would leave
  it only while no back callback is enabled, and React Native keeps its own enabled for the
  activity's life. So `useSystemBackAtRoot` (`lib/back-press.ts`) hands back to the system,
  through the local module `modules/system-back`, whenever it would only leave the app: no
  navigator can go back and none of the app's listeners is up. The app's listeners all go through
  `addBackPress`, which counts them, and the lint forbids any other; expo-router's own listener
  takes back exactly when a navigator can go back, so between them that is every listener there
  is. React Native's callback is private to `ReactActivity`, so the module reaches it by its field
  (kept through minification); where it is not found, back stays React Native's and the
  Diagnostics log says so once. Screens still do not preview one another: the stack expo-router
  renders has no predictive back (react-native-screens' Stack v5 does).
- **Widgets.** The unread pill is the theme's primary with its on-primary count, as the app's is
  on Android; a Feature widget with no cover takes the system's colours, its words on the surface
  variant. Only the words over a cover's scrim stay white (`docs/WIDGETS.md`).
- **Splash** by theme: white in light, the near-black it had in dark (`expo-splash-screen`'s
  `android` and `dark`). It cannot follow the wallpaper: Android reads it from resources before
  the app runs.
- **Docs.** `docs/CHROME.md`'s Android section holds these rules; `docs/ARCHITECTURE.md` says the tab bar
  is one per platform.

## Risks

- **Host cost.** The one thing that can change the plan's shape. Measured in phase 1 before phase
  3 depends on it.
- **A beta under a beta.** `@expo/ui` builds on a beta of Compose Material 3 (1.5.0 is stable
  now), beside the react-native-screens beta the app already carries. Each `@expo/ui` bump is a
  device check.
- **React Native inside Compose.** `RNHostView` documents touch workarounds, and a `Host` nested
  directly in another's content mis-measures. The sheet is the first place this is exercised.
- **Two looks on one platform, mid-way.** Between phases an Android screen mixes Material and the
  old chrome. Phase 0's colours make the old chrome sit in the new palette, which is most of what
  the eye catches.
- **Flows.** 14 Android-only blocks in the mobile flows tap controls this work replaces (mostly the
  reader settings' segments). Each phase updates the flows it breaks; the e2e workflow is manual,
  so it has to be run.
- **Nothing here can be checked without a device.** The emulator in CI is software-rendered and
  slow; the dev-client workflow in phase 0 exists for that.

## Looking at it without a device

Each phase is screenshotted on a local emulator, including on a machine with no hardware
virtualization (a cloud container), where it is slow but works. What that takes, since none of it
is obvious:

- **The build:** `expo prebuild --platform android`, then
  `./gradlew assembleRelease -PreactNativeArchitectures=x86_64` with
  `EXPO_PUBLIC_COMICAL_DEMO_MODE=1` (mock data, no server) and `SENTRY_DISABLE_AUTO_UPLOAD=true`.
  One ABI is about a third of the native compile: 27 minutes cold on four cores, three for a
  JS-only change. Don't run the emulator beside a cold build; together they ran out of memory.
- **The image:** `system-images;android-34;aosp_atd;x86_64`. It boots in under five minutes on
  software CPU emulation, which the emulator only does with `ANDROID_I_WANT_MY_TCG=yes` and
  `-accel off`.
- **It draws nothing until told to:** the ATD images ship with
  `debug.hwui.drawing_enabled` off, so every capture is black until
  `adb shell setprop debug.hwui.drawing_enabled 1` (before the app starts; it resets each boot).
- **The renderer:** `-gpu swangle_indirect`. On `swiftshader_indirect` the emulator's own render
  thread segfaulted on Browse and the series page. `-feature -Vulkan` as well: the home
  bookshelf's WebGPU device took the emulator down, and without Vulkan the app shows the rails in
  its place.
- **Memory:** an incremental rebuild fits beside the running emulator; a typecheck or lint
  beside a build does not. One heavy thing at a time.
- **Taps are slow to land.** `adb shell input` takes seconds to start, so a chain of taps fired
  blind lands on whatever the screen has become. Capture after each step and aim the next from
  the capture; a toast has to be caught with a burst of captures started with the tap.
- **Logs:** `console.warn` in a release build reaches `adb logcat` under `ReactNativeJS`, which is
  the quickest way to see why something native-facing did nothing.
- **Quiet:** `settings put global hide_error_dialogs 1` (the system raises "isn't responding"
  dialogs at this speed), animations scaled to 0, and `pm disable com.android.bluetooth`, which
  otherwise restarts in a loop.
- **Covers** need the machine's outbound proxy CA trusted by the emulator, where there is one:
  as root, the certificate at `/data/misc/user/0/cacerts-added/<subject_hash_old>.0`. The app
  trusts user CAs (`with-user-server-network`).
- Expect a tap to take half a minute to land, and the app two to three minutes to start.

## Not in this plan

- A native top app bar on Browse and the pushed pages. Browse's waits on a bare bar that
  scrolls (react-native-screens' `transparent` does not), the pushed pages' on expo-router
  rendering Stack v5 for the root stack.
- A select mode for series cards (decision 3).
- Web and the desktop app.
