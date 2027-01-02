/**
 * A whole chapter of text as one document that turns its own pages: what the text reader puts in
 * a web view on a phone, and in a frame in a browser.
 *
 * The chapter is flowed twice, into two leaves the size of the screen. One is the page being
 * read, and the only one that is ever selected from. The other is the page being turned to: a
 * turn slides the two across together, then the first takes the new page and the second is put
 * away, in one frame. It takes two because a flow can show only one stretch of itself, and
 * vertical text stacks its pages downward while they are turned sideways.
 *
 * The drag that turns a page is followed here, in the page, so the leaves keep up with the finger
 * without a message crossing to the app for every move. A drag that is mostly up or down is left
 * alone: it is the app's.
 *
 * To the app, as JSON through `ReactNativeWebView.postMessage` (or to the parent window):
 *   { type: 'ready' | 'page', page, pages, columns, stamp, painted }  laid out, or now at another page
 *   { type: 'counted', token, columns, stamp }               asked for with \`count(token, blocks)\`: the pages
 *                                                      that text comes to, set as this chapter is
 *   { type: 'tap', zone: 'left' | 'center' | 'right' } a tap that turned nothing
 *   { type: 'drawn', token, page, pages }              asked for with \`drawn(token)\`: what the
 *                                                      document showed by then is on the screen
 *   { type: 'edge', step: 1 | -1 }                     a turn past the chapter's last or first page
 *   { type: 'selecting', on }                          text is selected, or no longer
 *   { type: 'picked', key, from, to, text, absorbed }  an item of the menu over the selection was
 *                                                      picked: the passage it was picked for
 *   { type: 'mark', key, x, y, width, height }         a tap on a marked passage, and where it is
 * From the app, `window.reader`: `turn(step)`, `go(page, animated)`, `show(place)`, `set(options)`,
 * `drawn(token)`, `marks(list)`, `pick(key)`, `chrome(on)`, `around(step, chapter)`, `book(where)`,
 * `count(token, blocks)`. A browser's parent posts `{ reader: <one of those>, args: [...] }`
 * instead.
 *
 * Each page carries its folios, as a printed one does: the chapter's name over the rows and the
 * page's number of the chapter's under them (of the whole book's, where the app has counted the
 * book and says where the chapter lies in it: `book`), and, two pages to a view, how many pages are left
 * over the second. They are part of the page and turn with it. Those over the rows are put away
 * while the app's bar is over them (`chrome`).
 *
 * A marked passage (`TextMark`) is painted over its words, which changes nothing about how they
 * are set. It is kept by where it is in the text and by the words themselves: where the words are
 * no longer at that place, they are looked for, and a mark whose words are gone is not painted.
 *
 * The chapters either side, where the app has them (`around`), are each laid out in a leaf of
 * their own and kept at the page a turn off this chapter's end comes to: the next chapter's
 * first, the one before's last. A turn there is a turn like any other, to page `pages` or page -1,
 * and once landed is reported as `cross`: the app opens that chapter, at that page, in a document
 * of its own under this one.
 *
 * With `hostTurns` the app turns the pages itself, by a picture of each drawn over this document
 * (the page curl): no drag is followed here, and a tap at either side is reported, not turned.
 */
import type { TextBlock } from '@comical/contract';

import { FOLIO } from '@/components/reader/page-clearance';
import { cssColor, FLOW_SCRIPT, FLOW_STYLE, scriptJson } from '@/components/reader/text-flow';

/** A point of the text: which block, and how many of its characters come before. */
export type TextPlace = { block: number; offset: number };

/** Where in the chapter to open: a page counted against how many there were when it was noted
 *  (the chapter is laid out anew, and may come to more or fewer), the last page, or the page a
 *  point of the text falls on. */
export type TextStart = { page: number; of?: number } | 'last' | { place: TextPlace };

/** What `window.reader.set` may change on a document already laid out. The page being read stays
 *  the one holding the text that was at its top. */
export type TextChapterLayout = {
  /** The screen, in points. */
  width: number;
  height: number;
  /** Space kept clear at the sides, the top and the bottom. */
  marginX: number;
  marginTop: number;
  marginBottom: number;
  /** What the name over the rows and the number under them give up at each side, to stay out
   *  from under a part of the screen the device covers, and how far the rows were moved from
   *  them for the same reason: the folios stay where they were. */
  headInset?: number;
  footInset?: number;
  headLift?: number;
  footDrop?: number;
  /** Pages of rows lying side by side. Vertical text is always one. */
  perView: 1 | 2;
  /** Whether the pages carry folios, and the name they carry: the chapter's. */
  folios: boolean;
  title: string;
  /** A CSS font-family list. */
  font: string;
  fontSize: number;
  lineHeight: number;
  /** Lines set flush at both sides. */
  justify: boolean;
  color: string;
  background: string;
  /** Whether a tap at either side turns the page, rather than being reported. */
  tapTurns: boolean;
  /** How long a turn slides for, in milliseconds. 0 is no slide. */
  turnMs: number;
  /** The app's name for everything here that decides where a page breaks. It comes back with
   *  every count of pages, which is how a count made before a change of layout is told from one
   *  made after. */
  stamp: string;
};

