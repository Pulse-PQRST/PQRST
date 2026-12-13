// F0 온보딩 (Figma 0-1 ~ 0-5) — 학습 언어(여러 개) · 언어별 레벨 · 자동 저장 · 알림 · 공유 방법
//   0-1은 로고만, 0-2부터 TopBar(뒤로 + "n/5"). 각 단계 '다음'은 아래 고정 버튼
//   0-2는 0-1에서 고른 언어마다 한 화면 (plan.md §12-C #1). 상단 "2/5"는 그대로, 뒤로는 앞 언어로
//   '잘 모르겠어요' → A1에서 시작 + 그 언어 자동으로 맞추기(적응형, §12-I ②)
//   0-4 '건너뛰기' / 0-5 '시작하기'로 건너뛰면 기본값(최근 공부한 시간대 + 21시 재촉). 단계마다 onboarding_step 이벤트(§13.3)
//   웹(§11.1): 0-1에 브라우저 데이터 안내, 0-4는 알림 없음 안내 + '다음'(건너뛰기와 같음). 웹·Android: 0-5는 '앱에서 바로 저장하기'만
import { Image } from 'expo-image';
import { type ReactNode, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AccordionHeader,
  Button,
  Card,
  Checkbox,
  ErrorText,
  ListItem,
  Logo,
  Page,
  Radio,
  T,
  TopBar,
  useColors,
} from '@/components/ui';
import { TimesSheet } from '@/components/NotificationSheets';
import { logEvent } from '@/lib/events';
import { requestPermission } from '@/lib/notifications';
import { LANGUAGES, LEVEL_UNKNOWN, LEVELS, languageOf, type NotificationSettings, useProfile } from '@/lib/profile';

/** 화면 이름 (이벤트 step) — 레벨은 언어마다 '0-2' */
const STEP_NAME = ['0-1', '0-2', '0-3', '0-4', '0-5'] as const;

/** 웹은 로컬 알림 없음, 공유 시트는 iOS만 (plan.md §11.1·§11.2) */
const IS_WEB = Platform.OS === 'web';
const HAS_SHARE_SHEET = Platform.OS === 'ios';

