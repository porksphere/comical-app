# Home-screen widgets

What the widgets are, what a platform's implementation must do, and what it may not decide for
itself. Both platforms have them: iOS in `apps/mobile/targets/widgets`, Android in
`apps/mobile/modules/home-widgets/android`.

## What is shared and what can't be

Everything up to the drawing is one implementation, in the app's JS, and is already
platform-neutral:

| Layer | Where | Shared |
| --- | --- | --- |
| Which rows, their text, their links, the NSFW rule | `src/data/home-widgets/feed.ts` | Yes |
| Fetching, cover rendering, when to write | `src/data/home-widgets/publish.ts` | Yes |
| The feed on disk | `snapshot.json` + `covers/` (below) | Yes, as a file format |
| Storing the feed and asking for a redraw | `modules/home-widgets` | One JS API, one native implementation per platform |
| Drawing the widget | WidgetKit + SwiftUI (iOS), Jetpack Glance (Android) | No |

The drawing can't be shared. A widget is not a React Native view on either platform: iOS draws an
archived SwiftUI view in the system's process, and Android draws `RemoteViews` in the launcher's.
Expo's `expo-widgets` doesn't change that. Its layouts are written in JS, but from two different
component sets (`@expo/ui/swift-ui` and `@expo/ui/jetpack-compose`), so a widget is still laid out
once per platform. It is also ruled out here on other grounds: on iOS it reads the App Group from a
fixed Info.plist key, which a sideload signer's renamed group breaks ("Rules for a change",
below), and its config plugin adds its iOS extension whenever the app has a bundle identifier,
so it can't be taken for Android alone.

So the widgets are specified here instead, and each platform draws to the specification.

## The rule both platforms keep

**A widget decides nothing.** It draws the rows it is handed, in the order it is handed them, with
the text it is handed, and a tap opens the link it is handed. It does not filter, sort, word or
build a link. Those are decided once, in `feed.ts`, from the helpers the History and Activity tabs'
own rows use, which is what keeps a widget's row and the tab's from disagreeing.

What a widget does own: its layout per size, the wording of a row's age (it changes as time
passes, with no publish), its empty state, and the fixed strings in the table under "The widgets".

A widget makes no network request and reads nothing but the feed.

## The feed

A folder named `Widgets`, in storage the widget can read (iOS: the App Group container; Android:
the app's files directory, which a widget's receiver shares with the app).

```
Widgets/
  snapshot.json
  covers/<name>.jpg
```

`snapshot.json`:

```json
{
  "history": [
    {
      "id": "bridge:series",
      "title": "Series title",
      "detail": "Chapter 7  ·  5 / 20",
      "at": 1731300000000,
      "progress": 0.25,
      "cover": "0a1b2c3d4e5f60718293a4b5.jpg",
      "url": "comical://series?id=…"
    }
  ],
  "activity": []
}
```

| Field | Meaning |
| --- | --- |
| `id` | Unique within its list. For identity only, never shown. |
| `title` | The series' title. |
| `detail` | The row's second line, complete. May be empty. |
| `at` | When the row last moved, in milliseconds since 1970: last read (history), newest detection (activity). The widget words the age. |
| `progress` | Optional. Pages seen of the chapter being read, 0 to 1. History rows only, and only when the page count is known. |
| `badge` | Optional. How many chapters of the row are unread, as text. Activity rows only. |
| `cover` | Optional. A file name in `covers/`. Present only once that file has been stored, so a named cover can be assumed to exist. |
| `url` | What a tap opens. Opaque to the widget. |

Each list is newest first and holds at most 5 rows (`WIDGET_ROWS`), the most any layout shows. A
missing or unreadable file means nothing has been published yet and is drawn as the empty state.
A field added later must be optional, so a widget from an older build still reads the file.

Covers are JPEGs at a book's shape, 2:3, at most 400 × 600 pixels, already cropped. A widget's
process has little memory on both platforms: draw them at the size shown, never larger.

## The module

`modules/home-widgets` is the feed's only writer. A platform implements four functions:

