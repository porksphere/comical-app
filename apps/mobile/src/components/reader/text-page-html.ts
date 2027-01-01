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

import { cssColor, FLOW_SCRIPT, FLOW_STYLE, scriptJson } from '@/components/reader/text-flow';

export { scriptJson };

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

// Runs in the page, after the flow's own script.
const SCRIPT = `
(function () {
  var o = JSON.parse(document.getElementById('options').textContent);
  var flow = document.getElementById('flow');
  buildFlow(flow, o);
  layFlow(flow, o);
  var pages = countColumns(flow, o);
  var s = flow.style;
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
  function place(container, offset) { return placeIn(flow, container, offset); }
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
    `<style>${FLOW_STYLE}body { color: ${cssColor(color)}; background: ${cssColor(background)}; }</style>`,
    '</head>',
    '<body>',
    '<div id="flow" class="flow"></div>',
    `<script id="options" type="application/json">${scriptJson(options)}</script>`,
    `<script>${FLOW_SCRIPT}${SCRIPT}</script>`,
    '</body>',
    '</html>',
  ].join('\n');
}
