package expo.modules.shareintent

import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.util.Log
import android.webkit.MimeTypeMap
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

private const val TAG = "ShareIntent"
private const val EVENT_SHARE = "onShare"
private const val CACHE_SUBDIR = "share-intent"
private const val CACHE_TTL_MS = 24L * 60 * 60 * 1000

/**
 * 다른 앱의 공유 시트(ACTION_SEND: text/plain, 이미지 한 장)와
 * 텍스트 선택 메뉴(ACTION_PROCESS_TEXT)로 들어온 내용을 JS에 넘긴다. Android 전용.
 *
 * - 앱이 공유로 처음 켜지면: JS가 getInitialShare()로 activity.intent를 한 번 꺼내 간다.
 * - 이미 떠 있던 앱에 공유가 오면(singleTask → onNewIntent): JS 리스너가 있으면 onShare 이벤트,
 *   없으면 pending에 두었다가 getInitialShare()가 꺼내 간다. (같은 공유를 두 번 주지 않게)
 * - 읽은 intent는 action/extra를 지워서 화면 재생성·재개 때 다시 들어오지 않게 한다.
 */
class ShareIntentModule : Module() {
  private val lock = Any()
  private var pending: Map<String, Any?>? = null

  @Volatile
  private var hasListeners = false

  override fun definition() = ModuleDefinition {
    Name("ShareIntent")

    Events(EVENT_SHARE)

    OnStartObserving(EVENT_SHARE) { hasListeners = true }
    OnStopObserving(EVENT_SHARE) { hasListeners = false }

    Function("getInitialShare") { takeInitialShare() }

    Function("returnToSourceApp") {
      // 공유는 singleTask라서 우리 task에서 열린다 → task째 뒤로 보내면 바로 아래에 있던 원래 앱이 보인다.
      // 텍스트 선택 메뉴도 ProcessTextActivity가 새 task로 다시 열어 주므로 같다 (부른 앱 task 안에 열리지 않게).
      // finish()와 달리 RN 화면·JS를 살려 둬서 다음 공유가 빠르다.
      val activity = appContext.currentActivity
      activity?.runOnUiThread { activity.moveTaskToBack(true) }
      Unit
    }

    OnNewIntent { intent ->
      val payload = consume(intent) ?: return@OnNewIntent
      if (hasListeners) {
        sendEvent(EVENT_SHARE, payload)
      } else {
        synchronized(lock) { pending = payload }
      }
    }
  }

  private fun takeInitialShare(): Map<String, Any?>? {
    synchronized(lock) {
      val p = pending
      if (p != null) {
        pending = null
        return p
      }
    }
    val activity = appContext.currentActivity ?: return null
    return consume(activity.intent)
  }

  /** 공유 intent면 payload로 바꾸고 intent를 비운다. 공유가 아니면 null. */
  private fun consume(intent: Intent?): Map<String, Any?>? {
    if (intent == null) return null
    synchronized(lock) {
      // 최근 앱 목록에서 다시 연 경우: 예전 공유 intent가 그대로 다시 오므로 버린다
      if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) {
        if (isShareAction(intent.action)) clear(intent)
        return null
      }
      val payload = when (intent.action) {
        Intent.ACTION_SEND -> parseSend(intent)
        Intent.ACTION_PROCESS_TEXT -> textPayload(intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT), "process_text")
        else -> return null
      }
      clear(intent)
      return payload
    }
  }

  private fun parseSend(intent: Intent): Map<String, Any?>? {
    val type = intent.type ?: ""
    if (type.startsWith("image/")) {
      val uri = streamUri(intent) ?: return null
      return copyImage(uri, type)
    }
    return textPayload(intent.getCharSequenceExtra(Intent.EXTRA_TEXT), "send")
  }

  private fun textPayload(text: CharSequence?, via: String): Map<String, Any?>? {
    val s = text?.toString() ?: return null
    if (s.isBlank()) return null
    return mapOf("kind" to "text", "text" to s, "via" to via)
  }

  private fun streamUri(intent: Intent): Uri? {
    val uri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableExtra(Intent.EXTRA_STREAM) as? Uri
    }
    // 일부 앱은 EXTRA_STREAM 없이 ClipData에만 넣는다
    return uri ?: intent.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.uri
  }

  /**
   * content:// 읽기 권한은 받은 activity가 살아 있는 동안만 유효해서 바로 캐시에 복사한다.
   * expo-image-manipulator가 읽을 수 있는 file:// 경로를 돌려준다.
   */
  private fun copyImage(uri: Uri, intentType: String): Map<String, Any?>? {
    val context = appContext.reactContext ?: return null
    val resolver: ContentResolver = context.contentResolver
    val resolvedType = runCatching { resolver.getType(uri) }.getOrNull()
    val mimeType = resolvedType?.takeIf { it.startsWith("image/") }
      ?: intentType.takeIf { it != "image/*" }
    val ext = mimeType?.let { MimeTypeMap.getSingleton().getExtensionFromMimeType(it) } ?: "jpg"

    val dir = File(context.cacheDir, CACHE_SUBDIR)
    if (!dir.exists() && !dir.mkdirs()) return null
    cleanOldFiles(dir)
    val file = File(dir, "${UUID.randomUUID()}.$ext")
    return try {
      val input = resolver.openInputStream(uri) ?: return null
      input.use { src -> file.outputStream().use { dst -> src.copyTo(dst) } }
      mapOf("kind" to "image", "uri" to Uri.fromFile(file).toString(), "mimeType" to mimeType, "via" to "send")
    } catch (e: Exception) {
      Log.w(TAG, "공유 이미지 복사 실패: $uri", e)
      file.delete()
      null
    }
  }

  private fun cleanOldFiles(dir: File) {
    val cutoff = System.currentTimeMillis() - CACHE_TTL_MS
    dir.listFiles()?.forEach { if (it.lastModified() < cutoff) it.delete() }
  }

  companion object {
    internal fun isShareAction(action: String?) =
      action == Intent.ACTION_SEND || action == Intent.ACTION_PROCESS_TEXT

    /** 읽은(또는 버릴) 공유 intent를 평범한 실행 intent처럼 만든다. */
    internal fun clear(intent: Intent) {
      intent.action = Intent.ACTION_MAIN
      intent.removeExtra(Intent.EXTRA_TEXT)
      intent.removeExtra(Intent.EXTRA_SUBJECT)
      intent.removeExtra(Intent.EXTRA_STREAM)
      intent.removeExtra(Intent.EXTRA_PROCESS_TEXT)
      intent.removeExtra(Intent.EXTRA_PROCESS_TEXT_READONLY)
      intent.clipData = null
    }
  }
}
