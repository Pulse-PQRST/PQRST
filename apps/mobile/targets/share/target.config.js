// iOS 공유 확장 (F1 텍스트 · F2 스크린샷) — expo-targets 커스텀 뷰 확장
// App Group은 app.config.ts의 extra.appGroup (APP_VARIANT별 group.com.pullin.app.<이름>)과 같게.
/** @param {import('expo/config').ExpoConfig} config */
module.exports = (config) => ({
  type: 'share',
  name: 'Share',
  // 공유 목록에 보이는 이름. 홈 화면 이름, 안내 문구('Pullin 선택')와 같게 둔다. 바꾸면 expo prebuild를 다시 해야 한다
  displayName: 'Pullin',
  platforms: ['ios'],
  appGroup: config.extra?.appGroup,
  entry: './targets/share/index.tsx',
  ios: {
    deploymentTarget: '16.0',
    activationRules: [{ type: 'text' }, { type: 'url' }, { type: 'image', maxCount: 1 }],
    // iOS가 넣는 문구(복사·붙여넣기 메뉴)를 한국어로 — app.config.ts와 같게
    infoPlist: { CFBundleDevelopmentRegion: 'ko', CFBundleLocalizations: ['ko'] },
  },
});
