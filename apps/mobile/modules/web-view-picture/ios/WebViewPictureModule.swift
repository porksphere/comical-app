import ExpoModulesCore
import UIKit
import WebKit

public class WebViewPictureModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WebViewPicture")

    // The web view's own snapshot, of what it has on screen now: with no wait for a screen update
    // the render server copies the web view's layer, where the wait can hold the main thread.
    AsyncFunction("snapshot") { (viewTag: Int, promise: Promise) in
      guard
        let root = self.appContext?.findView(withTag: viewTag, ofType: UIView.self),
        let web = Self.webView(in: root)
      else {
        promise.resolve()
        return
      }
      let began = CACurrentMediaTime()
      let configuration = WKSnapshotConfiguration()
      configuration.afterScreenUpdates = false
      web.takeSnapshot(with: configuration) { image, _ in
        let took = (CACurrentMediaTime() - began) * 1000
        guard let image, let bytes = Self.bytes(of: image, took: took) else {
          promise.resolve()
          return
        }
        promise.resolve(bytes)
      }
    }.runOnQueue(.main)
  }

  private static func webView(in view: UIView) -> WKWebView? {
    if let web = view as? WKWebView { return web }
    for child in view.subviews {
      if let web = webView(in: child) { return web }
    }
    return nil
  }

  /// Twelve bytes of width, height and milliseconds taken, little-endian, then the pixels: RGBA,
  /// premultiplied, a row after a row from the top.
  private static func bytes(of image: UIImage, took: Double) -> Data? {
    let drawn = image.cgImage ?? UIGraphicsImageRenderer(size: image.size).image { _ in image.draw(at: .zero) }.cgImage
    guard let picture = drawn else { return nil }
    let width = picture.width
    let height = picture.height
    var data = Data(count: 12 + width * height * 4)
    let filled = data.withUnsafeMutableBytes { (raw: UnsafeMutableRawBufferPointer) -> Bool in
      guard let base = raw.baseAddress else { return false }
      raw.storeBytes(of: Int32(width).littleEndian, toByteOffset: 0, as: Int32.self)
      raw.storeBytes(of: Int32(height).littleEndian, toByteOffset: 4, as: Int32.self)
      raw.storeBytes(of: Int32(took.rounded()).littleEndian, toByteOffset: 8, as: Int32.self)
      guard
        let context = CGContext(
          data: base + 12,
          width: width,
          height: height,
          bitsPerComponent: 8,
          bytesPerRow: width * 4,
          space: CGColorSpaceCreateDeviceRGB(),
          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        )
      else { return false }
      context.draw(picture, in: CGRect(x: 0, y: 0, width: width, height: height))
      return true
    }
    return filled ? data : nil
  }
}
