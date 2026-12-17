// Android에서 다른 앱의 공유·텍스트 선택 메뉴로 PQRST를 열 수 있게 MainActivity에 intent-filter를 단다.
// 받는 쪽 코드는 modules/share-intent (로컬 Expo 모듈).
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

// 텍스트 선택 메뉴(PROCESS_TEXT)에 보이는 이름 — 공유 시트에는 앱 이름(PQRST)이 그대로 보인다
const PROCESS_TEXT_LABEL = 'PQRST에 저장';

const FILTERS = [
  { action: 'android.intent.action.SEND', mimeType: 'text/plain' },
  { action: 'android.intent.action.SEND', mimeType: 'image/*' },
  { action: 'android.intent.action.PROCESS_TEXT', mimeType: 'text/plain', label: PROCESS_TEXT_LABEL },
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

    const filters = (activity['intent-filter'] ??= []);
    for (const f of FILTERS) {
      if (hasFilter(filters, f)) continue;
      filters.push({
        ...(f.label ? { $: { 'android:label': f.label } } : {}),
        action: [{ $: { 'android:name': f.action } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        data: [{ $: { 'android:mimeType': f.mimeType } }],
      });
    }
    return cfg;
  });
}

module.exports = withShareIntent;