| Function | Contract |
| --- | --- |
| `isAvailable()` | Whether the folder can be opened. False makes every publish a no-op. |
| `covers()` | The file names in `covers/`. |
| `storeCover(name, uri)` | Copy the image at `uri` to `covers/<name>`. |
| `publish(snapshot, covers)` | Delete every stored cover not named in `covers`. Write `snapshot` if it differs from the file there, and only then ask the system to redraw the widgets. Resolves to whether it wrote. |

The comparison in `publish` matters on iOS, where a redraw asked for from the background comes out
of a daily budget. Both platforms keep it so the two behave alike.

The feed is published when the app is left and at the end of a background chapter check. Nothing
else writes it, and a platform adds no trigger of its own.

## The widgets

| | Continue Reading | New Chapters |
| --- | --- | --- |
| List | `history` | `activity` |
| Rows | The History tab's newest, minus rows swiped out of it | The Activity tab's rows with a chapter still unread |
| A tap on a row | Carries on reading where the series was left | Reads the row's newest unread chapter |
| Gallery description | Pick up the series you read last. | New chapters of the series in your library. |
| Empty message | Series you read show up here. | No new chapters. |
| A tap when empty | `comical://history` | `comical://activity` |

Both come in the same three layouts. iOS has a fixed size for each. Android widgets are resized
freely, so there the layout follows the room given: Feature under 250dp wide, Strip from there
while under 250dp tall, List beyond that.

- **Feature** (the smallest size): the first row alone. Its cover fills the widget under a dark
  gradient rising from the bottom edge, with the title (two lines at most) and `detail` (one line)
  in white at the bottom, and the progress bar under them when the row has one. The whole widget is
  the tap target.
- **Strip** (the wide size): the first four rows as covers side by side, each with its title and
  `detail` on one line apiece beneath. A feed of fewer than four keeps the covers the size four
  would have, from the leading edge. Each cover and its text is a tap target.
- **List** (the large size): the widget's name as a heading, then up to five rows of a small
  cover, the title over `detail`, and the row's age at the trailing edge. Each row is a tap target.

In Feature and Strip, a row with a `badge` wears it at its cover's top trailing corner: the app's
unread pill (`UnreadBadge` in `components/card-badge.tsx`), as the app draws it on each platform:
`#2563eb` with the count in white on iOS, the theme's primary with its on-primary count on Android. In
Strip it hangs off the corner, half out of the cover, with a thin ring in the widget's background
colour, as an Activity row's does in the app. In Feature the cover is the whole widget, so the pill
sits inside its corner. The List draws none.

In every layout:

- A row without a `cover` draws a neutral tile with the title's first letter.
- A row with `progress` draws a thin bar along the bottom edge of its cover (in Feature, under
  the text).
- The empty state is the widget's name over its empty message, centred.
- Outside Feature, colours are the system's own for a widget in light and dark. In Feature the
  words are white over the cover's scrim; a Feature without a cover takes the system's colours
  too, its words on the surface variant.

NSFW is handled before the feed is written: rows of an NSFW bridge are left out unless the stored
setting shows them. A session override never applies, since it ends as the app is left and the
widget is what is on screen after that. A widget does not need to know any of this.

## Rules for a change

Continue Reading is the History tab's newest rows and New Chapters the Activity tab's unread ones,
each in three layouts. The drawing is native and written once per platform, since a widget is not
a React Native view on either: on iOS `apps/mobile/targets/widgets`, a WidgetKit extension in Swift
(added to the generated project by `@bacons/apple-targets`; `expo-target.config.js` there is its
settings), and on Android Jetpack Glance in `modules/home-widgets/android`. Everything before the
drawing is one implementation in JS. A widget reads none of the app's state, only a folder the app
writes the feed to (`data/home-widgets/`, through the local module `modules/home-widgets`):
`snapshot.json` and a `covers` folder beside it. This file is the contract both platforms
draw to: the feed's format, the module's functions, and what each widget shows in each layout. A
change to a widget is made on both platforms and here.

