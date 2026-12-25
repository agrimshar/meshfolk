package com.meshfolk.hidescreen

import android.os.Build
import android.view.WindowManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Keeps the app's picture out of the app switcher, and out of screenshots and recordings, while App
 * lock is on. Its only caller is src/features/settings/lock/engine.ts.
 *
 * Our own and not expo-screen-capture: that package also listens for screenshots from the start of
 * the app, so from Android 14 on the phone says "meshfolk detected this screenshot" at every one.
 * This module listens to nothing and needs no permission.
 */
class HideScreenModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("HideScreen")

    AsyncFunction("setHidden") { hidden: Boolean ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      if (hidden) {
        activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
      } else {
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
      }
      // The switcher asks for this one first: it holds even where a maker's switcher ignores the flag.
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        activity.setRecentsScreenshotEnabled(!hidden)
      }
    }.runOnQueue(Queues.MAIN)
  }
}
