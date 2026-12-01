package expo.modules.systemback

import android.app.Activity
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference

/**
 * React Native's back callback, made to work under predictive back and handed to the system while
 * the app would only leave on back, so the gesture shows the home screen behind the app.
 *
 * React Native registers that callback with the activity's back dispatcher only on Android 16 and
 * later (a target of 36 on a device of 36). Before that it relies on `onBackPressed()`, which
 * Android 13 to 15 stop calling once the app opts into predictive back: there back skipped the app
 * altogether and every press left it. So on those versions it is registered here, the way 16 does
 * it; React Native's own exit (`invokeDefaultOnBackPressed`) switches it off before it leaves.
 *
 * Android draws the home preview only while no back callback is enabled, so `setAppTakesBack`
 * switches the callback off while back would only leave the app. The callback is private to
 * `ReactActivity`, so it is reached by its field (its name kept through minification,
 * `proguard-rules.pro`): where it can't be found, nothing here changes.
 */
class SystemBackModule : Module() {
  private var registeredFor = WeakReference<Activity>(null)

  override fun definition() = ModuleDefinition {
    Name("SystemBack")

    // Before JavaScript has said anything, so back reaches the app from its first frame. Posted:
    // a module made while the activity is already in front hears this on the JavaScript thread,
    // and the dispatcher only takes a callback on the main one.
    OnActivityEntersForeground {
      appContext.currentActivity?.runOnUiThread { reactCallback() }
    }

    AsyncFunction("setAppTakesBack") { takes: Boolean ->
      val callback = reactCallback() ?: return@AsyncFunction false
      callback.isEnabled = takes
      true
    }.runOnQueue(Queues.MAIN)
  }

  private fun reactCallback(): OnBackPressedCallback? {
    val activity = appContext.currentActivity as? ComponentActivity ?: return null
    val callback = runCatching { callbackOf(activity) }.getOrNull() ?: return null
    if (Build.VERSION.SDK_INT >= 33 && !registersItself(activity) && registeredFor.get() !== activity) {
      activity.onBackPressedDispatcher.addCallback(activity, callback)
      registeredFor = WeakReference(activity)
    }
    return callback
  }

  // React Native's own condition (`AndroidVersion.isAtLeastTargetSdk36`).
  private fun registersItself(activity: Activity): Boolean =
    Build.VERSION.SDK_INT >= 36 && activity.applicationInfo.targetSdkVersion >= 36

  // Found by the field's name up the activity's classes, never by `ReactActivity`'s: minification
  // keeps the field's name and renames the class.
  private fun callbackOf(activity: Activity): OnBackPressedCallback? {
    val field = generateSequence<Class<*>>(activity.javaClass) { it.superclass }
      .firstNotNullOfOrNull { owner -> owner.declaredFields.firstOrNull { it.name == CALLBACK_FIELD } }
      ?: return null
    field.isAccessible = true
    return field.get(activity) as? OnBackPressedCallback
  }

  private companion object {
    const val CALLBACK_FIELD = "mBackPressedCallback"
  }
}
