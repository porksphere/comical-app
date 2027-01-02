import ExpoModulesCore
import UIKit

public class ReservedRegionsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ReservedRegions")

    View(ReservedRegionsView.self) {
      Events("onRegions")
    }
  }
}

final class ReservedRegionsView: ExpoView {
  let onRegions = EventDispatcher()

  private var reported: [Double]?

  // UIKit runs `updateConstraints` again when a region read in it changes, and only runs it at
  // all for a view that says its layout is by constraints.
  override class var requiresConstraintBasedLayout: Bool {
    return true
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    setNeedsUpdateConstraints()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    report()
  }

  override func updateConstraints() {
    report()
    super.updateConstraints()
  }

  private func report() {
    guard window != nil, #available(iOS 27.1, tvOS 27.1, *) else {
      return
    }
    // A region's frame holds room around the hardware that keeps touches clear of it (`margins`):
    // what covers the page is the frame without it.
    let frames = reservedRegions(kind: .occlusion).map { $0.frame.inset(by: $0.margins) }
    var flat = [Double(bounds.width), Double(bounds.height)]
    for frame in frames {
      flat.append(contentsOf: [Double(frame.minX), Double(frame.minY), Double(frame.width), Double(frame.height)])
    }
    guard flat != reported else {
      return
    }
    reported = flat
    onRegions([
      "width": Double(bounds.width),
      "height": Double(bounds.height),
      "regions": frames.map { frame in
        ["x": Double(frame.minX), "y": Double(frame.minY), "width": Double(frame.width), "height": Double(frame.height)]
      },
    ])
  }
}