/** A passage the reader marked. `key` is the app's name for it, handed back when it is tapped. */
export type TextMark = { key: string; from: TextPlace; to: TextPlace; text: string; note: boolean };

/** The items of the menu over a selection. */
export type TextPick = 'highlight' | 'note';

/** Where a chapter lies in the book it is of, in pages as this screen sets them: how many come
 *  before its first, and how many the book has. */
export type TextBook = { start: number; total: number };

/** A chapter beside the one being read: its text, and the name its pages carry. */
export type TextNeighbour = { blocks: TextBlock[]; title: string };

export type TextChapterOptions = TextChapterLayout & {
  blocks: TextBlock[];
  vertical: boolean;
  /** The next page comes from the left: vertical text, and a series read right to left. */
  rtl: boolean;
  /** BCP 47, for the line breaking and the letterforms a language wants. */
  language: string;
  start: TextStart;
  /** The app turns the pages: drags are left alone and a tap at a side is reported with its zone. */
  hostTurns?: boolean;
  /** The passages marked when the chapter was opened. Later ones come by `marks(list)`. */
  marks?: TextMark[];
  /** The document raises its own menu over a selection, where the system has none to add to. */
  ownMenu?: boolean;
  /** The app's bars are over the page as it opens. Later, `chrome(on)`. */
  chrome?: boolean;
  /** The chapters before and after, as the chapter opens. Later, `around(step, chapter)`. */
  around?: { before?: TextNeighbour | null; after?: TextNeighbour | null };
  /** The pages are numbered as the book's, not the chapter's. Later, `book(where)`. */
  book?: TextBook | null;
};

export type TextChapterMessage =
  | { type: 'ready'; page: number; pages: number; columns: number; stamp: string; before: boolean; after: boolean; painted: number }
  | { type: 'page'; page: number; pages: number; columns: number; stamp: string; before: boolean; after: boolean; painted: number }
  /** The pages a text came to (`count`). `pages` above are views, which hold two of these side by side. */
  | { type: 'counted'; token: number; columns: number; stamp: string }
  /** Landed on the page beside the chapter: the last of the one before (-1), the first of the next. */
  | { type: 'cross'; step: 1 | -1 }
  | { type: 'tap'; zone: 'left' | 'center' | 'right' }
  | { type: 'drawn'; token: number; page: number; pages: number }
  | { type: 'edge'; step: 1 | -1 }
  | { type: 'selecting'; on: boolean }
  | { type: 'picked'; key: TextPick; from: TextPlace; to: TextPlace; text: string; absorbed: string[] }
  | { type: 'mark'; key: string; x: number; y: number; width: number; height: number };

