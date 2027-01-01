import ExpoModulesCore
import UIKit

public class SelectionMenuModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SelectionMenu")

    View(SelectionMenuView.self) {
      Events("onItem")

      Prop("items") { (view: SelectionMenuView, items: [[String: String]]?) in
        view.items = (items ?? []).compactMap { item in
          guard let key = item["key"], let label = item["label"] else { return nil }
          return (key, label)
        }
      }
      Prop("tint") { (view: SelectionMenuView, tint: UIColor?) in
        view.tintColor = tint
      }
    }
  }
}

/// The system builds the menu over a selection by asking each responder from the text up, so a
/// view around the text can add to it without owning the text.
final class SelectionMenuView: ExpoView {
  var items: [(key: String, label: String)] = []
  let onItem = EventDispatcher()

  // A menu command is a selector found up the responder chain, so each item needs one of its own.
  private static let slots: [Selector] = [
    #selector(pickFirst(_:)), #selector(pickSecond(_:)), #selector(pickThird(_:)), #selector(pickFourth(_:)),
  ]

  override func buildMenu(with builder: UIMenuBuilder) {
    super.buildMenu(with: builder)
    guard builder.system == .context, !items.isEmpty else { return }
    let commands = zip(items, Self.slots).map { item, slot in UICommand(title: item.label, action: slot) }
    let menu = UIMenu(title: "", options: .displayInline, children: commands)
    if builder.menu(for: .standardEdit) != nil {
      builder.insertSibling(menu, beforeMenu: .standardEdit)
    } else {
      builder.insertChild(menu, atStartOfMenu: .root)
    }
  }

  override func canPerformAction(_ action: Selector, withSender sender: Any?) -> Bool {
    if let slot = Self.slots.firstIndex(of: action) { return slot < items.count }
    return super.canPerformAction(action, withSender: sender)
  }

  private func pick(_ slot: Int) {
    guard slot < items.count else { return }
    onItem(["key": items[slot].key])
  }

  @objc private func pickFirst(_ sender: Any?) { pick(0) }
  @objc private func pickSecond(_ sender: Any?) { pick(1) }
  @objc private func pickThird(_ sender: Any?) { pick(2) }
  @objc private func pickFourth(_ sender: Any?) { pick(3) }
}
