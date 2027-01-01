/**
 * What every document that sets a chapter of text shares: the styles of its blocks, and the
 * script that builds them and flows them into columns one page wide.
 *
 * The chapter arrives as typed blocks and is built as text nodes: nothing a source wrote is ever
 * parsed as markup. CSS multi-column does the breaking (lines, widows, readings beside
 * characters, vertical lines). Text in rows stacks its pages sideways; vertical text runs its
 * lines top to bottom, stacks them right to left, and stacks its pages downward.
 */

/** JSON for a script element: `<` never appears, so no text can close the element it sits in. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/** A colour as the app writes its own (`#rrggbb`, `rgba(...)`): anything else is no colour. */
export function cssColor(value: string): string {
  return /^(#[0-9a-fA-F]{3,8}|rgba?\([0-9., %]+\))$/.test(value) ? value : 'transparent';
}

export const FLOW_STYLE = `
html, body { margin: 0; height: 100%; overflow: hidden; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
.flow { position: absolute; box-sizing: border-box; column-fill: auto; orphans: 2; widows: 2; }
.flow p, .flow h1, .flow h2, .flow h3 { margin: 0; }
.flow p { white-space: pre-line; }
.flow h1, .flow h2, .flow h3 { line-height: 2; break-after: avoid; }
.flow h1 { font-size: 1.4em; }
.flow h2 { font-size: 1.2em; }
.flow h3 { font-size: 1em; }
.flow figure { margin: 0; break-inside: avoid; background: rgba(128, 128, 128, 0.25); }
.flow .emphasis { -webkit-text-emphasis: sesame; text-emphasis: sesame; }
.flow .upright { -webkit-text-combine: horizontal; text-combine-upright: all; }
rt { font-size: 0.5em; }
::highlight(mark) { background-color: rgba(255, 204, 0, 0.45); }
::highlight(noted) { text-decoration: underline; text-decoration-color: rgba(214, 140, 0, 0.95); }
`;

/**
 * Runs in the page, and is kept to what every web view the app supports understands. `o` is the
 * document's options: `blocks`, `vertical`, `width`, `height`, `marginX`, `marginTop`,
 * `marginBottom`, `font`, `fontSize`, `lineHeight`, `justify`, and `perView`, how many pages of rows lie side
 * by side (vertical text is always one). Two side by side have one side margin between them.
 */
export const FLOW_SCRIPT = `
// A chapter's blocks, as the children of the flow.
function buildFlow(flow, o) {
  var FAMILY = { serif: 'ui-serif, serif', sans: 'system-ui, sans-serif', mono: 'ui-monospace, monospace' };
  o.blocks.forEach(function (b) {
    var el;
    if (b.type === 'image') {
      // The picture's room, kept by its shape. The picture itself is the reader's to draw.
      el = document.createElement('figure');
      el.style.aspectRatio = (b.width || 3) + ' / ' + (b.height || 4);
      el.style[o.vertical ? 'height' : 'width'] = '100%';
    } else if (b.type === 'break') {
      el = document.createElement('div');
      el.style[o.vertical ? 'width' : 'height'] = o.lineHeight + 'px';
    } else {
      el = document.createElement(b.type === 'heading' ? 'h' + (b.level || 1) : 'p');
      if (b.type === 'paragraph' && b.align) el.style.textAlign = b.align;
      else if (!o.vertical && b.type === 'paragraph') el.style.textIndent = '1.2em';
      b.spans.forEach(function (s) {
        if (typeof s === 'string') { el.appendChild(document.createTextNode(s)); return; }
        var run = document.createElement('span');
        run.appendChild(document.createTextNode(s.text));
        if (s.emphasis) run.className = 'emphasis';
        if (s.upright && o.vertical) run.className = 'upright';
        if (s.bold) run.style.fontWeight = 'bold';
        if (s.italic) run.style.fontStyle = 'italic';
        if (s.smallCaps) run.style.fontVariantCaps = 'small-caps';
        if (s.family) run.style.fontFamily = FAMILY[s.family];
        if (!s.ruby) { el.appendChild(run); return; }
        var ruby = document.createElement('ruby');
        ruby.appendChild(run);
        var rt = document.createElement('rt');
        rt.appendChild(document.createTextNode(s.ruby));
        ruby.appendChild(rt);
        el.appendChild(ruby);
      });
    }
    flow.appendChild(el);
  });
}
// The room between two columns of rows. One page to a view, it is the two side margins meeting.
// Two, it is the gutter between them, as wide as one side margin: what a book opened flat has,
// and the least that keeps the next view's first column off the screen.
function gapOf(o) {
  return !o.vertical && o.perView === 2 ? o.marginX : 2 * o.marginX;
}
// How far a turn moves the rows: a screen, less what the side margins are wider by than the
// gutter. That much is kept at either side of the flow and is never turned.
function viewOf(o) {
  return o.width - 2 * o.marginX + gapOf(o);
}
// The flow's type and its columns, from the options as they stand.
function layFlow(flow, o) {
  var s = flow.style;
  s.fontFamily = o.font;
  s.fontSize = o.fontSize + 'px';
  s.lineHeight = o.lineHeight + 'px';
  // Flush at both sides, with words broken where the language's rules allow, or rivers open
  // between them. A paragraph a source aligned itself keeps its own.
  s.textAlign = o.justify ? 'justify' : '';
  s.webkitHyphens = s.hyphens = o.justify ? 'auto' : '';
  if (o.vertical) {
    s.writingMode = 'vertical-rl';
    s.webkitWritingMode = 'vertical-rl';
    s.left = o.marginX + 'px';
    s.top = '0';
    s.width = (o.width - 2 * o.marginX) + 'px';
    s.height = o.height + 'px';
    s.padding = o.marginTop + 'px 0 ' + o.marginBottom + 'px 0';
    s.columnWidth = (o.height - o.marginTop - o.marginBottom) + 'px';
    s.columnGap = (o.marginTop + o.marginBottom) + 'px';
  } else {
    var per = o.perView || 1;
    var gap = gapOf(o);
    var view = viewOf(o);
    s.left = (o.marginX - gap / 2) + 'px';
    s.top = o.marginTop + 'px';
    s.width = view + 'px';
    s.height = (o.height - o.marginTop - o.marginBottom) + 'px';
    s.padding = '0 ' + (gap / 2) + 'px';
    s.columnWidth = ((view - per * gap) / per) + 'px';
    s.columnGap = gap + 'px';
  }
}
// How many columns the flow came to, each a page.
function countColumns(flow, o) {
  var per = o.vertical ? 1 : (o.perView || 1);
  var count = Math.max(1, Math.round(o.vertical ? flow.scrollHeight / o.height : flow.scrollWidth / (viewOf(o) / per)));
  // The flow is two columns wide however little is in it: rows that end in the first are one.
  if (per === 2 && count === 2 && flow.lastElementChild) {
    var from = flow.getBoundingClientRect().left;
    var rects = flow.lastElementChild.getClientRects();
    var right = 0;
    for (var i = 0; i < rects.length; i++) right = Math.max(right, rects[i].right - from);
    if (right <= viewOf(o) / 2) count = 1;
  }
  return count;
}
// Where a point of the text is: which block, and how many of its characters come before,
// readings beside the characters not counted. What a mark is kept by, whatever the page size.
function placeIn(flow, container, offset) {
  if (container === flow) return { block: offset, offset: 0 };
  var block = container;
  while (block && block.parentNode !== flow) block = block.parentNode;
  if (!block) return null;
  var before = document.createRange();
  before.setStart(block, 0);
  before.setEnd(container, offset);
  var walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  var count = 0;
  var node;
  while ((node = walker.nextNode())) {
    if (node.parentNode.nodeName === 'RT') continue;
    if (node === container) { count += offset; break; }
    if (before.comparePoint(node, node.length) > 0) break;
    count += node.length;
  }
  return { block: Array.prototype.indexOf.call(flow.children, block), offset: count };
}
`;
