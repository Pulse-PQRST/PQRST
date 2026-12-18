package expo.modules.shareintent

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * 다른 앱의 공유 시트(ACTION_SEND)와 텍스트 선택 메뉴(ACTION_PROCESS_TEXT)를 받아
 * MainActivity를 새 task로 다시 열고 바로 닫히는 화면 없는 activity.
 *
 * 다른 앱이 startActivityForResult로 열면(PROCESS_TEXT는 항상, 공유 시트는 앱에 따라) Android는
 * singleTask인 MainActivity라도 부른 앱의 task 안에 하나 더 만든다. 그러면
 *  - 보낸 뒤 returnToSourceApp()의 moveTaskToBack이 부른 앱 task째 뒤로 보내서 원래 앱까지 사라지고,
 *  - React 화면이 둘이 되는데 expo-router의 router는 앱에 하나뿐이라, 나중 화면이 닫힐 때 router를 비워서
 *    원래 화면의 router.push/back이 "The imperative router is unavailable…"로 죽는다.
 * 여기서 FLAG_ACTIVITY_NEW_TASK로 다시 열면 MainActivity는 늘 우리 task의 하나뿐이다.
 * 부른 앱에는 결과 없이(RESULT_CANCELED) 돌아간다.
 */
class ShareReceiverActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val source = intent
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    if (source != null && ShareIntentModule.isShareAction(source.action) && launch != null) {
      launch.action = source.action
      launch.setDataAndType(null, source.type)
      source.extras?.let { launch.putExtras(it) }
      // 공유 이미지(content://) 읽기 권한은 받은 activity에만 있다 → clipData와 함께 MainActivity에 넘긴다
      launch.clipData = source.clipData
      launch.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      launch.removeCategory(Intent.CATEGORY_LAUNCHER)
      launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      startActivity(launch)
    }
    finish()
  }
}
