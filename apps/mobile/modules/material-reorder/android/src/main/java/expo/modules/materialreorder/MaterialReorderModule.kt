package expo.modules.materialreorder

import android.os.Build
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.widget.ScrollView
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector2D
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.VectorConverter
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.round
import androidx.compose.ui.zIndex
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.ExpoComposeView
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

data class ReorderProps(
  val keys: List<String> = emptyList(),
  val dragEnabled: Boolean = true,
  val gap: Float = 2f,
  val outerCorner: Float = 20f,
  val innerCorner: Float = 4f,
  val edgeTop: Float = 0f,
  val edgeBottom: Float = 0f
) : ComposeProps

class ReorderEvent(@Field val keys: List<String> = emptyList()) : Record

/**
 * A column of rows the user holds and drags into order, its rows the React children it is given
 * (an @expo/ui list item each), in the order of `keys`. Compose has no reorderable list of its
 * own — foundation 1.14 and material3 1.6 still have none (issuetracker b/181282427) — so this is
 * ours, and should give way to the official one once it ships.
 *
 * The column is Expressive's segmented list: it cuts each row to its place in the group (the
 * outer corners large, those between rows small) by where the row stands NOW, so the group stays
 * whole while a row is carried through it, and a lifted row is fully rounded and raised.
 *
 * It lies in React Native's scroll view, not a lazy list of its own: a settings list is short, and
 * the screen's scroll is what the bar's tone and the pull read. So the held row is placed from the
 * finger in WINDOW coordinates, never from drag deltas: the scroll view moving the column under a
 * still finger (the edge scroll) leaves deltas that count the scroll twice.
 */
class MaterialReorderModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MaterialReorder")

    View<ReorderProps>("MaterialReorderColumn") {
      val onReorder by Event<ReorderEvent>()

      Content { props ->
        // Draws none of the children: it only ties this scope to their coming and going. Each row
        // is handed its view below, so a row whose view React replaced (a key changed) is drawn
        // again; `Child(index)` would tie only the last row's scope, and the rest kept drawing
        // views that had gone.
        Children(composableScope) { false }
        val rows = (0 until view.childCount).map { view.getChildAt(it) as? ExpoComposeView<*> }
        ReorderColumn(
          props = props,
          rows = rows,
          row = { child ->
            key(child) {
              with(composableScope) {
                with(child) { Content() }
              }
            }
          },
          onReorder = { keys -> onReorder(ReorderEvent(keys)) }
        )
      }
    }
  }
}

private class Holder<T>(var value: T)

