package expo.modules.shareintent

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * 텍스트 선택 메뉴(ACTION_PROCESS_TEXT)를 받아 MainActivity에 넘기고 바로 닫히는 화면 없는 activity.
 *
 * 다른 앱은 PROCESS_TEXT를 startActivityForResult로 연다. 그러면 Android는 singleTask인 MainActivity라도
 * 부른 앱의 task 안에 새로 만든다. 그 상태에서 returnToSourceApp()이 moveTaskToBack을 부르면
 * 부른 앱의 task가 통째로 뒤로 가서 원래 앱까지 사라진다.
 * 여기서 FLAG_ACTIVITY_NEW_TASK로 다시 열면 공유 시트(ACTION_SEND)와 똑같이 우리 task에서 열린다.
 * 부른 앱에는 결과 없이(RESULT_CANCELED) 돌아가므로 고른 글자는 바뀌지 않는다.
 */
class ProcessTextActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val source = intent
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    if (source?.action == Intent.ACTION_PROCESS_TEXT && launch != null) {
      launch.action = Intent.ACTION_PROCESS_TEXT
      launch.setDataAndType(null, source.type ?: "text/plain")
      source.extras?.let { launch.putExtras(it) }
      launch.removeCategory(Intent.CATEGORY_LAUNCHER)
      launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      startActivity(launch)
    }
    finish()
  }
}
