// 저장하는 법 (Figma 0-5) — 온보딩 0-5와 홈 '저장하는 법 보기' 시트가 같이 씀
//   하나를 펼치면 나머지는 접힘. 공유: iOS 공유 확장 · Android 공유 받기·텍스트 선택 메뉴(12/17). 웹은 '앱에서 바로 저장하기'만
import { Image } from 'expo-image';
import { type ReactNode, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { AccordionHeader, Card, T, useColors } from '@/components/ui';

export const HAS_SHARE_SHEET = Platform.OS === 'ios' || Platform.OS === 'android';
const ANDROID = Platform.OS === 'android';

export function SaveGuide() {
  const [open, setOpen] = useState(0);
  return (
    <>
      {HAS_SHARE_SHEET && (
      <>
      <Guide n={1} title="텍스트: 선택 → 공유 → 앱 선택" open={open === 1} onToggle={() => setOpen(open === 1 ? 0 : 1)}>
        <T v="caption">1~2문장, 300자까지</T>
        <Steps
          items={
            ANDROID
              ? [
                  '다른 앱에서 궁금한 문장을 길게 눌러 선택해요',
                  "뜨는 메뉴에서 'PQRST에 저장'을 눌러요 (안 보이면 ⋮ 더보기)",
                  "또는 '공유'를 누르고 앱 목록에서 PQRST를 골라요",
                ]
              : [
                  '다른 앱에서 궁금한 문장을 길게 눌러 선택해요',
                  "'공유…'를 누르고 앱 목록에서 PQRST를 골라요",
                  "처음엔 목록 끝 '더보기'에서 PQRST를 켜 주세요",
                ]
          }
        />
        <GuideVideo kind="text" />
      </Guide>
      <Guide n={2} title="스크린샷: 찍고 → 공유" open={open === 2} onToggle={() => setOpen(open === 2 ? 0 : 2)}>
        <Steps
          items={[
            '자막이나 글이 보이는 화면을 캡처해요',
            ANDROID ? "캡처 미리보기에서 '공유' → PQRST를 골라요" : '썸네일을 눌러 공유 → PQRST를 골라요',
            '궁금한 부분만 보내면 더 정확해요',
          ]}
        />
        <GuideVideo kind="screenshot" />
      </Guide>
      </>
      )}
      <Guide
        n={HAS_SHARE_SHEET ? 3 : 1}
        title="앱에서 바로 저장하기"
        open={open === 3 || !HAS_SHARE_SHEET}
        onToggle={() => setOpen(open === 3 ? 0 : 3)}
      >
        <Steps items={['홈 입력창에 문장을 붙여넣거나', '사진 버튼으로 스크린샷을 골라 보내요']} />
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
            <T v="label" style={{ color: c.inverseText }}>
              {n}
            </T>
          </View>
        }
      />
      {open && <View style={{ gap: 12, paddingBottom: 16 }}>{children}</View>}
    </Card>
  );
}

// 0-5 사용법 영상 — 시뮬레이터 화면 녹화 → 애니메이션 WebP(가로 480, 12fps, 1MB 이하)
//   파일이 생기면 assets/onboarding/{text,screenshot,in-app}.webp에 넣고 아래 null을 require(...)로 바꾼다
//   예: text: require('@/assets/onboarding/text.webp'). 블록은 하나만 펼쳐서 영상도 한 번에 하나만 재생
const GUIDE_VIDEOS: Record<'text' | 'screenshot' | 'in_app', number | null> = {
  text: null,
  screenshot: null,
  in_app: null,
};

function GuideVideo({ kind }: { kind: keyof typeof GUIDE_VIDEOS }) {
  const c = useColors();
  const source = GUIDE_VIDEOS[kind];
  if (source)
    return <Image source={source} style={styles.video} contentFit="contain" autoplay accessibilityLabel="사용법 영상" />;
  return (
    <View style={[styles.video, styles.videoEmpty, { backgroundColor: c.fill }]}>
      <T v="caption">사용법 영상 준비 중</T>
    </View>
  );
}

function Steps({ items }: { items: string[] }) {
  return (
    <View style={{ gap: 8 }}>
      {items.map((s, i) => (
        <T key={s} v="text">
          {i + 1}. {s}
        </T>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  video: { height: 280, borderRadius: 12, overflow: 'hidden' },
  videoEmpty: { alignItems: 'center', justifyContent: 'center' },
  badge: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
