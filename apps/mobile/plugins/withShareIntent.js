// Android에서 다른 앱의 공유 시트·텍스트 선택 메뉴로 Pullin’을 열 수 있게 intent-filter를 단다.
//   둘 다 ShareReceiverActivity(화면 없음)가 받아 MainActivity를 새 task로 다시 연다.
//   MainActivity가 바로 받으면 부른 앱의 task 안에 하나 더 생길 수 있어서다 (ShareReceiverActivity.kt 주석).
// 받는 쪽 코드는 modules/share-intent (로컬 Expo 모듈).
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

// 텍스트 선택 메뉴(PROCESS_TEXT)에 보이는 이름 — 공유 시트에는 앱 이름(Pullin’)이 그대로 보인다
const PROCESS_TEXT_LABEL = 'Pullin’에 저장';

const SEND = 'android.intent.action.SEND';
const PROCESS_TEXT = 'android.intent.action.PROCESS_TEXT';
const RECEIVER = 'expo.modules.shareintent.ShareReceiverActivity';
// 예전 이름 — prebuild --clean 없이 다시 돌릴 때 지운다
const OLD_RECEIVERS = ['expo.modules.shareintent.ProcessTextActivity'];

const filter = (action, mimeType, label) => ({
  ...(label ? { $: { 'android:label': label } } : {}),
  action: [{ $: { 'android:name': action } }],
  category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
  data: [{ $: { 'android:mimeType': mimeType } }],
});

function withShareIntent(config) {
  return withAndroidManifest(config, (cfg) => {
    const main = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    // 앱이 떠 있을 때 공유가 오면 새 화면을 쌓지 않고 onNewIntent로 받는다
    main.$['android:launchMode'] = 'singleTask';
    // 예전 플러그인이 MainActivity에 단 공유 필터는 뗀다
    main['intent-filter'] = (main['intent-filter'] ?? []).filter(
      (f) => !(f.action ?? []).some((a) => [SEND, PROCESS_TEXT].includes(a.$?.['android:name'])),
    );

    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.activity = (app.activity ?? []).filter((a) => ![RECEIVER, ...OLD_RECEIVERS].includes(a.$?.['android:name']));
    app.activity.push({
      $: {
        'android:name': RECEIVER,
        'android:exported': 'true',
        'android:excludeFromRecents': 'true',
        'android:noHistory': 'true',
        'android:theme': '@android:style/Theme.Translucent.NoTitleBar',
      },
      'intent-filter': [
        filter(SEND, 'text/plain'),
        filter(SEND, 'image/*'),
        filter(PROCESS_TEXT, 'text/plain', PROCESS_TEXT_LABEL),
      ],
    });
    return cfg;
  });
}

module.exports = withShareIntent;