export default function Onboarding() {
  const { profile, update, saveLanguages } = useProfile();
  const [step, setStep] = useState(0);
  const [langs, setLangs] = useState<string[]>(profile.target_lang ? [profile.target_lang] : []);
  const [levels, setLevels] = useState<Record<string, string>>({});
  const [autoSave, setAutoSave] = useState(true);
  const [notify, setNotify] = useState<boolean | null>(null);
  const [times, setTimes] = useState<string[]>([]);
  const [timeSheet, setTimeSheet] = useState(false);
  const [open, setOpen] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 고른 순서가 아니라 목록 순서 — 첫 언어가 지금 언어 (홈 우상단에서 바꿀 수 있음, 설정에서 순서 바꿈)
  const ordered = LANGUAGES.map((l) => l.code).filter((c) => langs.includes(c));
  // 단계: 0-1 · (언어마다 0-2) · 0-3 · 0-4 · 0-5
  const flow: { name: (typeof STEP_NAME)[number]; lang?: string }[] = [
    { name: '0-1' },
    ...ordered.map((lang) => ({ name: '0-2' as const, lang })),
    { name: '0-3' },
    { name: '0-4' },
    { name: '0-5' },
  ];
  const cur = flow[Math.min(step, flow.length - 1)];

  const toggleLang = (code: string) =>
    setLangs((ls) => (ls.includes(code) ? ls.filter((x) => x !== code) : [...ls, code]));

  const go = (action: 'next' | 'back' | 'skip') => {
    logEvent('onboarding_step', { step: cur.name, action, ...(cur.lang ? { lang: cur.lang } : {}) });
    setStep((s) => (action === 'back' ? Math.max(0, s - 1) : Math.min(flow.length - 1, s + 1)));
  };

  const finish = async () => {
    setSaving(true);
    logEvent('onboarding_step', { step: '0-5', action: 'next' });
    // 언어별 레벨 → user_languages (먼저 — profiles.target_lang 트리거가 기본 행을 만들기 전에)
    const langErr = await saveLanguages(
      ordered.map((lang) => {
        const lv = levels[lang] ?? LEVEL_UNKNOWN.code;
        return { lang, level: lv === LEVEL_UNKNOWN.code ? 'A1' : lv, level_auto: lv === LEVEL_UNKNOWN.code };
      }),
    );
    if (langErr) {
      setSaving(false);
      return setError(langErr);
    }
    const settings: NotificationSettings = {
      ...profile.notification_settings,
      enabled: notify === true,
      skipped: !times.length,
      auto_time: true,
      times,
      quiet: null,
      study_time: null,
    };
    const err = await update({
      target_lang: ordered[0],
      auto_save: autoSave,
      notification_settings: settings,
      onboarded_at: new Date().toISOString(),
    });
    setSaving(false);
    if (err) return setError(err);
    logEvent('onboarding_completed', { langs: ordered, levels, auto_save: autoSave, notifications: notify, times });
    // onboarded_at이 생기면 루트 Stack.Protected가 탭으로 바꾼다
  };

  const shown = STEP_NAME.indexOf(cur.name) + 1;
  const top = step === 0 ? <FirstTop /> : <TopBar title={`${shown}/5`} onBack={() => go('back')} />;
  const curLang = cur.lang ? languageOf(cur.lang) : null;
  const curLevel = cur.lang ? (levels[cur.lang] ?? null) : null;

  const pageFor: Record<(typeof STEP_NAME)[number], { body: ReactNode; footer: ReactNode }> = {
    // 0-1 학습 언어 선택
    '0-1': {
      body: (
        <>
          <Heading title="어떤 언어를 공부하나요?" sub="1개 이상 골라주세요" />
          <View>
            {LANGUAGES.map((l) => (
              <ListItem
                key={l.code}
                title={`${l.flag}  ${l.label}`}
                sub={l.native}
                selected={langs.includes(l.code)}
                onPress={() => toggleLang(l.code)}
                right={<Checkbox checked={langs.includes(l.code)} />}
              />
            ))}
          </View>
          {IS_WEB && (
            <T v="caption">로그인 없이 쓰는 계정이라, 브라우저 데이터(쿠키·사이트 데이터)를 지우면 저장한 표현도 사라져요.</T>
          )}
        </>
      ),
      footer: <Button title="다음" disabled={!langs.length} onPress={() => go('next')} />,
    },
    // 0-2 레벨 선택 — 언어마다 한 화면
    '0-2': {
      body: (
        <>
          <Heading
            title={`${curLang?.label ?? ''} 수준은 어느 정도인가요?`}
            sub="앞으로의 학습에 적용돼요. 설정에서 바꿀 수 있어요."
          />
          <View>
            {[...LEVELS, LEVEL_UNKNOWN].map((l) => (
              <ListItem
                key={l.code}
                title={l.label}
                sub={l.sub}
                selected={curLevel === l.code}
                onPress={() => cur.lang && setLevels((m) => ({ ...m, [cur.lang!]: l.code }))}
                right={<Radio selected={curLevel === l.code} />}
              />
            ))}
          </View>
        </>
      ),
      footer: <Button title="다음" disabled={!curLevel} onPress={() => go('next')} />,
    },
    // 0-3 자동 저장 설정
    '0-3': {
      body: (
        <>
          <Heading title={'공유한 표현,\n어떻게 저장할까요?'} />
          <Choice
            selected={autoSave}
            title="자동 저장"
            sub="추천 표현·뜻으로 바로 저장. 공유만 하면 끝"
            onPress={() => setAutoSave(true)}
          />
          <Choice
            selected={!autoSave}
            title="직접 고르기"
            sub="검토 탭에 모아두고, 분석이 끝나면 알림으로 골라요"
            onPress={() => setAutoSave(false)}
          />
          <T v="sub">설정에서 언제든 바꿀 수 있어요</T>
        </>
      ),
      footer: <Button title="다음" onPress={() => go('next')} />,
    },
    // 0-4 알림 권한 — 밤 무음 기본 없음(§12-D), 시간은 여러 개
    '0-4': IS_WEB
      ? {
          body: (
            <>
              <Heading title={'복습 알림은\n앱에서만 돼요'} />
              <T v="sub">웹에서는 홈의 오늘의 퀴즈로 복습해요</T>
            </>
          ),
          footer: (
            <Button
              title="다음"
              onPress={() => {
                setNotify(false);
                setTimes([]);
                go('skip');
              }}
            />
          ),
        }
      : {
      body: (
        <>
          <Heading title={'복습할 때가 되면\n알려드려요'} />
          <T v="sub">기본: 최근 공부한 시간대에 1번 + 안 했으면 21시에 한 번 더</T>
          <ListItem
            title="알림 시간 추가"
            sub={times.length ? `매일 ${times.join(' · ')}` : '정해둔 시간에 루틴처럼'}
            onPress={() => setTimeSheet(true)}
            right={<T v="meta">{times.length ? '변경' : '+ 추가'}</T>}
          />
          <NotificationPreview />
        </>
      ),
      footer: (
        <>
          <Button
            title="다음"
            onPress={async () => {
              setNotify(await requestPermission());
              go('next');
            }}
          />
          <Button
            title="건너뛰기"
            kind="ghost"
            onPress={() => {
              setNotify(false);
              setTimes([]);
              go('skip');
            }}
          />
        </>
      ),
    },
    // 0-5 공유 방법 안내 — 하나를 펼치면 나머지는 접힘
    '0-5': {
      body: (
        <>
          <Heading title="이렇게 저장해요" />
          {HAS_SHARE_SHEET && (
          <>
          <Guide n={1} title="텍스트: 선택 → 공유 → 앱 선택" open={open === 1} onToggle={() => setOpen(open === 1 ? 0 : 1)}>
            <T v="caption">1~2문장, 300자까지</T>
            <Steps
              items={[
                '다른 앱에서 궁금한 문장을 길게 눌러 선택해요',
                "'공유…'를 누르고 앱 목록에서 jupjup을 골라요",
                "처음엔 목록 끝 '더보기'에서 jupjup을 켜 주세요",
              ]}
            />
            <GuideVideo kind="text" />
          </Guide>
          <Guide n={2} title="스크린샷: 찍고 → 공유" open={open === 2} onToggle={() => setOpen(open === 2 ? 0 : 2)}>
            <Steps
              items={[
                '자막이나 글이 보이는 화면을 캡처해요',
                '썸네일을 눌러 공유 → jupjup을 골라요',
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
          {error && <ErrorText>{error}</ErrorText>}
        </>
      ),
      footer: <Button title="시작하기" loading={saving} onPress={finish} />,
    },
  };
  const page = pageFor[cur.name];

  return (
    <>
      <Page top={top} footer={page.footer} contentStyle={{ gap: 24 }}>
        {page.body}
      </Page>
      <TimesSheet
        visible={timeSheet}
        onClose={() => setTimeSheet(false)}
        showAuto={false}
        autoTime
        autoLabel=""
        times={times}
        onChange={(v) => setTimes(v.times)}
      />
    </>
  );
}

function FirstTop() {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 16, paddingHorizontal: 20 }}>
      <Logo />
    </View>
  );
}

function Heading({ title, sub }: { title: string; sub?: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 8 }}>
      <T v="display">{title}</T>
      {sub ? <T v="text" style={{ color: c.sub }}>{sub}</T> : null}
    </View>
  );
}

