import type { ConfigContext, ExpoConfig } from 'expo/config';

// 무료 Apple Personal Team은 사람마다 분리돼 있어서 번들 ID·App Group을 같이 쓸 수 없다 (plan.md §7).
//   APP_VARIANT=hyeonu npx expo run:ios  →  com.pqrst.app.hyeonu / group.com.pqrst.app.hyeonu
// 유료 계정이 생기면 APP_VARIANT=production → 접미사 없이 com.pqrst.app
const variant = process.env.APP_VARIANT?.trim() || 'dev';
const isProd = variant === 'production';
const bundleId = isProd ? 'com.pqrst.app' : `com.pqrst.app.${variant}`;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  // 홈 화면 이름은 모두 PQRST (12/15) — 사람마다 달라야 하는 건 번들 ID·App Group뿐. 버전 줄(설정 맨 아래)에 variant가 보임
  name: 'PQRST',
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
    // 흰 바탕에 검은 따옴표 (12/15) — scripts/render-icon.swift로 만듦, 바꾸면 Android·웹(public/)·시작 화면도 같이
    icon: './assets/images/icon.png',
    supportsTablet: false,
    // 공유 확장(F1)과 capture token을 나눠 쓰는 곳
    entitlements: { 'com.apple.security.application-groups': [`group.${bundleId}`] },
  },
  android: {
    package: bundleId,
    adaptiveIcon: {
      backgroundColor: '#FFFFFF',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    'expo-router',
    // 공유 확장 (targets/share) — App Group은 아래 entitlements와 같은 값
    'expo-targets',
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
        dark: { backgroundColor: '#000000', image: './assets/images/splash-icon-dark.png' },
      },
    ],
  ],
  // 웹 (plan.md §11.1): 한 페이지 앱(SPA)으로 내보내 Vercel에. 템플릿은 public/index.html(PWA manifest·아이콘)
  web: {
    output: 'single',
    bundler: 'metro',
    name: 'PQRST',
    shortName: 'PQRST',
    lang: 'ko',
    description: '다른 앱에서 본 외국어 표현을 저장하고 복습해요',
    themeColor: '#ffffff',
    backgroundColor: '#ffffff',
    favicon: './public/favicon.png',
  },
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: { appVariant: variant, appGroup: `group.${bundleId}` },
});
