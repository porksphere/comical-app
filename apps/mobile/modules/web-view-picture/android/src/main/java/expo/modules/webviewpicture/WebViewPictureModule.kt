package expo.modules.webviewpicture

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.PixelCopy
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.nio.ByteBuffer
import java.nio.ByteOrder

class WebViewPictureModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WebViewPicture")

    // The web view drawing itself into a software canvas: it rasters what it shows there and then,
    // on this thread, where a hardware canvas would only record the draw for a frame that never
    // comes. The one way to a picture of a web view that is not on screen.
    AsyncFunction("picture") { viewTag: Int ->
      val root = appContext.findView<View>(viewTag) ?: return@AsyncFunction null
      val web = webViewIn(root) ?: return@AsyncFunction null
      if (web.width <= 0 || web.height <= 0) return@AsyncFunction null
      val began = SystemClock.elapsedRealtime()
      val bitmap = Bitmap.createBitmap(web.width, web.height, Bitmap.Config.ARGB_8888)
      web.draw(Canvas(bitmap))
      bytesOf(bitmap, SystemClock.elapsedRealtime() - began)
    }.runOnQueue(Queues.MAIN)

    // The web view's part of the window, copied from the frame last put on screen: the pixels the
    // GPU drew, read back off the main thread. Only of what is showing, and with whatever covers it.
    AsyncFunction("windowPicture") { viewTag: Int, promise: Promise ->
      val root = appContext.findView<View>(viewTag)
      val web = root?.let { webViewIn(it) }
      val window = appContext.currentActivity?.window
      if (web == null || window == null || web.width <= 0 || web.height <= 0) {
        promise.resolve(null)
        return@AsyncFunction
      }
      val at = IntArray(2)
      web.getLocationInWindow(at)
      val bitmap = Bitmap.createBitmap(web.width, web.height, Bitmap.Config.ARGB_8888)
      val began = SystemClock.elapsedRealtime()
      try {
        PixelCopy.request(
          window,
          Rect(at[0], at[1], at[0] + web.width, at[1] + web.height),
          bitmap,
          { result ->
            val took = SystemClock.elapsedRealtime() - began
            promise.resolve(if (result == PixelCopy.SUCCESS) bytesOf(bitmap, took) else null)
          },
          Handler(Looper.getMainLooper()),
        )
      } catch (e: IllegalArgumentException) {
        // The window has no surface to copy from, or the web view lies outside it.
        promise.resolve(null)
      }
    }.runOnQueue(Queues.MAIN)
  }

  private fun webViewIn(view: View): WebView? {
    if (view is WebView) return view
    if (view !is ViewGroup) return null
    for (i in 0 until view.childCount) {
      webViewIn(view.getChildAt(i))?.let { return it }
    }
    return null
  }

  // Twelve bytes of width, height and milliseconds taken, little-endian, then the pixels: RGBA,
  // premultiplied, a row after a row from the top.
  private fun bytesOf(bitmap: Bitmap, took: Long): ByteArray {
    val out = ByteBuffer.allocate(12 + bitmap.byteCount).order(ByteOrder.LITTLE_ENDIAN)
    out.putInt(bitmap.width).putInt(bitmap.height).putInt(took.toInt())
    bitmap.copyPixelsToBuffer(out)
    bitmap.recycle()
    return out.array()
  }
}