function Choice({ selected, title, sub, onPress }: { selected: boolean; title: string; sub: string; onPress: () => void }) {
  return (
    <Card tone={selected ? 'strong' : 'outline'} onPress={onPress} style={{ flexDirection: 'row', gap: 12, padding: 20 }}>
      <Radio selected={selected} />
      <View style={{ flex: 1, gap: 4 }}>
        <T v="heading" style={{ fontSize: 16 }}>
          {title}
        </T>
        <T v="sub">{sub}</T>
      </View>
    </Card>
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

// 0-5 사용법 영상 (plan.md §12-B #3) — 시뮬레이터 화면 녹화 → 애니메이션 WebP(가로 480, 12fps, 1MB 이하)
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

/** 알림 예시 (F8 8-1 모양 그대로) */
function NotificationPreview() {
  const c = useColors();
  return (
    <Pressable disabled style={[styles.preview, { backgroundColor: c.fill }]}>
      <View style={[styles.previewCard, { backgroundColor: c.bg, borderColor: c.line }]}>
        <View style={[styles.appIcon, { backgroundColor: c.inverse }]} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="text" style={{ fontWeight: '700' }}>
            오늘의 표현
          </T>
          <T v="sub">papel — 1. 역할 · 2. 종이</T>
          <T v="sub">예) jugar un papel importante</T>
        </View>
        <T v="tiny">지금</T>
      </View>
      <T v="tiny" style={{ textAlign: 'center' }}>
        알림 예시
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  video: { height: 280, borderRadius: 12, overflow: 'hidden' },
  videoEmpty: { alignItems: 'center', justifyContent: 'center' },
  badge: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  preview: { borderRadius: 12, padding: 16, gap: 8 },
  previewCard: { borderWidth: 1, borderRadius: 18, padding: 15, flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  appIcon: { width: 32, height: 32, borderRadius: 8 },
});