/** A message from the document, or null for anything else that arrives the same way. */
export function parseTextChapterMessage(data: unknown): TextChapterMessage | null {
  let value: unknown = data;
  if (typeof data === 'string') {
    try {
      value = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (typeof value !== 'object' || value === null) return null;
  const m = value as Record<string, unknown>;
  const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;
  const place = (v: unknown): TextPlace | null => {
    const at = v as Partial<TextPlace> | null;
    return typeof at === 'object' && at !== null && whole(at.block) && whole(at.offset) ? { block: at.block, offset: at.offset } : null;
  };
  switch (m.type) {
    case 'ready':
    case 'page':
      if (!whole(m.page) || !whole(m.pages) || m.pages < 1 || m.page >= m.pages) return null;
      return {
        type: m.type,
        page: m.page,
        pages: m.pages,
        columns: whole(m.columns) && m.columns >= m.pages ? m.columns : m.pages,
        stamp: typeof m.stamp === 'string' ? m.stamp : '',
        before: m.before === true,
        after: m.after === true,
        painted: typeof m.painted === 'number' ? m.painted : 0,
      };
    case 'counted':
      if (!whole(m.token) || !whole(m.columns) || m.columns < 1) return null;
      return { type: 'counted', token: m.token, columns: m.columns, stamp: typeof m.stamp === 'string' ? m.stamp : '' };
    case 'cross':
      return m.step === 1 || m.step === -1 ? { type: 'cross', step: m.step } : null;
    case 'tap':
      return m.zone === 'left' || m.zone === 'center' || m.zone === 'right' ? { type: 'tap', zone: m.zone } : null;
    case 'drawn':
      // A page beside the chapter is drawn as any other: -1, or one past the last.
      if (!whole(m.token) || !whole(m.pages) || m.pages < 1 || !Number.isInteger(m.page)) return null;
      if ((m.page as number) < -1 || (m.page as number) > m.pages) return null;
      return { type: 'drawn', token: m.token, page: m.page as number, pages: m.pages };
    case 'edge':
      return m.step === 1 || m.step === -1 ? { type: 'edge', step: m.step } : null;
    case 'selecting':
      return typeof m.on === 'boolean' ? { type: 'selecting', on: m.on } : null;
    case 'picked': {
      const from = place(m.from);
      const to = place(m.to);
      if (m.key !== 'highlight' && m.key !== 'note') return null;
      if (!from || !to || typeof m.text !== 'string' || !m.text) return null;
      if (to.block < from.block || (to.block === from.block && to.offset <= from.offset)) return null;
      const absorbed = Array.isArray(m.absorbed) ? m.absorbed.filter((k): k is string => typeof k === 'string') : [];
      return { type: 'picked', key: m.key, from, to, text: m.text, absorbed };
    }
    case 'mark': {
      const n = [m.x, m.y, m.width, m.height];
      if (typeof m.key !== 'string' || !n.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
      return { type: 'mark', key: m.key, x: m.x as number, y: m.y as number, width: m.width as number, height: m.height as number };
    }
    default:
      return null;
  }
}

/** The page a noted position falls on, in a chapter that now comes to `pages`. */
export function startPage(start: Exclude<TextStart, { place: TextPlace }>, pages: number): number {
  if (start === 'last') return pages - 1;
  const { page, of } = start;
  const at = of && of > 0 && of !== pages ? Math.floor((page * pages) / of) : page;
  return Math.max(0, Math.min(pages - 1, at));
}

const STYLE = `
#stage { position: fixed; left: 0; top: 0; right: 0; bottom: 0; overflow: hidden; touch-action: none; }
.leaf { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: hidden; will-change: transform; }
#spare, .end { visibility: hidden; pointer-events: none; -webkit-user-select: none; user-select: none; }
.folio { position: absolute; left: 0; top: 0; width: 0; height: 0; pointer-events: none; opacity: 0.5;
  font: 600 15px/18px system-ui, -apple-system, Roboto, sans-serif; -webkit-user-select: none; user-select: none; }
.folio div { position: absolute; height: ${FOLIO.height}px; box-sizing: border-box; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  transition: opacity 160ms; }
#stage.chrome .folio .head { opacity: 0; }
#menu { position: fixed; z-index: 2; visibility: hidden; padding: 4px; border-radius: 10px; white-space: nowrap;
  font: 13px/1 system-ui, -apple-system, Roboto, sans-serif; box-shadow: 0 4px 18px rgba(0, 0, 0, 0.28);
  -webkit-user-select: none; user-select: none; }
#menu button { all: unset; cursor: pointer; padding: 8px 10px; border-radius: 7px; }
#menu button:hover, #menu button:focus-visible { background: rgba(128, 128, 128, 0.3); }
`;

// Runs in the page, after the flow's own script.
const SCRIPT = `
(function () {
  var o = JSON.parse(document.getElementById('options').textContent);
  var live = document.getElementById('live');
  var spare = document.getElementById('spare');
  var flow = live.firstChild;
  buildFlow(flow, o);
  var copy = flow.cloneNode(true);
  spare.appendChild(copy);

  var pages = 1;
  var columns = 1;
  var page = 0;

  // A leaf's folios: a head and a foot for each of the two pages it may hold.
  function folioOf(leaf) {
    var box = document.createElement('div');
    box.className = 'folio';
    var parts = [];
    for (var i = 0; i < 4; i++) parts.push(box.appendChild(document.createElement('div')));
    leaf.appendChild(box);
    parts[0].className = parts[1].className = 'head';
    return { box: box, heads: [parts[0], parts[1]], feet: [parts[2], parts[3]] };
  }
  var folios = [folioOf(live), folioOf(spare)];
  if (o.chrome) document.getElementById('stage').className = 'chrome';
  // Where the chapter lies in its book, once the app has counted the book.
  var book = o.book || null;
  // The folios of the view a leaf shows: of this chapter, or of one beside it, which lies
  // \`lead\` pages from this one's first.
  function number(folio, at, columns, title, lead) {
    folio.box.style.display = o.folios ? '' : 'none';
    if (!o.folios) return;
    var per = o.vertical ? 1 : (o.perView || 1);
    var gap = gapOf(o);
    var width = o.vertical ? o.width - 2 * o.marginX : (viewOf(o) - per * gap) / per;
    var left = Math.max(0, columns - (at + 1) * per);
    for (var i = 0; i < 2; i++) {
      var column = at * per + i;
      var on = i < per && column < columns;
      var head = folio.heads[i];
      var foot = folio.feet[i];
      head.style.display = foot.style.display = on ? '' : 'none';
      if (!on) continue;
      head.style.left = foot.style.left = (o.marginX + i * (width + gap)) + 'px';
      head.style.width = foot.style.width = width + 'px';
      head.style.top = (o.marginTop - (o.headLift || 0) - ${FOLIO.above}) + 'px';
      foot.style.top = (o.height - o.marginBottom + (o.footDrop || 0) + ${FOLIO.below}) + 'px';
      head.style.padding = '0 ' + (o.headInset || 0) + 'px';
      foot.style.padding = '0 ' + (o.footInset || 0) + 'px';
      head.textContent = i === 0 ? title || '' : left > 1 ? left + ' pages left in chapter' : left === 1 ? '1 page left in chapter' : '';
      foot.textContent = book ? (book.start + lead + column + 1) + ' of ' + book.total : (column + 1) + ' of ' + columns;
    }
  }

  function post(message) {
    var text = JSON.stringify(message);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text);
    else if (window.parent !== window) window.parent.postMessage(text, '*');
  }
  function report(type) {
    post({ type: type, page: page, pages: pages, columns: columns, stamp: o.stamp || '', before: !!ends[-1], after: !!ends[1], painted: Math.round(performance.now()) });
  }

  // The chapters either side: each a leaf, its rows, and the page of them a turn comes to.
  var ends = {};
  // A leaf nobody sees, with another chapter's text set in it as this one's is.
  function leafOf(blocks) {
    var leaf = document.createElement('div');
    leaf.className = 'leaf end';
    var rows = document.createElement('div');
    rows.className = 'flow';
    leaf.appendChild(rows);
    var own = {};
    for (var k in o) own[k] = o[k];
    own.blocks = blocks;
    buildFlow(rows, own);
    live.parentNode.appendChild(leaf);
    return { leaf: leaf, rows: rows };
  }
  function around(step, chapter) {
    var was = ends[step];
    if (was) was.leaf.parentNode.removeChild(was.leaf);
    delete ends[step];
    if (!chapter || !chapter.blocks) return;
    var made = leafOf(chapter.blocks);
    ends[step] = { step: step, leaf: made.leaf, rows: made.rows, folio: folioOf(made.leaf), title: chapter.title || '', at: 0, count: 1 };
  }
  function numberEnd(end) { number(end.folio, end.at, end.count, end.title, end.step < 0 ? -end.count : columns); }
  function layEnd(end) {
    end.leaf.style.background = o.background;
    layFlow(end.rows, o);
    var per = o.vertical ? 1 : (o.perView || 1);
    end.count = countColumns(end.rows, o);
    end.at = end.step > 0 ? 0 : Math.ceil(end.count / per) - 1;
    end.rows.style.transform = o.vertical ? 'translateY(' + (-end.at * o.height) + 'px)' : 'translateX(' + (-end.at * viewOf(o)) + 'px)';
    numberEnd(end);
  }
  // The chapter beside this one that a page past its ends is of, or null for a page of this one.
  function endAt(at) { return (at < 0 ? ends[-1] : at >= pages ? ends[1] : null) || null; }
  function low() { return ends[-1] ? -1 : 0; }
  function high() { return ends[1] ? pages : pages - 1; }
  // The leaf the page being read is in, and the leaves as they lie with the reader at rest.
  function shown() { var end = endAt(page); return end ? end.leaf : live; }
  function rest() {
    var end = endAt(page);
    if (!end) show(flow, page);
    live.style.visibility = end ? 'hidden' : 'visible';
    spare.style.visibility = 'hidden';
    for (var step = -1; step <= 1; step += 2) if (ends[step]) ends[step].leaf.style.visibility = ends[step] === end ? 'visible' : 'hidden';
    move(shown(), 0, 0);
  }
  function show(which, at) {
    which.style.transform = o.vertical ? 'translateY(' + (-at * o.height) + 'px)' : 'translateX(' + (-at * viewOf(o)) + 'px)';
    number(folios[which === flow ? 0 : 1], at, columns, o.title, 0);
  }
  function lay() {
    document.body.style.color = o.color;
    document.body.style.background = o.background;
    live.style.background = o.background;
    spare.style.background = o.background;
    layFlow(flow, o);
    layFlow(copy, o);
    var per = o.vertical ? 1 : (o.perView || 1);
    columns = countColumns(flow, o);
    pages = Math.ceil(columns / per);
    if (ends[-1]) layEnd(ends[-1]);
    if (ends[1]) layEnd(ends[1]);
  }

  // The text at the top of the page being read, and the page a place in the text is on: how the
  // reader stays where it was when the pages are laid out again.
  function top() {
    var x = o.vertical ? o.width - o.marginX - 2 : o.marginX + 2;
    var y = o.marginTop + 2;
    var range = null;
    if (document.caretRangeFromPoint) range = document.caretRangeFromPoint(x, y);
    else if (document.caretPositionFromPoint) {
      var at = document.caretPositionFromPoint(x, y);
      if (at) { range = document.createRange(); range.setStart(at.offsetNode, at.offset); }
    }
    return range && flow.contains(range.startContainer) ? placeIn(flow, range.startContainer, range.startOffset) : null;
  }
  function pageOf(place) {
    var block = flow.children[place.block];
    if (!block) return 0;
    var range = document.createRange();
    range.selectNodeContents(block);
    var walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    var left = place.offset;
    var node;
    while ((node = walker.nextNode())) {
      if (node.parentNode.nodeName === 'RT') continue;
      if (left < node.length) { range.setStart(node, left); range.setEnd(node, left + 1); break; }
      left -= node.length;
    }
    var rects = range.getClientRects();
    var rect = rects.length ? rects[0] : block.getBoundingClientRect();
    var origin = flow.getBoundingClientRect();
    var per = o.vertical ? 1 : (o.perView || 1);
    var column = o.vertical ? (rect.top - origin.top + 1) / o.height : (rect.left - origin.left + 1) / (viewOf(o) / per);
    return Math.max(0, Math.min(pages - 1, Math.floor(Math.floor(column) / per)));
  }

  // The text a new layout keeps at the top of the page, until the reader moves: laid out anew
  // twice, the page is found from the same text both times, not from wherever the first left it.
  var kept = null;
  // A turn under way: the page it lands on, and the timer that lands it.
  var turning = null;
  function move(leaf, x, ms) {
    leaf.style.transition = ms ? 'transform ' + ms + 'ms cubic-bezier(0.2, 0.8, 0.2, 1)' : 'none';
    leaf.style.transform = 'translate3d(' + x + 'px, 0, 0)';
  }
  // The spare leaf, showing a page, a screen to one side: 1 is the right.
  // The leaf a turn brings: the spare, at a page of this chapter, or the chapter's beside it.
  var staged = null;
  function stage(at, side, x) {
    var end = endAt(at);
    var leaf = end ? end.leaf : spare;
    if (staged && staged !== leaf && staged !== shown()) staged.style.visibility = 'hidden';
    staged = leaf;
    if (!end) show(copy, at);
    leaf.style.visibility = 'visible';
    move(leaf, x + side * o.width, 0);
  }
  function land(at) {
    hideMenu();
    if (turning) clearTimeout(turning.timer);
    turning = null;
    var moved = at !== page;
    if (moved) kept = null;
    page = at;
    staged = null;
    rest();
    if (!moved) return;
    if (endAt(page)) post({ type: 'cross', step: page < 0 ? -1 : 1 });
    else report('page');
  }
  function slide(at, side) {
    if (turning) clearTimeout(turning.timer);
    move(shown(), -side * o.width, o.turnMs);
    if (staged) move(staged, 0, o.turnMs);
    turning = { to: at, timer: setTimeout(function () { land(at); }, o.turnMs + 40) };
  }
  // Which side the page a step away comes from.
  function sideOf(step) { return (step > 0) === !o.rtl ? 1 : -1; }
  function go(at, animated) {
    if (turning) land(turning.to);
    at = Math.max(low(), Math.min(high(), at));
    if (at === page) return;
    if (!animated || !o.turnMs) { land(at); return; }
    var side = sideOf(at - page);
    stage(at, side, 0);
    // The slide starts from where the leaves were drawn, so they are drawn there first.
    void spare.offsetWidth;
    slide(at, side);
  }
  function turn(step) {
    var from = turning ? turning.to : page;
    var at = from + step;
    if (at < low() || at > high()) { post({ type: 'edge', step: step }); return; }
    go(at, true);
  }

  function selecting() {
    var selection = window.getSelection();
    return !!selection && selection.rangeCount > 0 && !selection.isCollapsed;
  }

  // The chapter as one run of characters, a line end between its blocks: what a passage's places
  // and its words are checked against each other in. Readings beside characters are not in it.
  var run = null;
  function chapter() {
    if (run) return run;
    var texts = [];
    var starts = [];
    var at = 0;
    for (var i = 0; i < flow.children.length; i++) {
      var walker = document.createTreeWalker(flow.children[i], NodeFilter.SHOW_TEXT);
      var text = '';
      var node;
      while ((node = walker.nextNode())) if (node.parentNode.nodeName !== 'RT') text += node.data;
      texts.push(text);
      starts.push(at);
      at += text.length + 1;
    }
    run = { texts: texts, starts: starts, all: texts.join('\\n') };
    return run;
  }
  function indexOf(place) {
    var c = chapter();
    if (place.block >= c.texts.length) return c.all.length;
    return c.starts[place.block] + Math.min(place.offset, c.texts[place.block].length);
  }
  // The place of a character, and the place just after one: a passage's start and its end.
  function placeAt(index) {
    var starts = chapter().starts;
    var block = 0;
    while (block + 1 < starts.length && starts[block + 1] <= index) block++;
    return { block: block, offset: index - starts[block] };
  }
  function placeAfter(index) {
    var before = placeAt(index - 1);
    return { block: before.block, offset: before.offset + 1 };
  }
  function pointIn(root, place, end) {
    var block = root.children[place.block];
    if (!block) return null;
    var walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    var left = place.offset;
    var last = null;
    var node;
    while ((node = walker.nextNode())) {
      if (node.parentNode.nodeName === 'RT') continue;
      if (end ? left <= node.length : left < node.length) return { node: node, offset: left };
      left -= node.length;
      last = node;
    }
    return last ? { node: last, offset: last.length } : null;
  }
  // Where a mark's words are now: at its places, or wherever nearest them the words are found.
  function spanOf(mark) {
    var all = chapter().all;
    var from = indexOf(mark.from);
    var to = indexOf(mark.to);
    var words = mark.text;
    if (!words) return null;
    if (all.substr(from, words.length) === words) return [from, Math.max(from + words.length, to)];
    var best = -1;
    for (var i = all.indexOf(words); i !== -1; i = all.indexOf(words, i + 1)) {
      if (best === -1 || Math.abs(i - from) < Math.abs(best - from)) best = i;
      if (i > from) break;
    }
    return best === -1 ? null : [best, best + words.length];
  }

  var marks = o.marks || [];
  // Each mark that is painted: its stretch of the chapter, and its range in the page being read.
  var painted = [];
  function highlight(name, ranges) {
    if (!ranges.length) { CSS.highlights.delete(name); return; }
    var all = new Highlight();
    ranges.forEach(function (range) { all.add(range); });
    CSS.highlights.set(name, all);
  }
  function paint() {
    painted = [];
    var every = [];
    var noted = [];
    marks.forEach(function (mark) {
      var span = spanOf(mark);
      if (!span) return;
      var entry = { key: mark.key, from: span[0], to: span[1], range: null };
      [flow, copy].forEach(function (root) {
        var a = pointIn(root, placeAt(span[0]), false);
        var b = pointIn(root, placeAfter(span[1]), true);
        if (!a || !b) return;
        var range = document.createRange();
        range.setStart(a.node, a.offset);
        range.setEnd(b.node, b.offset);
        if (root === flow) entry.range = range;
        every.push(range);
        if (mark.note) noted.push(range);
      });
      painted.push(entry);
    });
    // A web view from before highlights could be painted keeps its marks, unseen.
    if (!window.CSS || !CSS.highlights || !window.Highlight) return;
    highlight('mark', every);
    highlight('noted', noted);
  }
  function markAt(x, y) {
    for (var i = painted.length - 1; i >= 0; i--) {
      if (!painted[i].range) continue;
      var rects = painted[i].range.getClientRects();
      for (var j = 0; j < rects.length; j++) {
        var r = rects[j];
        if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2) {
          return { type: 'mark', key: painted[i].key, x: r.left, y: r.top, width: r.width, height: r.height };
        }
      }
    }
    return null;
  }
  // An item of the menu over the selection: the passage selected, without the space at its ends,
  // and grown over any marked passage it touches, which it takes the place of.
  function pick(key) {
    if (!selecting()) return;
    var selection = window.getSelection();
    var range = selection.getRangeAt(0);
    if (!flow.contains(range.startContainer) || !flow.contains(range.endContainer)) return;
    var a = placeIn(flow, range.startContainer, range.startOffset);
    var b = placeIn(flow, range.endContainer, range.endOffset);
    selection.removeAllRanges();
    if (!a || !b) return;
    var all = chapter().all;
    var from = indexOf(a);
    var to = indexOf(b);
    var absorbed = [];
    painted.forEach(function (p) {
      if (p.from >= to || p.to <= from) return;
      absorbed.push(p.key);
      from = Math.min(from, p.from);
      to = Math.max(to, p.to);
    });
    while (from < to && /\\s/.test(all.charAt(from))) from++;
    while (to > from && /\\s/.test(all.charAt(to - 1))) to--;
    if (from >= to) return;
    post({ type: 'picked', key: key, from: placeAt(from), to: placeAfter(to), text: all.slice(from, to), absorbed: absorbed });
  }

  // The document's own menu over a selection, where it is asked for: above the first of the
  // selection's lines on the page, or under the last where there is no room above.
  var menu = null;
  var menuTimer = null;
  function hideMenu() {
    clearTimeout(menuTimer);
    if (menu) menu.style.visibility = 'hidden';
  }
  function showMenu() {
    if (!o.ownMenu || !selecting()) { hideMenu(); return; }
    var range = window.getSelection().getRangeAt(0);
    if (!flow.contains(range.startContainer)) { hideMenu(); return; }
    var rects = range.getClientRects();
    var first = null;
    var last = null;
    for (var i = 0; i < rects.length; i++) {
      var r = rects[i];
      if (r.width < 1 || r.height < 1 || r.right < 0 || r.left > o.width || r.bottom < 0 || r.top > o.height) continue;
      if (!first) first = r;
      last = r;
    }
    if (!first) { hideMenu(); return; }
    if (!menu) {
      menu = document.createElement('div');
      menu.id = 'menu';
      menu.setAttribute('role', 'menu');
      [['highlight', 'Highlight'], ['note', 'Add note']].forEach(function (item) {
        var button = document.createElement('button');
        button.setAttribute('role', 'menuitem');
        button.setAttribute('data-key', item[0]);
        button.textContent = item[1];
        menu.appendChild(button);
      });
      // Pressing the menu is not pressing the page: the selection stays.
      menu.addEventListener('mousedown', function (e) { e.preventDefault(); });
      menu.addEventListener('click', function (e) {
        var key = e.target && e.target.getAttribute && e.target.getAttribute('data-key');
        hideMenu();
        if (key) pick(key);
      });
      document.body.appendChild(menu);
    }
    // The page's colours, the other way round.
    menu.style.color = o.background;
    menu.style.background = o.color;
    var w = menu.offsetWidth;
    var h = menu.offsetHeight;
    var above = first.top - h - 8;
    var top = above >= 8 ? above : Math.min(o.height - h - 8, last.bottom + 8);
    var left = Math.max(8, Math.min(o.width - w - 8, first.left + first.width / 2 - w / 2));
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
    menu.style.visibility = 'visible';
  }
  var pressed = false;
  function menuSoon() {
    clearTimeout(menuTimer);
    menuTimer = setTimeout(showMenu, 120);
  }
  document.addEventListener('mousedown', function (e) {
    if (menu && menu.contains(e.target)) return;
    pressed = true;
    hideMenu();
  });
  document.addEventListener('mouseup', function () { pressed = false; if (o.ownMenu) menuSoon(); });

  var wasSelecting = false;
  document.addEventListener('selectionchange', function () {
    var on = selecting();
    if (on !== wasSelecting) { wasSelecting = on; post({ type: 'selecting', on: on }); }
    if (!on) hideMenu();
    else if (o.ownMenu && !pressed) menuSoon();
  });

  // One finger down: where, what it turned out to be doing, and the turn it is dragging.
  var touch = null;
  // A tap that put a selection away, or the end of a drag, is not also a tap on the page.
  var quiet = false;
  var stageEl = document.getElementById('stage');
  function release(commit) {
    var t = touch;
    touch = null;
    if (!t || t.mode !== 'turn') return;
    quiet = true;
    var far = commit && (Math.abs(t.dx) > o.width * 0.3 || (Math.abs(t.speed) > 0.4 && t.speed * t.dx > 0));
    if (t.to === null) {
      move(shown(), 0, o.turnMs);
      if (far) post({ type: 'edge', step: t.step });
      return;
    }
    if (far) { slide(t.to, t.side); return; }
    move(shown(), 0, o.turnMs);
    if (staged) move(staged, t.side * o.width, o.turnMs);
    turning = { to: page, timer: setTimeout(function () { land(page); }, o.turnMs + 40) };
  }
  stageEl.addEventListener('touchstart', function (e) {
    quiet = selecting();
    if (e.touches.length !== 1) { release(false); return; }
    var f = e.touches[0];
    touch = { x: f.clientX, y: f.clientY, mode: quiet ? 'held' : null, dx: 0, speed: 0, at: e.timeStamp, side: 0, step: 0, to: null };
  }, { passive: true });
  stageEl.addEventListener('touchmove', function (e) {
    var t = touch;
    if (!t || t.mode === 'held' || t.mode === 'other') return;
    if (selecting()) { release(false); touch = t; t.mode = 'held'; return; }
    var f = e.touches[0];
    var dx = f.clientX - t.x;
    var dy = f.clientY - t.y;
    if (!t.mode) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (o.hostTurns || Math.abs(dx) <= Math.abs(dy)) { t.mode = 'other'; return; }
      t.mode = 'turn';
      if (turning) land(turning.to);
    }
    if (e.cancelable) e.preventDefault();
    var side = dx < 0 ? 1 : -1;
    if (side !== t.side) {
      t.side = side;
      t.step = side === sideOf(1) ? 1 : -1;
      var at = page + t.step;
      t.to = at >= low() && at <= high() ? at : null;
      if (t.to === null && staged && staged !== shown()) { staged.style.visibility = 'hidden'; staged = null; }
    }
    // Past the chapter's end there is no page to bring: the page gives a little, and goes back.
    var x = t.to === null ? dx / 3 : dx;
    move(shown(), x, 0);
    if (t.to !== null) stage(t.to, side, x);
    var dt = e.timeStamp - t.at;
    if (dt > 0) t.speed = (dx - t.dx) / dt;
    t.dx = dx;
    t.at = e.timeStamp;
  }, { passive: false });
  stageEl.addEventListener('touchend', function () { release(true); });
  stageEl.addEventListener('touchcancel', function () { release(false); });
  stageEl.addEventListener('mousedown', function () { quiet = selecting(); });
  stageEl.addEventListener('click', function (e) {
    if (quiet) { quiet = false; return; }
    if (selecting()) return;
    var marked = markAt(e.clientX, e.clientY);
    if (marked) { post(marked); return; }
    var x = e.clientX / o.width;
    var zone = x < 0.3 ? 'left' : x > 0.7 ? 'right' : 'center';
    if (zone === 'center' || !o.tapTurns || o.hostTurns) { post({ type: 'tap', zone: zone }); return; }
    turn(zone === 'right' ? sideOf(1) : -sideOf(1));
  });

  // A browser's keys, while the page has them: the app hears none that are pressed in a frame.
  document.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    var step = e.key === 'ArrowRight' ? sideOf(1) : e.key === 'ArrowLeft' ? -sideOf(1)
      : e.key === 'PageDown' || e.key === ' ' ? 1 : e.key === 'PageUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    if (!e.repeat) turn(step);
  });

  window.reader = {
    turn: turn,
    go: go,
    // Two frames on: the first draws what was asked for before this, the second follows it.
    drawn: function (token) {
      requestAnimationFrame(function () { requestAnimationFrame(function () {
        post({ type: 'drawn', token: token, page: page, pages: pages });
      }); });
    },
    marks: function (list) {
      marks = list || [];
      paint();
    },
    pick: pick,
    chrome: function (on) { document.getElementById('stage').className = on ? 'chrome' : ''; },
    // Where the chapter lies in its book, or null for its own count: only the numbers change, and
    // no page is moved. A page a turn is bringing takes its number as it lands.
    book: function (where) {
      book = where || null;
      if (ends[-1]) numberEnd(ends[-1]);
      if (ends[1]) numberEnd(ends[1]);
      if (!endAt(page)) number(folios[0], page, columns, o.title, 0);
    },
    // The pages another chapter's text comes to on this screen, at this size.
    count: function (token, blocks) {
      // Setting a chapter is a frame's work or more: not in the middle of a page turning.
      if (turning || staged) return void setTimeout(function () { window.reader.count(token, blocks); }, 60);
      var made = leafOf(blocks || []);
      layFlow(made.rows, o);
      var count = countColumns(made.rows, o);
      made.leaf.parentNode.removeChild(made.leaf);
      post({ type: 'counted', token: token, columns: count, stamp: o.stamp || '' });
    },
    // The chapter before (-1) or after (1) is here, or is another, or is gone.
    around: function (step, chapter) {
      if (turning) land(turning.to);
      var beside = endAt(page);
      around(step, chapter);
      if (ends[step]) layEnd(ends[step]);
      // Read from the chapter taken away: back to this one's own end.
      if (beside && beside.step === step && !ends[step]) page = step < 0 ? 0 : pages - 1;
      else if (beside) page = beside.step < 0 ? -1 : pages;
      rest();
      if (!endAt(page)) report('page');
    },
    // The page a point of the text is on: where a passage listed elsewhere is read.
    show: function (place) { go(pageOf(place), false); },
    set: function (next) {
      if (turning) land(turning.to);
      // Beside the chapter, and it stays there: the pages of this one are counted anew under it.
      var beside = endAt(page);
      kept = beside ? null : kept || top();
      for (var k in next) if (Object.prototype.hasOwnProperty.call(next, k)) o[k] = next[k];
      lay();
      page = beside ? (beside.step < 0 ? -1 : pages) : kept ? pageOf(kept) : Math.max(0, Math.min(page, pages - 1));
      rest();
      if (!beside) report('page');
    }
  };
  window.addEventListener('message', function (e) {
    var m = e.data;
    if (e.source !== window.parent || !m || typeof window.reader[m.reader] !== 'function') return;
    window.reader[m.reader].apply(null, m.args || []);
  });

  function open() {
    if (o.around) { around(-1, o.around.before); around(1, o.around.after); }
    lay();
    paint();
    var s = o.start;
    page = s === 'last' ? pages - 1 : s.place ? pageOf(s.place) : s.of && s.of !== pages ? Math.floor(s.page * pages / s.of) : s.page;
    page = Math.max(0, Math.min(pages - 1, page || 0));
    show(flow, page);
    requestAnimationFrame(function () { requestAnimationFrame(function () { report('ready'); }); });
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(open, open);
  else open();
})();
`;

export function textChapterHtml(options: TextChapterOptions): string {
  const safe: TextChapterOptions = { ...options, color: cssColor(options.color), background: cssColor(options.background) };
  return [
    '<!doctype html>',
    `<html lang="${options.language.replace(/[^A-Za-z0-9-]/g, '')}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">',
    // The page needs nothing from anywhere: no request it could make is allowed.
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">`,
    `<style>${FLOW_STYLE}${STYLE}body { color: ${safe.color}; background: ${safe.background}; }</style>`,
    '</head>',
    '<body>',
    '<div id="stage"><div id="live" class="leaf"><div class="flow"></div></div><div id="spare" class="leaf"></div></div>',
    `<script id="options" type="application/json">${scriptJson(safe)}</script>`,
    `<script>${FLOW_SCRIPT}${SCRIPT}</script>`,
    '</body>',
    '</html>',
  ].join('\n');
}

/** The script that calls one of `window.reader`'s, for a web view to run. */
export function readerCall(
  name: 'turn' | 'go' | 'set' | 'drawn' | 'marks' | 'pick' | 'show' | 'chrome' | 'around' | 'book' | 'count',
  ...args: unknown[]
): string {
  return `window.reader && window.reader.${name}(${args.map(scriptJson).join(', ')}); true;`;
}
