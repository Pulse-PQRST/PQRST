import type { ConfigContext, ExpoConfig } from 'expo/config';

// 무료 Apple Personal Team은 사람마다 분리돼 있어서 번들 ID·App Group을 같이 쓸 수 없다 (plan.md §7).
//   APP_VARIANT=hyeonu npx expo run:ios  →  com.pqrst.app.hyeonu / group.com.pqrst.app.hyeonu
// 유료 계정이 생기면 APP_VARIANT=production → 접미사 없이 com.pqrst.app
const variant = process.env.APP_VARIANT?.trim() || 'dev';
const isProd = variant === 'production';
const bundleId = isProd ? 'com.pqrst.app' : `com.pqrst.app.${variant}`;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: isProd ? 'PQRST' : `PQRST (${variant})`,
  slug: 'pqrst',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'pqrst',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: bundleId,
    icon: './assets/expo.icon',
    supportsTablet: false,
    // 공유 확장(F1)과 capture token을 나눠 쓰는 곳
    entitlements: { 'com.apple.security.application-groups': [`group.${bundleId}`] },
  },
  android: {
    package: bundleId,
    adaptiveIcon: {
      backgroundColor: '#E6F4FE',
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
      { backgroundColor: '#208AEF', image: './assets/images/splash-icon.png', imageWidth: 76 },
    ],
  ],
  // 웹 (plan.md §11.1): 한 페이지 앱(SPA)으로 내보내 Vercel에. 템플릿은 public/index.html(PWA manifest·아이콘)
  web: {
    output: 'single',
    bundler: 'metro',
    name: 'jupjup',
    shortName: 'jupjup',
    lang: 'ko',
    description: '다른 앱에서 본 외국어 표현을 저장하고 복습해요',
    themeColor: '#ffffff',
    backgroundColor: '#ffffff',
    favicon: './public/favicon.png',
  },
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: { appVariant: variant, appGroup: `group.${bundleId}` },
});
