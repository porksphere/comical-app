package expo.modules.selectionmenu

import android.content.Context
import android.graphics.Rect
import android.view.ActionMode
import android.view.Menu
import android.view.MenuItem
import android.view.View
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

class SelectionMenuModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SelectionMenu")

    View(SelectionMenuView::class) {
      Events("onItem")

      Prop("items") { view: SelectionMenuView, items: List<Map<String, String>>? ->
        view.items = (items ?: emptyList()).mapNotNull { item ->
          val key = item["key"] ?: return@mapNotNull null
          val label = item["label"] ?: return@mapNotNull null
          key to label
        }
      }
    }
  }
}

// A view starts the menu over its selection through its parents, so a view around the text can
// add to the menu without owning the text.
class SelectionMenuView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  var items: List<Pair<String, String>> = emptyList()
  private val onItem by EventDispatcher()

  override fun startActionModeForChild(originalView: View, callback: ActionMode.Callback, type: Int): ActionMode? {
    if (items.isEmpty() || type != ActionMode.TYPE_FLOATING) {
      return super.startActionModeForChild(originalView, callback, type)
    }
    return super.startActionModeForChild(originalView, WithItems(callback), type)
  }

  private inner class WithItems(private val inner: ActionMode.Callback) : ActionMode.Callback2() {
    private fun add(menu: Menu) {
      items.forEachIndexed { index, (_, label) ->
        menu.add(GROUP, FIRST + index, 0, label).setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS)
      }
    }

    override fun onCreateActionMode(mode: ActionMode, menu: Menu): Boolean {
      val made = inner.onCreateActionMode(mode, menu)
      if (made) add(menu)
      return made
    }

    // The text's owner may clear the menu and fill it again here.
    override fun onPrepareActionMode(mode: ActionMode, menu: Menu): Boolean {
      val changed = inner.onPrepareActionMode(mode, menu)
      if (menu.findItem(FIRST) != null) return changed
      add(menu)
      return true
    }

    override fun onActionItemClicked(mode: ActionMode, item: MenuItem): Boolean {
      if (item.groupId != GROUP) return inner.onActionItemClicked(mode, item)
      items.getOrNull(item.itemId - FIRST)?.let { (key, _) -> onItem(mapOf("key" to key)) }
      mode.finish()
      return true
    }

    override fun onDestroyActionMode(mode: ActionMode) = inner.onDestroyActionMode(mode)

    override fun onGetContentRect(mode: ActionMode, view: View, outRect: Rect) {
      if (inner is ActionMode.Callback2) inner.onGetContentRect(mode, view, outRect) else super.onGetContentRect(mode, view, outRect)
    }
  }

  private companion object {
    const val GROUP = 0x5e1ec7
    const val FIRST = 0x5e1ec700
  }
}
