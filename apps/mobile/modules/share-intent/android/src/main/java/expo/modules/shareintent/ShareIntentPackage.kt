package expo.modules.shareintent

import android.app.Activity
import android.content.Context
import android.os.Bundle
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/**
 * 앱이 백그라운드에서 죽은 뒤(공유 후 moveTaskToBack으로 뒤에 있다가 흔함) 다시 열리면
 * Android는 처음 받은 공유 intent로 MainActivity를 복원한다 → 같은 공유가 또 들어온다.
 * 복원(savedInstanceState != null)이면 JS가 읽기 전에 intent를 비운다.
 */
class ShareIntentPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context?): List<ReactActivityLifecycleListener> =
    listOf(object : ReactActivityLifecycleListener {
      override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
        val intent = activity.intent ?: return
        if (savedInstanceState != null && ShareIntentModule.isShareAction(intent.action)) {
          ShareIntentModule.clear(intent)
        }
      }
    })
}
