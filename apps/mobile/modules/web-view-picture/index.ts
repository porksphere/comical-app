/**
 * `web-view-picture` — a picture of the web view inside a view, taken the ways a web view is best
 * pictured, for the text page test to measure beside the picture Skia takes of a view
 * (`makeImageFromView`, what the page curl turns).
 *
 * - `snapshot` (iOS): the web view's own snapshot, without waiting for a screen update.
 * - `windowPicture` (Android): the web view's part of the window as last put on screen, read back
 *   from the GPU. Only what is showing, under whatever covers it.
 * - `picture` (Android): the web view drawing itself into a software canvas, on the main thread.
 *   Skia's own picture draws a view group from its background and children, and a web view is a
 *   view group with neither.
 *
 * Each answers twelve bytes (width, height, and the milliseconds the picture itself took, each a
 * little-endian int32) and then the pixels, RGBA and premultiplied, a row after a row; null where
 * the view holds no web view, has no size yet, or no picture came. A function is missing on the
 * platform it is not for, and the module is null where it isn't linked (web, a build from before
 * it existed).
 */
import { requireOptionalNativeModule } from 'expo';

type Picture = (viewTag: number) => Promise<Uint8Array | null>;

type WebViewPicture = {
  snapshot?: Picture;
  windowPicture?: Picture;
  picture?: Picture;
};

export default requireOptionalNativeModule<WebViewPicture>('WebViewPicture');
