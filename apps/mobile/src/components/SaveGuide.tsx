// 저장하는 법 (Figma 0-5) — 온보딩 0-5와 홈 '저장하는 법 보기' 시트가 같이 씀
//   하나를 펼치면 나머지는 접힌다. 공유 안내는 iOS 공유 확장, Android 공유·텍스트 선택 메뉴. 웹은 '앱에서 바로 저장하기'만
import { Image } from 'expo-image';
import { type ReactNode, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { AccordionHeader, Card, T, useColors } from '@/components/ui';
import { t } from '@/i18n';

const HAS_SHARE_SHEET = Platform.OS === 'ios' || Platform.OS === 'android';
const ANDROID = Platform.OS === 'android';

/** inOrder(온보딩): 1을 펼친 채 시작하고, 접으면 다음 것이 펼쳐진다. 마지막을 접으면 모두 접힌다 */
export function SaveGuide({ inOrder = false }: { inOrder?: boolean }) {
  const [open, setOpen] = useState(inOrder ? 1 : 0);
  const toggle = (n: number) => setOpen(open !== n ? n : inOrder && n < 3 ? n + 1 : 0);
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
      <Guide
        n={HAS_SHARE_SHEET ? 3 : 1}
        title={t.guide.inApp.title}
        open={open === 3 || !HAS_SHARE_SHEET}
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

// 0-5 사용법 영상 — 화면 녹화 → GIF(가로 480, 12fps). 앱에 같이 들어가므로 되도록 1MB 이하
//   파일이 생기면 assets/onboarding/{text,screenshot,in-app}.gif에 넣고 아래 null을 require(...)로 바꾼다
//   예: text: require('@/assets/onboarding/text.gif'). 블록은 하나만 펼쳐서 영상도 한 번에 하나만 재생
const GUIDE_VIDEOS: Record<'text' | 'screenshot' | 'in_app', number | null> = {
  text: null,
  screenshot: null,
  in_app: null,
};

/** GIF를 넣기 전까지는 자리만 보인다 */
function GuideVideo({ kind }: { kind: keyof typeof GUIDE_VIDEOS }) {
  const c = useColors();
  const source = GUIDE_VIDEOS[kind];
  if (source)
    return <Image source={source} style={styles.video} contentFit="contain" autoplay accessibilityLabel={t.guide.video} />;
  return (
    <View style={[styles.video, styles.videoEmpty, { backgroundColor: c.fill }]}>
      <T v="caption">{t.guide.videoPending}</T>
    </View>
  );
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
  video: { height: 280, borderRadius: 12, overflow: 'hidden' },
  videoEmpty: { alignItems: 'center', justifyContent: 'center' },
  badge: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
