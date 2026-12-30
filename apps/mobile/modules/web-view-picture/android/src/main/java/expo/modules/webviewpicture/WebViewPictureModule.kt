package expo.modules.webviewpicture

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.nio.ByteBuffer
import java.nio.ByteOrder

class WebViewPictureModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WebViewPicture")

    AsyncFunction("picture") { viewTag: Int ->
      val root = appContext.findView<View>(viewTag) ?: return@AsyncFunction null
      val web = webViewIn(root) ?: return@AsyncFunction null
      if (web.width <= 0 || web.height <= 0) return@AsyncFunction null
      // A software canvas: the web view rasters what it shows into it there and then, where a
      // hardware one would only record the draw for a frame that never comes.
      val bitmap = Bitmap.createBitmap(web.width, web.height, Bitmap.Config.ARGB_8888)
      web.draw(Canvas(bitmap))
      val out = ByteBuffer.allocate(8 + bitmap.byteCount).order(ByteOrder.LITTLE_ENDIAN)
      out.putInt(bitmap.width).putInt(bitmap.height)
      bitmap.copyPixelsToBuffer(out)
      bitmap.recycle()
      out.array()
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
}
