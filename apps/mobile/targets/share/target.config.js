// iOS 공유 확장 (F1 텍스트 · F2 스크린샷) — expo-targets (SDK 58에서 검증된 커스텀 뷰 확장, CLAUDE.md 스택)
// App Group은 app.config.ts의 extra.appGroup (APP_VARIANT별 group.com.pqrst.app.<이름>)과 같게.
/** @param {import('expo/config').ExpoConfig} config */
module.exports = (config) => ({
  type: 'share',
  name: 'Share',
  displayName: '표현 저장',
  platforms: ['ios'],
  appGroup: config.extra?.appGroup,
  entry: './targets/share/index.tsx',
  ios: {
    deploymentTarget: '16.0',
    activationRules: [{ type: 'text' }, { type: 'url' }, { type: 'image', maxCount: 1 }],
  },
});
