/**
 * One page of a chapter of text, as a document for a web view to lay out.
 *
 * The chapter arrives as typed blocks and is built into the page as text nodes by the script
 * below: nothing a source wrote is ever parsed as markup. The whole chapter is flowed into columns
 * one page wide (CSS multi-column does the breaking: lines, widows, furigana, vertical lines), and
 * the page asked for is slid into view. Vertical text runs its lines top to bottom and stacks them
 * right to left; its pages stack downward.
 *
 * The page reports once, through `window.ReactNativeWebView.postMessage`, a JSON
 * `{ painted, pages }`: milliseconds on its own clock until the frame after its fonts were in, and
 * how many pages the chapter came to. A web view says when a document loaded, never when it drew.
 */
import type { TextBlock } from '@comical/contract';

export type TextPageOptions = {
  blocks: TextBlock[];
  /** Which page of the chapter to show, from 0. Past the last, the last. */
  page: number;
  /** The page, in points. */
  width: number;
  height: number;
  /** Space kept clear at the sides, the top and the bottom. */
  marginX: number;
  marginTop: number;
  marginBottom: number;
  /** A CSS font-family list. */
  font: string;
  fontSize: number;
  lineHeight: number;
  vertical: boolean;
  color: string;
  background: string;
  /** BCP 47, for the line breaking and the letterforms a language wants. */
  language: string;
};

/** JSON for a script element: `<` never appears, so no text can close the element it sits in. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const STYLE = `
html, body { margin: 0; height: 100%; overflow: hidden; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
#flow { position: absolute; box-sizing: border-box; column-fill: auto; orphans: 2; widows: 2; }
#flow p, #flow h1, #flow h2, #flow h3 { margin: 0; }
#flow p { white-space: pre-line; }
#flow h1, #flow h2, #flow h3 { line-height: 2; break-after: avoid; }
#flow h1 { font-size: 1.4em; }
#flow h2 { font-size: 1.2em; }
#flow h3 { font-size: 1em; }
#flow figure { margin: 0; break-inside: avoid; background: rgba(128, 128, 128, 0.25); }
#flow .emphasis { -webkit-text-emphasis: sesame; text-emphasis: sesame; }
#flow .upright { -webkit-text-combine: horizontal; text-combine-upright: all; }
rt { font-size: 0.5em; }
::highlight(mark) { background-color: rgba(255, 204, 0, 0.45); }
`;

// Runs in the page. Kept to what every web view the app supports understands.
const SCRIPT = `
(function () {
  var o = JSON.parse(document.getElementById('options').textContent);
  var flow = document.getElementById('flow');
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
      else if (!o.vertical && b.type === 'paragraph') el.style.textIndent = '1.4em';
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
  var s = flow.style;
  s.fontFamily = o.font;
  s.fontSize = o.fontSize + 'px';
  s.lineHeight = o.lineHeight + 'px';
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
    s.left = '0';
    s.top = o.marginTop + 'px';
    s.width = o.width + 'px';
    s.height = (o.height - o.marginTop - o.marginBottom) + 'px';
    s.padding = '0 ' + o.marginX + 'px';
    s.columnWidth = (o.width - 2 * o.marginX) + 'px';
    s.columnGap = (2 * o.marginX) + 'px';
  }
  var pages = Math.max(1, Math.round(o.vertical ? flow.scrollHeight / o.height : flow.scrollWidth / o.width));
  var page = Math.min(o.page, pages - 1);
  s.transform = o.vertical ? 'translateY(' + (-page * o.height) + 'px)' : 'translateX(' + (-page * o.width) + 'px)';
  function report() {
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        var message = JSON.stringify({ painted: Math.round(performance.now()), pages: pages });
        if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(message);
      });
    });
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(report, report);
  else report();

  // The selection as it last stood: a menu may drop it before its item's word reaches the page.
  var last = null;
  document.addEventListener('selectionchange', function () {
    var selection = window.getSelection();
    if (selection && selection.rangeCount && !selection.isCollapsed) last = selection.getRangeAt(0).cloneRange();
  });
  // Where a point of the text is: which block, and how many of its characters come before,
  // readings beside the characters not counted. What a mark is kept by, whatever the page size.
  function place(container, offset) {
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
  var paint = null;
  if (typeof Highlight === 'function' && window.CSS && CSS.highlights) {
    paint = new Highlight();
    CSS.highlights.set('mark', paint);
  }
  window.mark = function (kind) {
    var marked = null;
    if (last) {
      if (paint) paint.add(last);
      marked = {
        text: String(last).slice(0, 48),
        from: place(last.startContainer, last.startOffset),
        to: place(last.endContainer, last.endOffset),
        painted: !!paint
      };
      window.getSelection().removeAllRanges();
      last = null;
    }
    var message = JSON.stringify({ kind: kind, marked: marked });
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(message);
  };
})();
`;

export function textPageHtml(options: TextPageOptions): string {
  const { color, background, language } = options;
  return [
    '<!doctype html>',
    `<html lang="${language.replace(/[^A-Za-z0-9-]/g, '')}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">',
    // The page needs nothing from anywhere: no request it could make is allowed.
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">`,
    `<style>${STYLE}body { color: ${cssColor(color)}; background: ${cssColor(background)}; }</style>`,
    '</head>',
    '<body>',
    '<div id="flow"></div>',
    `<script id="options" type="application/json">${scriptJson(options)}</script>`,
    `<script>${SCRIPT}</script>`,
    '</body>',
    '</html>',
  ].join('\n');
}

/** A colour as the app writes its own (`#rrggbb`, `rgba(...)`): anything else is no colour. */
function cssColor(value: string): string {
  return /^(#[0-9a-fA-F]{3,8}|rgba?\([0-9., %]+\))$/.test(value) ? value : 'transparent';
}
