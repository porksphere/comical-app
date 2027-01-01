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
 *   { type: 'ready' | 'page', page, pages, painted }   laid out, or now at another page
 *   { type: 'tap', zone: 'left' | 'center' | 'right' } a tap that turned nothing
 *   { type: 'drawn', token, page, pages }              asked for with \`drawn(token)\`: what the
 *                                                      document showed by then is on the screen
 *   { type: 'edge', step: 1 | -1 }                     a turn past the chapter's last or first page
 *   { type: 'selecting', on }                          text is selected, or no longer
 * From the app, `window.reader`: `turn(step)`, `go(page, animated)`, `set(options)`,
 * `drawn(token)`. A browser's parent posts `{ reader: 'turn' | 'go' | 'set', args: [...] }` instead.
 *
 * With `hostTurns` the app turns the pages itself, by a picture of each drawn over this document
 * (the page curl): no drag is followed here, and a tap at either side is reported, not turned.
 */
import type { TextBlock } from '@comical/contract';

import { cssColor, FLOW_SCRIPT, FLOW_STYLE, scriptJson } from '@/components/reader/text-flow';

/** Where in the chapter to open: a page counted against how many there were when it was noted
 *  (the chapter is laid out anew, and may come to more or fewer), or the last page. */
export type TextStart = { page: number; of?: number } | 'last';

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
  /** Pages of rows lying side by side. Vertical text is always one. */
  perView: 1 | 2;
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
};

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
};

export type TextChapterMessage =
  | { type: 'ready'; page: number; pages: number; painted: number }
  | { type: 'page'; page: number; pages: number; painted: number }
  | { type: 'tap'; zone: 'left' | 'center' | 'right' }
  | { type: 'drawn'; token: number; page: number; pages: number }
  | { type: 'edge'; step: 1 | -1 }
  | { type: 'selecting'; on: boolean };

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
  switch (m.type) {
    case 'ready':
    case 'page':
      if (!whole(m.page) || !whole(m.pages) || m.pages < 1 || m.page >= m.pages) return null;
      return { type: m.type, page: m.page, pages: m.pages, painted: typeof m.painted === 'number' ? m.painted : 0 };
    case 'tap':
      return m.zone === 'left' || m.zone === 'center' || m.zone === 'right' ? { type: 'tap', zone: m.zone } : null;
    case 'drawn':
      if (!whole(m.token) || !whole(m.page) || !whole(m.pages) || m.pages < 1 || m.page >= m.pages) return null;
      return { type: 'drawn', token: m.token, page: m.page, pages: m.pages };
    case 'edge':
      return m.step === 1 || m.step === -1 ? { type: 'edge', step: m.step } : null;
    case 'selecting':
      return typeof m.on === 'boolean' ? { type: 'selecting', on: m.on } : null;
    default:
      return null;
  }
}

/** The page a noted position falls on, in a chapter that now comes to `pages`. */
export function startPage(start: TextStart, pages: number): number {
  if (start === 'last') return pages - 1;
  const { page, of } = start;
  const at = of && of > 0 && of !== pages ? Math.floor((page * pages) / of) : page;
  return Math.max(0, Math.min(pages - 1, at));
}

const STYLE = `
#stage { position: fixed; left: 0; top: 0; right: 0; bottom: 0; overflow: hidden; touch-action: none; }
.leaf { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: hidden; will-change: transform; }
#spare { visibility: hidden; pointer-events: none; -webkit-user-select: none; user-select: none; }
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
  var page = 0;

  function post(message) {
    var text = JSON.stringify(message);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text);
    else if (window.parent !== window) window.parent.postMessage(text, '*');
  }
  function report(type) {
    post({ type: type, page: page, pages: pages, painted: Math.round(performance.now()) });
  }
  function show(which, at) {
    which.style.transform = o.vertical ? 'translateY(' + (-at * o.height) + 'px)' : 'translateX(' + (-at * o.width) + 'px)';
  }
  function lay() {
    document.body.style.color = o.color;
    document.body.style.background = o.background;
    live.style.background = o.background;
    spare.style.background = o.background;
    layFlow(flow, o);
    layFlow(copy, o);
    var per = o.vertical ? 1 : (o.perView || 1);
    pages = Math.ceil(countColumns(flow, o) / per);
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
    var column = o.vertical ? (rect.top - origin.top + 1) / o.height : (rect.left - origin.left + 1) / (o.width / per);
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
  function stage(at, side, x) {
    show(copy, at);
    spare.style.visibility = 'visible';
    move(spare, x + side * o.width, 0);
  }
  function land(at) {
    if (turning) clearTimeout(turning.timer);
    turning = null;
    var moved = at !== page;
    if (moved) kept = null;
    page = at;
    show(flow, page);
    move(live, 0, 0);
    spare.style.visibility = 'hidden';
    if (moved) report('page');
  }
  function slide(at, side) {
    if (turning) clearTimeout(turning.timer);
    move(live, -side * o.width, o.turnMs);
    move(spare, 0, o.turnMs);
    turning = { to: at, timer: setTimeout(function () { land(at); }, o.turnMs + 40) };
  }
  // Which side the page a step away comes from.
  function sideOf(step) { return (step > 0) === !o.rtl ? 1 : -1; }
  function go(at, animated) {
    if (turning) land(turning.to);
    at = Math.max(0, Math.min(pages - 1, at));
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
    if (at < 0 || at >= pages) { post({ type: 'edge', step: step }); return; }
    go(at, true);
  }

  function selecting() {
    var selection = window.getSelection();
    return !!selection && selection.rangeCount > 0 && !selection.isCollapsed;
  }
  var wasSelecting = false;
  document.addEventListener('selectionchange', function () {
    var on = selecting();
    if (on !== wasSelecting) { wasSelecting = on; post({ type: 'selecting', on: on }); }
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
      move(live, 0, o.turnMs);
      if (far) post({ type: 'edge', step: t.step });
      return;
    }
    if (far) { slide(t.to, t.side); return; }
    move(live, 0, o.turnMs);
    move(spare, t.side * o.width, o.turnMs);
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
      t.to = at >= 0 && at < pages ? at : null;
      if (t.to === null) spare.style.visibility = 'hidden';
    }
    // Past the chapter's end there is no page to bring: the page gives a little, and goes back.
    var x = t.to === null ? dx / 3 : dx;
    move(live, x, 0);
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
    set: function (next) {
      if (turning) land(turning.to);
      kept = kept || top();
      for (var k in next) if (Object.prototype.hasOwnProperty.call(next, k)) o[k] = next[k];
      lay();
      page = kept ? pageOf(kept) : Math.min(page, pages - 1);
      show(flow, page);
      report('page');
    }
  };
  window.addEventListener('message', function (e) {
    var m = e.data;
    if (e.source !== window.parent || !m || typeof window.reader[m.reader] !== 'function') return;
    window.reader[m.reader].apply(null, m.args || []);
  });

  function open() {
    lay();
    var s = o.start;
    page = s === 'last' ? pages - 1 : Math.max(0, Math.min(pages - 1, s.of && s.of !== pages ? Math.floor(s.page * pages / s.of) : s.page));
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
export function readerCall(name: 'turn' | 'go' | 'set' | 'drawn', ...args: unknown[]): string {
  return `window.reader && window.reader.${name}(${args.map(scriptJson).join(', ')}); true;`;
}
