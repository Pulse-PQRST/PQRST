// Android에서 다른 앱의 공유·텍스트 선택 메뉴로 PQRST를 열 수 있게 intent-filter를 단다.
//   공유 시트(SEND)는 MainActivity가 바로 받는다.
//   텍스트 선택 메뉴(PROCESS_TEXT)는 ProcessTextActivity가 받아 MainActivity를 새 task로 다시 연다.
//   MainActivity가 바로 받으면 부른 앱의 task 안에 열려서, 보낸 뒤 원래 앱까지 같이 뒤로 간다 (ProcessTextActivity.kt 주석).
// 받는 쪽 코드는 modules/share-intent (로컬 Expo 모듈).
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

// 텍스트 선택 메뉴(PROCESS_TEXT)에 보이는 이름 — 공유 시트에는 앱 이름(PQRST)이 그대로 보인다
const PROCESS_TEXT_LABEL = 'PQRST에 저장';

const PROCESS_TEXT = 'android.intent.action.PROCESS_TEXT';
const PROCESS_TEXT_ACTIVITY = 'expo.modules.shareintent.ProcessTextActivity';

const FILTERS = [
  { action: 'android.intent.action.SEND', mimeType: 'text/plain' },
  { action: 'android.intent.action.SEND', mimeType: 'image/*' },
];

function hasFilter(filters, { action, mimeType }) {
  return filters.some(
    (f) =>
      (f.action ?? []).some((a) => a.$?.['android:name'] === action) &&
      (f.data ?? []).some((d) => d.$?.['android:mimeType'] === mimeType),
  );
}

function withShareIntent(config) {
  return withAndroidManifest(config, (cfg) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    // 이미 떠 있는 앱에 공유가 오면 새 화면을 쌓지 않고 onNewIntent로 받는다
    activity.$['android:launchMode'] = 'singleTask';

    // 예전 플러그인이 MainActivity에 단 PROCESS_TEXT는 뗀다 (prebuild --clean 없이 다시 돌릴 때)
    const filters = (activity['intent-filter'] ?? []).filter(
      (f) => !(f.action ?? []).some((a) => a.$?.['android:name'] === PROCESS_TEXT),
    );
    activity['intent-filter'] = filters;
    for (const f of FILTERS) {
      if (hasFilter(filters, f)) continue;
      filters.push({
        action: [{ $: { 'android:name': f.action } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        data: [{ $: { 'android:mimeType': f.mimeType } }],
      });
    }

    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.activity = (app.activity ?? []).filter((a) => a.$?.['android:name'] !== PROCESS_TEXT_ACTIVITY);
    app.activity.push({
      $: {
        'android:name': PROCESS_TEXT_ACTIVITY,
        'android:label': PROCESS_TEXT_LABEL,
        'android:exported': 'true',
        'android:excludeFromRecents': 'true',
        'android:noHistory': 'true',
        'android:theme': '@android:style/Theme.Translucent.NoTitleBar',
      },
      'intent-filter': [
        {
          action: [{ $: { 'android:name': PROCESS_TEXT } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
          data: [{ $: { 'android:mimeType': 'text/plain' } }],
        },
      ],
    });
    return cfg;
  });
}

module.exports = withShareIntent;
