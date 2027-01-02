# The reader

How a page is fitted, zoomed, turned and decoded. Read it before changing anything under
`apps/mobile/src/components/reader`.

## Reader zoom: a page has a REST, and the box it is drawn in never changes

Both paged readers (`use-zoomable.ts` on native, `paged-reader.web.tsx` on web) share
`page-geometry.ts`, which answers two questions about a page from its picture's real dimensions:
the box the picture occupies at 1× (what every pan is clamped to — a zoomed page stops at its own
edge, never slides on into its letterbox), and where the page RESTS. The page fit is `auto`, or
an AXIS — `fit-width` or `fit-height` — where the other axis is whatever the picture's shape makes
it. There is no "fit page": on any screen that is just whichever of the two is smaller, so
fit-width already shows an ordinary page whole on a phone and fit-height shows it whole on a
landscape tablet. `auto`, the default, is the device-independent one: every page whole, and a
SPREAD alone — a picture wider than it is tall — lifted to fit-height and panned sideways, since
it would otherwise lie as a strip; and its mirror, a stitched STRIP of panels (more than
`STRIP_ASPECT` times as tall as wide), laid to the width and panned down from its top, since whole
it is a sliver a few points wide (`stripsUnder`). An ordinary page is never scrolled under it on
any screen.

**A page that fits is drawn in the contain box, under either axis, and that box is the viewport's
size and never changes.** That is the whole reason the reader doesn't shift: a box sized from the
picture's aspect is sized from a GUESS until the picture arrives, and re-centring it then moves
the page (that was built, as the fit-width default, and was the "page shifting around"). Only a
strip — a page that overflows the height under fit-width, or a stitched strip under `auto` — is
drawn in a box its own height (`stripGeometry`; under `auto` the page remounts once its shape says
it is one, so its decode is made against the strip's box, not the screen's), centred like every other box and panned DOWN by the same gesture that pans a
zoomed page, from its top, with the same momentum and the same hand-off to the pager for a
sideways drag. (It used to have a gesture of its own, composed alongside the pager's swipe rather
than blocking it and with no momentum: a thumb drag that started slightly diagonal turned the
page, and one that didn't stopped dead on release.)

The fit itself is a TRANSFORM over that box, the rest. Most pages rest at 1×. Under `fit-height`
every page whose height fit buys more than `FILL_HEIGHT_MIN_GAIN` over contain rests scaled to the
viewport's height, at the edge reading starts from (left for L→R, right for R→L), and reads by
panning sideways; a page near the screen's own shape rests whole, so nothing is zoomed a few
percent for a few points of pan. Under `fit-width` nothing rests zoomed: a spread lies as a strip
across the middle there, and the `switch-fit` double-tap is how it is read. (Laying the page out
at its fit size instead, with the transform at 1×, was built and pulled back out: the box then
changes on load and on every fit switch, the transform lands a frame after the layout, and each
of those is a pop. A `smart` fit — an axis chosen per page from its shape — was pulled too.)

**A rest that follows from the picture's shape is applied BEFORE the render that carries it**
(`settle`, called from `onLoadDims` ahead of the state update), so a page is drawn at rest from
its first frame; a rest that moves under a picture already on screen — a fit switched, the
entrance settling — is animated, and that zoom IS the `switch-fit` double-tap: one gesture that
fits the axis the page does NOT currently fill (`otherFit` — from `auto` that depends on the
page), a zoom in where the other axis has room and a zoom out where it overflows. It is aimed at
the TAP: the content under the finger stays under the finger, clamped to the new rest's bounds,
rather than the page landing at its reading edge. And it is an OVERRIDE (`fitOverride$`), never a
write to the setting — from `auto` there is no single axis to write, and a double-tap is a
moment's choice: it holds across page turns, and the next double-tap, choosing a fit in the sheet,
or leaving the reader clears it.

Nothing locks the vertical axis. At fit-height the content's vertical overhang is zero, so the
clamp is what holds it — the same clamp that stops a 2.5× page drifting into black. Don't add a
rule for it.

A page resting zoomed still has to be LEFT. Its side-zone taps stay live and TURN, exactly as
they do at 1× — they never pan a step first (that was tried, and is not what a reader tapping
"next" asked for). And it is still SWIPED between, the way every native reader does it: the
pager's scroll is never frozen for a zoom but BLOCKED behind the page's pan, which decides on the
UI thread (manual activation, after a short deadzone) whether the drag has anywhere to go. A drag
that can pan activates and cancels the scroll; a drag past the edge the page already shows, or on
an axis it doesn't overflow, FAILS, and the scroll takes the same touch and slides to the next
page. So a spread is read by dragging to its far edge, and the next drag turns. (The first cut
froze the scroll and let a release past the edge JUMP the page; the slide is what the hand-off
should look like.)

Double-tap toggles between the rest and a magnification of it (`DOUBLE_TAP_SCALE × rest`, capped
at `WIDE_ZOOM_HEADROOM × rest` for a page whose rest is already above the old `MAX_SCALE`) — or,
under the `switch-fit` double-tap mode, flips `pageFit` to the other axis (`onDoubleTap`). Either
way a page that is NOT at rest goes back to rest first, so the toggle is always read against a
settled page. Pinching OUT below a spread's rest is allowed, down to 1×, for a look at the whole
thing.

Only the ACTIVE page reports `onZoomChange`. A page leaving the screen is put back to rest
silently and the page arriving reports its own rest on activation; the old arrangement, where the
leaving page reported `false`, would race the arriving spread's `true` in the same commit, in tree
order rather than reading order. A page under the pager's `standby` (the entrance, the collapsed
strip) rests at 1×, to match the poster over it, and zooms to its rest once primary.

