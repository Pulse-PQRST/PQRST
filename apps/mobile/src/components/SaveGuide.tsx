// 저장하는 법 (Figma 0-5) — 온보딩 0-5와 홈 '저장하는 법 보기' 시트가 같이 씀
//   하나를 펼치면 나머지는 접힌다. 공유 안내는 iOS 공유 확장, Android 공유·텍스트 선택 메뉴, 임시 웹앱은 단축어
import { Image } from 'expo-image';
import { type ReactNode, useState } from 'react';
import { Platform, StyleSheet, useColorScheme, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { AccordionHeader, Card, T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { SHORTCUT_ON } from '@/lib/shortcut';

const HAS_SHARE_SHEET = Platform.OS === 'ios' || Platform.OS === 'android';
const ANDROID = Platform.OS === 'android';

/** inOrder(온보딩): 1을 펼친 채 시작하고, 접으면 다음 것이 펼쳐진다. 마지막을 접으면 모두 접힌다 */
export function SaveGuide({ inOrder = false }: { inOrder?: boolean }) {
  const [open, setOpen] = useState(inOrder ? 1 : 0);
  const toggle = (n: number) => setOpen(open !== n ? n : inOrder && n < 3 ? (HAS_SHARE_SHEET ? n + 1 : 3) : 0);
  return (
    <>
      {HAS_SHARE_SHEET && (
      <>
      <Guide n={1} title={t.guide.text.title} open={open === 1} onToggle={() => toggle(1)}>
        <T v="caption">{t.guide.text.limit}</T>
        <Steps
          items={[t.guide.text.select, ANDROID ? t.guide.text.androidMenu : t.guide.text.iosShare]}
          note={ANDROID ? t.guide.text.androidShare : t.guide.text.iosEnable}
        />
        <GuideVideo kind="text" />
      </Guide>
      <Guide n={2} title={t.guide.screenshot.title} open={open === 2} onToggle={() => toggle(2)}>
        <Steps
          items={[t.guide.screenshot.capture, ANDROID ? t.guide.screenshot.androidShare : t.guide.screenshot.iosShare]}
          note={t.guide.screenshot.cropTip}
        />
        <GuideVideo kind="screenshot" />
      </Guide>
      </>
      )}
      {!HAS_SHARE_SHEET && (
        <Guide n={1} title={t.guide.shortcut.title} open={open === 1} onToggle={() => toggle(1)}>
          <Steps items={[inOrder && SHORTCUT_ON ? t.guide.shortcut.connectSoon : t.guide.shortcut.connect, ...t.guide.shortcut.steps]} note={t.guide.shortcut.note} />
        </Guide>
      )}
      <Guide
        n={HAS_SHARE_SHEET ? 3 : 2}
        title={t.guide.inApp.title}
        open={open === 3}
        onToggle={() => toggle(3)}
      >
        <T v="text">{t.guide.inApp.how}</T>
        <GuideVideo kind="in_app" />
      </Guide>
    </>
  );
}

function Guide({
  n,
  title,
  open,
  onToggle,
  children,
}: {
  n: number;
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const c = useColors();
  return (
    <Card style={{ paddingVertical: 4, gap: 0 }} tone={open ? 'strong' : 'outline'}>
      <AccordionHeader
        title={title}
        open={open}
        onToggle={onToggle}
        leading={
          <View style={[styles.badge, { backgroundColor: c.inverse }]}>
            {/* 동그라미 크기가 고정이라 글자도 키우지 않는다 */}
            <T v="label" allowFontScaling={false} style={{ color: c.inverseText }}>
              {n}
            </T>
          </View>
        }
      />
      {open && <View style={{ gap: 12, paddingBottom: 16 }}>{children}</View>}
    </Card>
  );
}

// 0-5 사용법 영상 — 반복 재생되는 WebP(960×840, 25fps, 하나에 1MB 이하). 블록은 하나만 펼쳐서 영상도 한 번에 하나만 재생
//   still은 '동작 줄이기'를 켰을 때 대신 보이는 한 장면(누르는 순간)
//   Platform.OS를 그 자리에 바로 써야 빌드에 그 기기용 파일만 들어간다
const VIDEOS =
  Platform.OS === 'android'
    ? {
        text: {
          light: { video: require('@/assets/onboarding/text_android_light.webp'), still: require('@/assets/onboarding/text_android_light_still.webp') },
          dark: { video: require('@/assets/onboarding/text_android_dark.webp'), still: require('@/assets/onboarding/text_android_dark_still.webp') },
        },
        screenshot: {
          light: { video: require('@/assets/onboarding/screenshot_android_light.webp'), still: require('@/assets/onboarding/screenshot_android_light_still.webp') },
          dark: { video: require('@/assets/onboarding/screenshot_android_dark.webp'), still: require('@/assets/onboarding/screenshot_android_dark_still.webp') },
        },
      }
    : {
        text: {
          light: { video: require('@/assets/onboarding/text_ios_light.webp'), still: require('@/assets/onboarding/text_ios_light_still.webp') },
          dark: { video: require('@/assets/onboarding/text_ios_dark.webp'), still: require('@/assets/onboarding/text_ios_dark_still.webp') },
        },
        screenshot: {
          light: { video: require('@/assets/onboarding/screenshot_ios_light.webp'), still: require('@/assets/onboarding/screenshot_ios_light_still.webp') },
          dark: { video: require('@/assets/onboarding/screenshot_ios_dark.webp'), still: require('@/assets/onboarding/screenshot_ios_dark_still.webp') },
        },
      };
const IN_APP = {
  light: { video: require('@/assets/onboarding/in_app_light.webp'), still: require('@/assets/onboarding/in_app_light_still.webp') },
  dark: { video: require('@/assets/onboarding/in_app_dark.webp'), still: require('@/assets/onboarding/in_app_dark_still.webp') },
};

function GuideVideo({ kind }: { kind: 'text' | 'screenshot' | 'in_app' }) {
  const c = useColors();
  const theme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const reduceMotion = useReducedMotion();
  const { video, still } = (kind === 'in_app' ? IN_APP : VIDEOS[kind])[theme];
  return (
    <Image
      source={reduceMotion ? still : video}
      style={[styles.video, { backgroundColor: c.fill }]}
      contentFit="cover"
      autoplay={!reduceMotion}
      pointerEvents="none"
      accessible
      accessibilityRole="image"
      accessibilityLabel={videoLabel(kind)}
    />
  );
}

/** 화면 읽기: 그림 대신 순서를 읽어 준다 */
function videoLabel(kind: 'text' | 'screenshot' | 'in_app') {
  if (kind === 'in_app') return t.guide.video.inApp;
  if (kind === 'text') return ANDROID ? t.guide.video.textAndroid : t.guide.video.textIos;
  return ANDROID ? t.guide.video.screenshotAndroid : t.guide.video.screenshotIos;
}

/** note: 순서가 아닌 도움말이라 번호를 붙이지 않는다 */
function Steps({ items, note }: { items: string[]; note: string }) {
  return (
    <View style={{ gap: 8 }}>
      {items.map((s, i) => (
        <T key={s} v="text">
          {i + 1}. {s}
        </T>
      ))}
      <T v="sub">{note}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  // 영상과 같은 비율. 390 폭 iPhone에서 높이가 280쯤 된다
  video: { width: '100%', aspectRatio: 960 / 840, borderRadius: 12, overflow: 'hidden' },
  badge: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