**The widget decides nothing.** A row's text and the link a tap opens are worked out in the app,
from the helpers the tabs' own rows use (`lib/series-links.ts`, `lib/history-sub.ts`,
`data/activity/feed-rows.ts`), so the widget's row and the tab's cannot say or open different
things. A change to what a row says or opens goes in those helpers. The link is a plain `/series`
deep link, the root route's.

**The feed is written when it may have moved while a widget could be seen:** as the app is left
(`installHomeWidgets`), and at the end of a background chapter check (`activity/background.ts`).
A widget is never on screen while the app is, so nothing writes while it is in use. The module
reloads the widgets only when the file changed: a reload from the background comes out of a daily
budget. Covers are rendered by the app to small JPEGs (a widget can't send a bridge's headers, and
its process has little memory), named for their URL so each is rendered once, and a row goes out
without its cover rather than wait on one.

**NSFW follows the STORED choice** (`hidesNsfwDurably`), never a session override: an override
lasts until the app is left, and the widget is what is on screen after that.

The rest is iOS's alone. On Android a widget's receiver runs in the app's own process and reads
the app's files, so there is no shared container to find and nothing to sign.

**The App Group's name is found at run time, never written down.** A sideload signer registers the
group under the installing Apple ID and has to rename it (AltStore and SideStore append the team
id), so `group.com.porksphere.comical` is not the group a sideloaded build has.
`SharedContainer.swift` looks for the real one where a signer leaves it: the `ALTAppGroups`
Info.plist key, then the embedded provisioning profile. The app's module compiles a copy of that
one file (`plugins/with-widget-shared-sources.js`), so the two sides cannot resolve different
folders. This is why the widgets are not `expo-widgets`: it reads the group from a fixed
Info.plist key, in the extension too, and under a renamed group the app and its widgets share
nothing.

**The IPA is ad-hoc signed with the App Group entitlement** (`build-ios-reusable.yml`, the
packaging step). A signer learns what an app asks for from the binary's signature; an unsigned
binary has none, and the group is never registered. Only the group is in it. Don't add an
entitlement a free Apple ID can't be given (push is already in the generated file, and is left out
for that reason).

## iOS

Built. A WidgetKit extension in Swift; the three layouts are the `systemSmall`, `systemMedium` and
`systemLarge` families. The App Group, how it is found under a sideload signer, and the packaging
step that makes one possible are under "Rules for a change", above.

## Android

Jetpack Glance, in Kotlin, in the `android/` directory of `modules/home-widgets`. The module's
manifest declares the two receivers and is merged into the app's, so there is no config plugin.

- **The feed** is `Widgets/` under the app's files directory. A widget's receiver runs in the
  app's own process, so there is no shared container to find and `isAvailable()` is always true.
- **Sizes:** `SizeMode.Exact`, the widget's real size. Nothing in a widget can hold a cover to its
  shape, so each layout works its covers' sizes out from the room there is. A new widget is four
  cells by two, the Strip.
- **Redrawing:** `publish` ends in `updateAll` on each widget. Glance does not reload a widget it
  is already running, so the feed is also re-read on a counter that `publish` moves
  (`WidgetStore.version`).
- **Ages:** Glance has no text that counts on its own, so the age is worded when the widget is
  drawn, and `updatePeriodMillis` (thirty minutes, the least Android allows) redraws it.
- **Covers:** decoded down to about the size drawn, and the same bitmap is used wherever a cover
  appears. `RemoteViews` carries bitmaps to the launcher by value and rejects an update whose
  bitmaps are too large in total.
- **Colours** are the system's dynamic ones (`GlanceTheme`), the wallpaper's on Android 12 and
  later, the unread pill included; only the words over a cover's scrim are fixed, in white. The
  launcher rounds the widget itself on Android 12 and later. Earlier versions draw it and its
  covers square.
- **Taps** start an `ACTION_VIEW` intent on the row's `url`, which the app's own `comical` scheme
  receives.

One class per widget (`HistoryWidget`, `ActivityWidget`), never one class given a feed: Glance
finds a widget's instances by its class, and two receivers sharing one would each be updated with
the other's feed.