## Page curl: a picture of the pager, turned over it

`pageTurn: 'curl'` (Reader settings → Page turn, native only) turns pages as paper curling over,
in single and two-page reading. The pager itself never animates a curl: scrolling is OFF under it,
and a turn is drawn by Skia over a list standing still (`components/reader/use-page-curl.tsx`),
from pictures of the two cells the turn runs between (`makeImageFromView` on each cell's wrapper),
so it turns exactly what was on screen — zoom, fit and all. When the turn lands the list JUMPS to
the spread turned to, under a curl that by then shows exactly that spread, and the curl goes two
frames later. Taps and keys come in through `PagedReaderHandle.turnTo`; a drag is the curl's own
pan, beside the edge pan and blocked by a zoomed page's pan exactly as the scroll is. Under Reduce
Motion, and in the standby strip, it is the slide.

All the geometry (`page-curl-geometry.ts`) is in TURN space, where the leaf lies right of the spine
and goes left; a turn the other way across the screen is the same turn mirrored, and the effect
(`page-curl-shader.ts`, SkSL, checked pixel for pixel through CanvasKit in its test) samples the
pictures through the same flip. A two-page leaf is the page on the side the turn starts from, both
sides printed; a lone page is paper, and turning BACK brings the previous page over the current one
(the forward turn played in reverse). The leaf is bound at its spine — the pull is held inside the
discs that keep the spine's ends down — and its corners are the screen's own wherever the page
reaches into them (`concentric`, the rule iOS 26 rounds nested shapes by), read per corner by the
local module `modules/screen-corners` (iOS 26's concentric corners, else the screen's one radius;
Android's rounded-corner insets), so a folding phone's hard edge stays square. On dark paper —
a black page, or one still loading — dark ink and shadows draw nothing, so there the outline is
light, the roll catches a highlight and the shadows' screentone is grey dots, switched dot by dot at
the brightness where both stand out alike; light paper draws exactly as it did. Pages that don't
fill their halves meet at the spine by default: a drawing across both pages stays whole. The
`spreadFill` reader setting (native only) fills a spread's spare width from the pages themselves:
`sides` keeps the pages at the spine and fills each outer side from its page's outer edge, `middle`
moves each page against the screen's edge and fills the gutter from their inner edges
(`components/reader/spread-gutter.tsx`, `halfLayout`). A fill is one solid colour, the most
frequent along the edge it is beside (colours bucketed, so paper speckle counts as one): the gutter
one colour across both pages' inner edges, each side its own page's outer edge. It is read off the
page as published — expo-image's original on disk (`getCachePathAsync`), or a downloaded page's
file — shrunk by the platform's decoder (expo-image-manipulator, off the main thread; Skia's own
decoders don't read AVIF) and read with Skia on the JS thread, never the UI thread the turns are
drawn on. It is drawn inside each page's half, so under the curl
a filled spread's leaf is the whole half, page and fill (`halfPageBox`): the fill turns with its
page, and the leaf never hinges in empty space.

**What keeps the curl responsive — don't undo any of it.** Each of these was a stall, a freeze or a
missing turn before it was a rule:

- Everything a turn draws comes from the UI thread: the pictures are staged by cell in a shared
  value, the armed turn names its cells by key, the landed turn is held there, and the next turns'
  plans are handed over at the landing. A turn waiting on a React render was 40–120ms of nothing.
- A derived value follows only the shared values read directly in it, never through a helper it
  calls: through one, the curl kept drawing a replaced, disposed picture (black, or nothing).
- A cell's picture (`makeImageFromView`) stops the main thread — the curl's own — for 30–100ms.
  Never take one while anything moves: they are taken at a landing, while the landed spread lies
  flat, or once nothing moves and no finger is down (`whenStill`), and kept until the cell changes,
  not for a set time. A scrub draws its own pictures off the main thread (`scrub-pictures.ts`).
- A picture goes only after the UI thread has drawn without it, and only a cell that has really
  unmounted forgets that its pages have drawn (a new ref every render runs the old one's cleanup).
- The JS side cleans up after a landing a frame and more late: what it clears, it clears on the UI
  thread, and only the turn that landed (`putAway`).
- A scrub's turns run on their own clock after the scrubber (`SCRUB_MAX_SPEED`), and never wait on
  a picture: each pair is handed over at once with one shared blank sheet for any page not drawn
  yet, and again with the pages once they are; only the last turns before the scrubber wait a
  moment for them. A stand-in drawn per page (its placeholder) held enough memory to run out.
- A scrub's pictures are drawn from the pages on disk first, and only a page that wasn't there is
  fetched: a fetch asked for first, of pages already there too, took half a second a pair.
- The pager stands still under a scrub and the release jumps it to where the turns land. Moved
  with the scrub — under the finger, or a spread at a time after the turns — it mounted and
  rendered dozens of times a second, and the JS thread the pictures are drawn on stalled.
- More than `SCRUB_CAP` turns behind, the turns finish the one under way and cut, between two
  spreads lying flat, to a few short of the scrubber, once the pair they land on is in. Every page
  turned ran on for seconds after a fling; the cut that dropped the turn first showed the pager.

The scroller standing still under the curl is also what stops holding off iOS 26's swipe back from
anywhere on a page: the slide's UIScrollView claimed every sideways drag first, so the reader never
noticed it was on (react-native-screens turns it on by default there). The reader turns it off
(`fullScreenGestureEnabled: false`); its swipe away is the swipe down and the edge's. A drag that
doesn't turn — another gesture took it, it was too steep, the JS side or the pictures lagged — goes
in the Diagnostics log as `page-curl`, which a development build also prints to Metro, along with a
line for every drag.

## A chapter of prose is read by another reader, and a web view lays it out

A chapter listed with `content: 'text'` has no pages: it has blocks (`getChapterText`), and the
number of pages they come to is not known until they are laid out on this screen at this type
size. So it is not the image reader's to read. `SeriesReaderPage` mounts `TextReaderPane` in
`ReaderPane`'s place once the chapter list says what the chapter is (`useSeriesRead`'s `content`),
and only a bridge with the `text` capability is ever asked: for every other bridge the answer is
pages, with nothing to wait for.

The page is the system's own text. `text-chapter-html.ts` builds one document for the chapter and
a web view lays it out (`text-pager.tsx`; a frame in a browser, `text-pager.web.tsx`), which is
what makes its text selectable, looked up and read aloud like any other on the device. Rules that
hold it together:

- **A source's text is only ever data.** The blocks go into the document as JSON and are built as
  text nodes by the document's own script. Nothing a source wrote is parsed as markup, and the
  document's policy lets it ask for nothing from anywhere.
- **The document turns its own pages.** CSS columns break the chapter into pages; a drag is
  followed in the page and the slide is the page's, so a turn never waits on a message to the app.
  The app hears where the reader now stands, a tap in the middle, a turn past either end, and
  whether text is selected. A drag that is mostly up or down is not the page's: it is the screen's
  swipe away.
- **Two leaves, because a flow shows one stretch of itself.** The chapter is flowed twice. One leaf
  is the page being read, and the only one selected from; the other is the page being turned to.
  Vertical text stacks its pages downward and still turns sideways, which one flow could not do.
- **The document is built once a chapter.** A new size, margin or colour is sent to it (`set`) and
  it lays itself out again around the text that was at the top of the page. A new document would
  be a blank frame and the place lost.
- **The page is a book's.** Two pages to a view have one side margin between them, not two: a
  turn moves the rows by less than a screen (`viewOf`), and the gutter is never narrower than a
  margin, which is what keeps the next view's first column off the screen. The screen's own insets
  at the sides are counted inside the margin, not added to it, and only up to what a cutout takes
  (`sideMargin`): the rest of a wider one is a bar the system draws, which goes when the reader's
  bars do. A camera set in the screen is not in those insets at all where a bar stands over it (a
  folded screen's is inside its side bar's), so where the system says what it covers
  (`UIView.reservedRegions`, iOS 27.1, through the local module `modules/reserved-regions` and
  `useOcclusions`) the page is cleared of exactly that (`clearOf`): the edge that clears it by
  least is moved, by what takes the type out from under it and no more (half the first line's
  leading may lie under). What is cleared is the hardware, a region's frame less its `margins`:
  those are room for touches, fifteen points a side on a device, and a page set around them
  started a line and a half low. The folios do not move with the rows: a head or a foot is short
  and centred, stays where it was set, and is drawn in from both sides where the hardware lies in
  its band. What the system reports while the reader's bars are up is held back until they go
  (`OcclusionReporter`): its status bar counts as covering the page too, and a page set around
  that was set anew, and pictured anew for the curl, each time the bars came and went. Each page carries its folios, the
  chapter's name over the rows and the page's number under them, drawn by the document so that
  they turn with the page. The name is put away while the reader's bar is over it (`chrome`),
  except under the system's bar on iOS, which for prose carries no title and so has nothing to
  say twice: the name on the page stays, between the bar's items;
  "Page count when hidden" turns both off.
- **There is no bottom chrome.** A page of prose is not scrubbed through and carries its own
  number, so neither the navigator nor the page count is drawn over it. Where the read stands is
  still said outside the document, unseen (`reader.text.page`): for a screen reader, and for a
  flow, which cannot read inside the web view.
- **A book published whole is numbered through; a chapter released on its own is numbered alone.**
  Which it is is the bridge's to say (`Chapter.book`, the same on every chapter of one book):
  nothing else tells a volume's chapters from a serial's. A book's pages exist only as some screen
  sets them, so they are counted here: the pager is handed each other chapter's text, nearest
  first, and sets it in a leaf nobody sees (`reader.count`, in the copy that is pictured where
  there is one), and when the last is counted the folios change from the chapter's count to the
  book's (`useBookPlace`, `reader.book`). Counts are kept while the app runs, by book and by
  layout (`bookCounts`), so the next chapter opens numbered and a screen folded back finds its
  count. Every count carries the layout it was made on (`stamp`): one made before a change of
  size or type is of other pages and is dropped. A picture not yet loaded is counted at no height,
  so a book with plates may be a page out until its chapters have been opened.
- **The copy that is pictured does one thing at a time.** A picture is of what the web view has on
  screen (`afterScreenUpdates` off), so one taken while it was still drawing a chapter set anew, or
  busy counting another, was of the page it showed before: the curl then turned to the page
  already read, and the real one popped in when it landed. Setting anew, counting and picturing go
  through one line in the pager (`inLine`), a new layout is given two frames to reach the screen
  before the first picture of it (`settled`), and renumbering (`reader.book`) moves no page. A
  document still loading when the layout changed is told it as it comes ready (`catchUp`).
- **A chapter is a document of its own, and the turn between two is still a page turned.** A
  chapter's pages are counted only once it is laid out, so chapters are not stitched into one run:
  each has its own document and its own pane, mounted anew (`paneKey`). What joins them is one
  page of each neighbour. Their text is fetched ahead, and the document lays each out in a leaf of
  its own (`around`), kept at the page a turn off this chapter's end comes to: the next one's
  first, the one before's last. That page is turned to like any other, by the slide, the drag or
  the curl (to the curl it is one more page: `lead` in `TextPager`), and once landed on is
  reported (`cross`).
- **The chapter arriving opens UNDER the one left** (`TextReader`). A new pane is an empty page
  until its document has laid out, so the pane left, which already shows the arriving chapter's
  page, stays over it until the new one says it is drawn, and for no longer than `HOLD_MS`. The
  new pane goes before it among the children, so the one left is never moved: a web view moved may
  be drawn anew. A neighbour set otherwise than this chapter (another language, lines running the
  other way) is not laid out here, since its page here would not be the page its own pane opens
  on; nor is one whose text has not come. The turn past that end asks for the chapter as before
  (`edge`), and it opens on its paper.
- **What a neighbour's page here does not have** is its marks: a passage highlighted on the first
  page of the next chapter is painted when that chapter's own pane is drawn, a moment after the
  turn.
- **Where the read stands is a page of so many, as for pictures**, so History and the chapter list
  read it unchanged. The count is this screen's. Opened where the chapter comes to another count,
  the same share of the way through is found (`startPage`).
- **The book's contents are opened from the reader's bar, for pictures and for prose**
  (`ReaderContents`, the list button; not for a series without chapters, nor in a sequence): its
  chapters, what the reader saved of it, and, for prose, what the reader highlighted. Its
  chapters are the ones the reader would be walked through: one of each in the language being
  read, the copy `pickVersion` gives (`chaptersAsRead`). The chapter being read is marked and the
  list opens on it, which is why a row's height is fixed: where it lies is known before anything
  is laid out, and only the rows near it are mounted until the sheet is up. A chapter picked opens
  at its start, as one picked from the details does. No page numbers stand beside the chapters of
  a book of prose: a chapter's pages are counted only when it is laid out.
- **What was saved of the series is in its contents, and is the reader's bookmarks** (`SavedList`):
  its saved pages and chapters, in reading order (`savedInReadingOrder`), a page with its picture
  where the chapter's page list gives one (`useCollectedPageUris`, one request a chapter). One
  pressed opens its chapter at that page, by the explicit-jump path, also within the chapter on
  screen. A stale item is listed and goes nowhere, as everywhere else.
- **A book of prose's contents have its highlights too, and a passage picked is where the reader
  goes.** The list (`PassageList`) is the library's passages for the series,
  under each chapter in the chapters' order. A passage of the chapter on screen is shown by `reader.show(place)`,
  which finds the page the point is on in the layout as it stands; one of another chapter opens
  that chapter with the point as its start (`ReadTarget.place`, `TextStart.place`), since a page
  number noted on one screen is not the page on another.
- **A downloaded chapter of text is one file: its text, as the bridge answered for it.** An
  enqueue says the chapter is text (`content`), and the host fetches that one file from its own
  text route where a chapter of pictures has its pages resolved (`@comical/downloads`). The reader
  is given the kept text before the source is asked (`getChapterText`), so the chapter reads with
  the network off, and the text is laid out here as any other: a download holds no page count and
  no type.
- **While text is selected the screen's swipe away is held off**, as it is for a zoomed page: the
  drag that moves a selection's end is not the reader leaving.

The image reader's settings (fit, mode, direction) do not apply to it: text runs the way it is
written, rows turning to the left and columns to the right. Its own are the type's (size, face, line spacing, justification) and the paper's, in the
same sheet (`useReaderSettingsForm`'s `text`); `text-type.ts` turns them into the layout the
document is sent. The faces are the system's, and nothing is bundled. The bars over the page and
the status bar are coloured against the paper, which need not be the app's light or dark.

### A highlight is a passage kept by the library, painted over its words

The menu over selected text has two items of the app's: Highlight, and Add Note. On a phone they
are added to the system's own menu, ahead of Copy and Look Up (`modules/selection-menu`); a browser
raises no menu the app could add to, so there the document raises a small one of its own
(`ownMenu`). Either way the document is asked what was selected (`pick`) and answers with a
passage: where it starts and ends, and its words.

- **A passage is a collection item of the library's**, beside the saved series, chapter and page
  (`@comical/library`'s `passage`). So it syncs, is in a backup, follows its chapter when that is put
  up again under a new id, and is the reader's for good, not this screen's. `useChapterPassages`
  asks for a chapter's once, and shows a change before the library has answered.
- **Where a passage is, is counted in the text, not on the page**: which block, and how many of its
  characters come before, readings beside characters not counted (`placeIn`). A new type size or
  another screen moves nothing.
- **It is kept with its own words, and those are trusted over its place.** Where the words are no
  longer at the place (the source changed the chapter), they are looked for and the mark is painted
  where they are; where they are gone it is not painted, and is still kept.
- **Painting a mark changes nothing about how the text is set.** It is a CSS highlight over ranges
  of the text, in both leaves, so no line breaks differently and no page count moves, and the copy
  of the chapter the curl pictures paints the same marks. A web view from before highlights could
  be painted keeps its marks unseen.
- **Marks do not overlap.** A selection that touches marked passages grows over them and takes
  their place, and their notes.
- **A tap on a mark is the mark's**, not the page's: it opens the menu that edits its note or takes
  the mark away, and turns nothing.

### The curl over text turns pictures of a second copy of the chapter

The curl is the same curl as the image reader's: `PageCurl`, its geometry and its drag, with one
thing taken out. **The curl's shadows are screentone only over pictures.** Dots on a page of type
read as dirt, so over text the same shade is laid on evenly (the effect's `screentone` uniform; not
`shade`, which also takes the outline and the turn's fade).

**Prose has its own page turn setting** (`textPageTurn`, Reader settings → Page turn, native only),
apart from the image reader's, with three turns. All three are the one turn — the same pictures,
the same machine, the same drag and the same hold where it landed (`useTextCurl`'s `style`) — drawn
three ways:

- **Curl** is the curl above.
- **Soft curl** is that curl with the stage lighting taken out (the effect's `soft` uniform): the
  leaf's back is the page's own ground, read off its top margin and a shade off it, in place of white
  paper, and the shadows, the light on the roll and the outline are a fraction of what they are. On
  a black page the curl's back is a sheet of white paper; the soft curl's is the page. **The type
  still shows through the back**, at `SOFT_THROUGH` of its strength: with a plain back the leaf read
  as a flap of card, and it is the type seen from behind that makes it the page turning.
- **Slide** is the page leaving as a flat sheet and uncovering the next (`page-slide.ts`,
  `page-slide-shader.ts`, `page-slide-view.tsx`). Its figures are measured off the system's own book
  reader, frame by frame, and are listed at the top of the effect: how far the page beneath is set
  back and how it is dimmed, how the sheet's ground is lifted off black, its hairline, its round
  trailing corners (the display's). The sheet follows the finger one for one; let go, it closes on
  its end as a spring with no bounce does, carrying on at the finger's pace (`slideSettle`). The
  whole screen is one sheet, two pages on it or one, so the machine is told there is one page to a
  screen. Nothing of the sheet's lift, hairline, shadow or corners is drawn with it at rest over the
  page: the effect comes up over the page and goes again with nothing to see, as the curl's does.
  Light paper has no black to lift off, so there the sheet casts a soft shadow instead; that half
  is not measured, it is drawn to match.

Reduce Motion, and anywhere no pictures can be taken, turns the document's own way (`turn: 'plain'`
to `TextPager`), whatever the setting says.

The curl turns pictures, and a web view gives a picture only of what it is showing. So the page
turned TO has to be showing somewhere before the turn. It is not shown in the web view being read:
that would mean covering it, moving it, picturing it and moving it back on every rest, with the
selection and the reader's place in the way. **A second web view holds the same chapter under the
first** (`text-pager.tsx`'s understudy), unseen and untouched; it is put at a page, says when that
page is drawn (`drawn(token)`, two frames after it was asked), and is pictured
(`modules/web-view-picture`: the web view's own snapshot on iOS, the web view drawn into a canvas on
Android, since Skia's picture of a view has nothing of a web view in it on Android). The page read,
the one ahead and the one behind are pictured whenever the reader comes to rest, so a drag is drawn
from its first frame.

- **What is pictured and when the page under the curl moves is `TextCurlMachine`'s**, a class with
  no React and no UI thread in it, so it is tested as it runs (`text-curl-machine.test.ts`).
  `useTextCurl` is the UI thread's half: the drag, the turn finishing, the turn held where it landed.
- **The page being read moves only once a turn is certain**: a tap's as the curl comes up over it, a
  drag's when it is let go far enough over. It is sent there with no slide and says when it is
  drawn; until then the curl stays where it landed, flat, which is the same picture.
- **A turn is never held up for a picture.** Without both of its pictures it slides, as the document
  turns its own pages, and so does every turn where none can be taken: a build without the module,
  and a picture of one flat colour (`readPicture`), which is a web view that was not drawing, not a
  page.
- **While the curl turns the pages the document turns none** (`hostTurns`): it follows no drag and
  reports a tap at a side instead of turning for it. Otherwise both would answer the same finger.

### Telling what a turn over text did

A turn that draws the wrong page looks the same whatever got it wrong, and none of it can be seen
from outside the device. Two things say which:

- **Every picture is fingerprinted** (`printOf`: the brightness of a few thousand of its pixels),
  always. A picture that comes back with the print of ANOTHER page's picture is that page, still on
  the copy's screen when the snapshot was taken (the snapshot is of what has reached the screen,
  and is not held for an update). It is taken again, a little later each time, and after `RETAKES`
  the turn slides instead. Each is a line in Settings → Diagnostics, category `text-turn`, as is a
  picture the copy never answered for and one that came back blank.
- **With the gesture trace on** (Settings → Diagnostics → Gesture trace), every step of a turn is a
  line tagged `turn` on the trace's one timeline: the machine's (`ask`, `tap`, `plain` for a turn
  the document made itself, `commit`, `show`/`shown`, `at`, `resync`, `forget`, `picture.in` and
  why a picture was dropped), the UI thread's (`arm` with whether both pictures were staged, `rest`
  with whether the turn is held, `drawn` with whether that let it go), and the pager's (`page`,
  `picture` with its print and how many tries it took). And the page being read is pictured too and
  set against the picture a turn draws of it: `rest` as its picture comes in, `landed` as a turn
  lets go of it and `landed.later` six frames on, each with how far `apart` the two are and which
  page's picture what is on screen `looksLike`. Apart past `OTHER_PAGE` is also a `text-turn` line.
  Off, none of the tracing runs and the page being read is never pictured.

Reading it: `picture.stale` is the copy pictured before it had drawn. `landed` apart and
`landed.later` together is the page let go of before it reached the screen. `rest` apart is a
picture that is not of the page it is filed under. `plain` where a curl was expected is a turn
whose pictures were not in. `resync` is the page being read not where the turn sent it.

## Downsampling is the reader's choice, not expo-image's default

`allowDownscaling` defaults to TRUE, so every page was already being decoded at the size of its box
before anything here said so. That default is right for a cover and only half right for a reader,
because a reader magnifies: zoom is a TRANSFORM on an ancestor (`useZoomable`), so the `<Image>`'s
bounds never change and nothing re-decodes — a page pinched to 4x is a box-sized bitmap blown up,
and a spread resting at `restScale > 1` is soft before you have touched it. A tiling image view escapes
this by decoding tiles again as you zoom in; we can't, so it is a reader setting instead —
`downsample`, on by default.

`enforceEarlyResizing` is the iOS half and is not cosmetic. Without it SDWebImage decodes the page
at full size and expo-image redraws it smaller AFTERWARDS, so the peak never drops and the
full-size copy stays in the memory cache beside the one being drawn. It is passed ONLY where the
box is exact at request time — it reads the view's bounds when the load starts and never
re-decodes when they change — which means `fit="contain"` and never `fit="width"`, whose height is
a guess (`DEFAULT_ASPECT`) until `onLoad` reports the real aspect. Android needs none of it:
Glide's `ContentFitDownsampleStrategy` already downsamples during the decode.

Neither half covers a strip NARROWER than the view: `shouldDownscale` requires the image to exceed
the view on BOTH axes, so an 800x10000 webtoon page is decoded whole on every platform. That one is
`page-slicing.ts`'s.

## A stitched strip is CUT UP, because Android can't draw one

A bitmap longer than the driver's `GL_MAX_TEXTURE_SIZE` cannot be uploaded as a texture at all:
hwui logs "Bitmap too large to be uploaded into a texture" and draws NOTHING. No exception, no
`onError` — a blank page, and the reader has no way to find out. It is the failure behind every
"black screen on long strip" report a webtoon reader collects.

It is not rare. A sample of long-strip pages (90 pages, 13 titles) found a median page 760x5508
and **a third of pages over 8192 tall**, clustered by TITLE rather than scattered — 7 of 13 titles
had one, and within those most pages did, so an affected series is blank *everywhere* while its
neighbours are perfect. Eleven pages sat at exactly 10000, which is an upload ceiling and not a
preference: the distribution is censored, and a source without that cap goes higher. A platform
that slices its own pages never shows it (one cuts everything to 800x1280); it comes from
pages stitched into one picture before they were uploaded.

So `page-slicing.ts` cuts a page that can't be drawn into equal pieces that can, and
`use-sliced-page.ts` performs the cut. Three things about it are load-bearing:

- **`MAX_DRAWABLE_PX` is 4096, not the 8192 most phones report.** The limit is the driver's and
  there is no floor to it. A cap that is wrong is worth nothing, because the page it is wrong about
  is blank and silent.
- **The strip test (`height > width * 3`) is not redundant with it.** Without it a genuinely huge
  single page — a spread scanned at 300dpi — would also be cut, putting a seam through artwork
  drawn to be seen whole. Nothing drawn as one picture is three times taller than it is wide.
- **It runs off the already-loaded page, and one page at a time app-wide.** Deciding earlier means
  knowing the picture's shape before it arrives, which costs a decode or a range request on every
  page in the chapter to serve the few that need it. The queue is because a cut holds the whole
  picture and its pieces at once, and a reader windows several rows ahead.

The cut is only applied where the picture FILLS its box (`fillsBox`) — a `width` row, or the paged
reader's strip box — since only there do bands that tile the box add back up to the picture. A
contained page in a viewport-sized box is excluded and doesn't need it: containing a tall picture
is the exact shape `shouldDownscale` already decodes down.

**ANDROID ONLY, because Android is the only platform that can't draw one.** A browser tiles a large
image itself and iOS renders a 10000px page correctly. Running it everywhere was tried and crashed
the reader on a long-strip chapter: a cut costs a SECOND full decode of the biggest picture in the chapter
plus its pieces, alive together, on top of the copy the view holds and the full-size one in
expo-image's memory cache — so on a platform with nothing to gain it only raised the peak. The
"it also bounds per-slice memory" argument for doing it on iOS was simply wrong, in the direction
that matters. Where the page draws, leave it alone.