@Composable
private fun ReorderColumn(
  props: ReorderProps,
  rows: List<ExpoComposeView<*>?>,
  row: @Composable (ExpoComposeView<*>) -> Unit,
  onReorder: (List<String>) -> Unit
) {
  val density = LocalDensity.current
  val host = LocalView.current
  val scope = rememberCoroutineScope()
  // Read through these in the gesture's callbacks, which outlive the composition they were made in.
  val current by rememberUpdatedState(props)
  val report by rememberUpdatedState(onReorder)
  val keys = props.keys

  // The order the rows stand in while one is carried, and after it is put down until the screen
  // hands the order back (or doesn't, and the rows return to its order).
  var pending by remember { mutableStateOf<List<String>?>(null) }
  var lifted by remember { mutableStateOf<String?>(null) }
  var held by remember { mutableStateOf(false) }
  var dy by remember { mutableFloatStateOf(0f) }
  val heights = remember { HashMap<String, Int>() }
  val items = remember { HashMap<String, LayoutCoordinates>() }
  val column = remember { Holder<LayoutCoordinates?>(null) }
  val finger = remember { Holder(0f) }
  val grab = remember { Holder(0f) }
  val settle = remember { Holder<Job?>(null) }

  LaunchedEffect(keys) {
    if (!held) pending = null
  }

  val visual = pending?.let { p -> p.filter { it in keys } + keys.filter { it !in p } } ?: keys
  val shown by rememberUpdatedState(visual)

  fun slotTop(order: List<String>, index: Int): Float {
    val gapPx = with(density) { current.gap.dp.toPx() }
    var top = 0f
    for (i in 0 until index) top += (heights[order[i]] ?: 0) + gapPx
    return top
  }

  fun hostTop(): Float {
    val at = IntArray(2)
    host.getLocationInWindow(at)
    return at[1].toFloat()
  }

  fun columnTop(): Float = hostTop() + (column.value?.let { it.localToRoot(Offset.Zero).y } ?: 0f)

  fun tick() {
    val effect = if (Build.VERSION.SDK_INT >= 34) HapticFeedbackConstants.SEGMENT_TICK else HapticFeedbackConstants.CLOCK_TICK
    host.performHapticFeedback(effect)
  }

  // Places the held row under the finger, then moves it past every neighbour whose middle it has
  // crossed: on a fast drag, several in one go.
  fun follow() {
    val key = lifted ?: return
    var order = pending ?: return
    val colTop = columnTop()
    while (true) {
      val i = order.indexOf(key)
      if (i < 0) return
      val h = heights[key] ?: 0
      dy = finger.value - grab.value - colTop - slotTop(order, i)
      val centre = slotTop(order, i) + dy + h / 2f
      val next = order.getOrNull(i + 1)
      if (next != null && centre > slotTop(order, i + 1) + (heights[next] ?: 0) / 2f) {
        order = order.toMutableList().also { it[i] = next; it[i + 1] = key }
        pending = order
        tick()
        continue
      }
      val prev = order.getOrNull(i - 1)
      if (prev != null && centre < slotTop(order, i - 1) + (heights[prev] ?: 0) / 2f) {
        order = order.toMutableList().also { it[i] = prev; it[i - 1] = key }
        pending = order
        tick()
        continue
      }
      return
    }
  }

  // Scrolls the screen while the held row is near the edge it is carried toward, the bars'
  // extents taken off the scroll view's frame.
  fun edgeScroll() = scope.launch {
    val scroller = scrollViewAbove(host) ?: return@launch
    val zone = with(density) { 72.dp.toPx() }
    val fastest = with(density) { 14.dp.toPx() }
    val top = with(density) { current.edgeTop.dp.toPx() }
    val bottom = with(density) { current.edgeBottom.dp.toPx() }
    while (held) {
      withFrameNanos { }
      val key = lifted ?: break
      val order = pending ?: break
      val at = IntArray(2)
      scroller.getLocationInWindow(at)
      val viewTop = at[1] + top
      val viewBottom = at[1] + scroller.height - bottom
      val rowTop = columnTop() + slotTop(order, order.indexOf(key)) + dy
      val rowBottom = rowTop + (heights[key] ?: 0)
      val speed = when {
        rowTop < viewTop + zone -> -fastest * ((viewTop + zone - rowTop) / zone).coerceIn(0f, 1f)
        rowBottom > viewBottom - zone -> fastest * ((rowBottom - (viewBottom - zone)) / zone).coerceIn(0f, 1f)
        else -> 0f
      }
      val step = speed.roundToInt()
      if (step != 0) {
        val before = scroller.scrollY
        scroller.scrollBy(0, step)
        if (scroller.scrollY != before) follow()
      }
    }
  }

  fun drop() {
    if (!held) return
    held = false
    val order = pending
    if (order != null && order != current.keys) report(order)
    if (Build.VERSION.SDK_INT >= 30) host.performHapticFeedback(HapticFeedbackConstants.GESTURE_END)
    val dropped = lifted
    settle.value = scope.launch {
      animate(dy, 0f, animationSpec = spring(stiffness = Spring.StiffnessMediumLow)) { value, _ -> dy = value }
      if (lifted == dropped) lifted = null
      // The screen hands the new order back as `keys`, which clears this; one that doesn't is
      // given a moment, and then its order stands.
      delay(1000)
      if (!held) pending = null
    }
  }

  fun move(key: String, by: Int): Boolean {
    val order = shown.toMutableList()
    val i = order.indexOf(key)
    val j = i + by
    if (i < 0 || j < 0 || j >= order.size) return false
    order.removeAt(i)
    order.add(j, key)
    report(order)
    return true
  }

  val outer = props.outerCorner.dp
  val inner = props.innerCorner.dp
  Column(
    verticalArrangement = Arrangement.spacedBy(props.gap.dp),
    modifier = Modifier.fillMaxWidth().onGloballyPositioned { column.value = it }
  ) {
    visual.forEachIndexed { index, rowKey ->
      val child = rows.getOrNull(keys.indexOf(rowKey)) ?: return@forEachIndexed
      if (child.shouldUseAndroidLayout) return@forEachIndexed
      key(rowKey) {
        val isLifted = lifted == rowKey
        val raised = isLifted && held
        val topCorner by animateDpAsState(if (raised || index == 0) outer else inner, label = "top")
        val bottomCorner by animateDpAsState(if (raised || index == visual.lastIndex) outer else inner, label = "bottom")
        val elevation by animateDpAsState(if (raised) 8.dp else 0.dp, label = "lift")
        val shape = RoundedCornerShape(topCorner, topCorner, bottomCorner, bottomCorner)
        Box(
          Modifier
            .zIndex(if (isLifted) 1f else 0f)
            .then(if (isLifted) Modifier.graphicsLayer { translationY = dy } else Modifier.animatePlacement())
            .shadow(elevation, shape)
            .clip(shape)
            .onSizeChanged { heights[rowKey] = it.height }
            .onGloballyPositioned { items[rowKey] = it }
            .semantics {
              customActions = listOf(
                CustomAccessibilityAction("Move up") { move(rowKey, -1) },
                CustomAccessibilityAction("Move down") { move(rowKey, 1) }
              )
            }
            .pointerInput(rowKey, props.dragEnabled) {
              if (!props.dragEnabled) return@pointerInput
              detectDragGesturesAfterLongPress(
                onDragStart = { at ->
                  val coords = items[rowKey] ?: return@detectDragGesturesAfterLongPress
                  settle.value?.cancel()
                  val order = shown
                  pending = order
                  lifted = rowKey
                  held = true
                  dy = 0f
                  finger.value = hostTop() + coords.localToRoot(at).y
                  grab.value = finger.value - (columnTop() + slotTop(order, order.indexOf(rowKey)))
                  (host.parent as? ViewGroup)?.requestDisallowInterceptTouchEvent(true)
                  host.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
                  edgeScroll()
                },
                onDrag = { change, _ ->
                  change.consume()
                  val coords = items[rowKey] ?: return@detectDragGesturesAfterLongPress
                  finger.value = hostTop() + coords.localToRoot(change.position).y
                  follow()
                },
                onDragEnd = { drop() },
                onDragCancel = { drop() }
              )
            }
        ) {
          row(child)
        }
      }
    }
  }
}

private fun scrollViewAbove(view: View): ScrollView? {
  var parent = view.parent
  while (parent != null) {
    if (parent is ScrollView) return parent
    parent = parent.parent
  }
  return null
}

/** A row moved by the order changing glides from where it stood to where it now stands. */
private fun Modifier.animatePlacement(): Modifier = composed {
  val scope = rememberCoroutineScope()
  var target by remember { mutableStateOf(IntOffset.Zero) }
  val anim = remember { Holder<Animatable<IntOffset, AnimationVector2D>?>(null) }
  this
    .onPlaced { target = it.positionInParent().round() }
    .offset {
      val current = anim.value ?: Animatable(target, IntOffset.VectorConverter).also { anim.value = it }
      if (current.targetValue != target) {
        scope.launch { current.animateTo(target, spring(stiffness = Spring.StiffnessMediumLow)) }
      }
      current.value - target
    }
}
