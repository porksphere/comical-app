/**
 * `web-view-picture` — a picture of the web view inside a view, as the web view draws itself.
 *
 * Android only. The picture Skia takes of a view (`makeImageFromView`, what the page curl turns)
 * walks the view's children itself and draws a view group from its background and its children; a
 * web view is a view group with neither, so its page comes out empty. iOS takes its picture from
 * the screen and needs no help.
 *
 * `picture` answers eight bytes of size (width then height, little-endian, in pixels) and then the
 * pixels, RGBA and premultiplied, a row after a row; null where the view holds no web view or has
 * no size yet. The module itself is null where it isn't linked (iOS, web, a build from before it
 * existed).
 */
import { requireOptionalNativeModule } from 'expo';

type WebViewPicture = {
  picture(viewTag: number): Promise<Uint8Array | null>;
};

export default requireOptionalNativeModule<WebViewPicture>('WebViewPicture');
