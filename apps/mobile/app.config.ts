import type { ConfigContext, ExpoConfig } from 'expo/config';

// 무료 Apple Personal Team은 사람마다 분리돼 있어서 번들 ID·App Group을 같이 쓸 수 없다.
//   APP_VARIANT=hyeonu npx expo run:ios  →  com.pullin.app.hyeonu / group.com.pullin.app.hyeonu
// 유료 계정이 생기면 APP_VARIANT=production → 접미사 없이 com.pullin.app
const variant = process.env.APP_VARIANT?.trim() || 'dev';
const isProd = variant === 'production';
const bundleId = isProd ? 'com.pullin.app' : `com.pullin.app.${variant}`;

// 앱 문구는 한국어뿐이라 iOS가 넣는 문구(복사·붙여넣기 메뉴, 사진 선택창, 지우기 버튼)도 한국어로. 없으면 영어로 나온다
//   공유 확장도 같은 값 (targets/share/target.config.js). 다른 언어를 더하면 여기에도 더한다
const KOREAN = { CFBundleDevelopmentRegion: 'ko', CFBundleLocalizations: ['ko'] };

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  // 홈 화면 이름은 모두 Pullin(기호 없이) — 사람마다 달라야 하는 건 번들 ID·App Group뿐. 버전 줄(설정 맨 아래)에 variant가 보임
  name: 'Pullin',
  slug: 'pqrst',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'pqrst',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: bundleId,
    // Xcode 서명 팀 (사람마다 다름) — .env.local의 APPLE_TEAM_ID. prebuild가 ios/를 새로 만들어도 남게 (expo-targets 확장도 같은 값)
    appleTeamId: process.env.APPLE_TEAM_ID?.trim() || undefined,
    // 먹색 바탕에 흰색 따옴표 — scripts/render-icon.swift로 만듦, 바꾸면 Android·웹(public/)·시작 화면도 같이
    icon: './assets/images/icon.png',
    supportsTablet: false,
    // 신고가 필요한 암호화는 안 씀(HTTPS만) — TestFlight에 올릴 때마다 묻는 암호화 질문을 생략. 자체 암호화를 넣으면 다시 확인
    infoPlist: { ITSAppUsesNonExemptEncryption: false, ...KOREAN },
    // 공유 확장(F1)과 capture token을 나눠 쓰는 곳
    entitlements: { 'com.apple.security.application-groups': [`group.${bundleId}`] },
  },
  android: {
    package: bundleId,
    adaptiveIcon: {
      backgroundColor: '#1A1A1A',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // 구글 백업이 로그인 세션까지 되살리지 않게 — 새로 설치하면 로그인 안 한 상태로 시작
    allowBackup: false,
    // 라이브러리가 넣지만 안 쓰는 권한은 뺀다. 저장소: 사진은 시스템 선택창과 공유로만 받는다
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.POST_PROMOTED_NOTIFICATIONS',
      // 개발 앱에서만 쓴다. 팀원에게 나눠 주는 APK(preview)에도 넣지 않는다 (React Native 오류 창, 같은 와이파이의 Metro 연결)
      ...(isProd || variant === 'preview' ? ['android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.ACCESS_LOCAL_NETWORK'] : []),
    ],
  },
  plugins: [
    'expo-router',
    // 공유 확장 (targets/share) — App Group은 아래 entitlements와 같은 값
    'expo-targets',
    './plugins/withShareIntent', // Android 공유·텍스트 선택 메뉴 받기 (modules/share-intent)
    // 무료 Personal Team은 푸시(aps-environment) 권한이 없어서 끔 — 로컬 알림(F8)만
    ['expo-notifications', { enableRemoteNotifications: false }],
    [
      'expo-image-picker',
      { photosPermission: '사진에서 저장할 문장을 골라요.', cameraPermission: false, microphonePermission: false },
    ],
    [
      'expo-splash-screen',
      {
        backgroundColor: '#FFFFFF',
        image: './assets/images/splash-icon.png',
        imageWidth: 200,
        dark: { backgroundColor: '#121210', image: './assets/images/splash-icon-dark.png' },
      },
    ],
  ],
  // 임시 웹앱 (docs/web-temp-plan.md): 한 페이지 앱(SPA)으로 내보내 Vercel에. 틀은 public/index.html, 홈 화면 아이콘은 public/manifest.json
  web: { output: 'single', bundler: 'metro', name: 'Pullin', shortName: 'Pullin', lang: 'ko', favicon: './public/favicon.png' },
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: { appVariant: variant, appGroup: `group.${bundleId}` },
});
