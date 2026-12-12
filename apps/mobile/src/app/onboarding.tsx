// F0 온보딩 — 0-1 학습 언어 · 0-2 레벨 · 0-3 알림 허용 · 0-4 알림 시간 · 0-5 공유 방법
//   이전은 좌상단 뒤로가기, 선택 전 '다음' 비활성 (plan.md §2 F0)
//   0-4 미선택 시 회색 '건너뛰기' → 기본값(최근 학습 시간 + 21시 재촉) 자동. 시간 추가 팝업·'받지 않을 시간' 없음
import { SymbolView } from 'expo-symbols';
import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Body, Button, Check, Row, Small, Sub, Title, useColors } from '@/components/ui';
import { logEvent } from '@/lib/events';
import { requestPermission } from '@/lib/notifications';
import { LANGUAGES, LEVELS, type NotificationSettings, useProfile } from '@/lib/profile';

const TIMES = [
  { value: '08:00', label: '아침', sub: '오전 8시' },
  { value: '12:30', label: '점심', sub: '낮 12시 30분' },
  { value: '19:00', label: '저녁', sub: '오후 7시' },
  { value: '21:30', label: '밤', sub: '밤 9시 30분' },
];

export default function Onboarding() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const { profile, update } = useProfile();
  const [step, setStep] = useState(0);
  const [lang, setLang] = useState<string | null>(profile.target_lang);
  const [level, setLevel] = useState<string | null>(null);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = async (skippedTime: boolean) => {
    setSaving(true);
    const settings: NotificationSettings = {
      ...profile.notification_settings,
      enabled: allowed !== false,
      skipped: skippedTime,
      study_time: skippedTime ? null : time,
    };
    const err = await update({
      target_lang: lang,
      level: !level || level === 'unknown' ? 'A1' : level, // '모르겠어요' → A1 (schema.md profiles)
      notification_settings: settings,
      onboarded_at: new Date().toISOString(),
    });
    setSaving(false);
    if (err) return setError(err);
    logEvent('onboarding_completed', { lang, level, notifications: allowed, time: skippedTime ? null : time });
    // onboarded_at이 생기면 루트 Stack.Protected가 탭으로 바꾼다
  };

  const back =
    step > 0 ? (
      <Pressable onPress={() => setStep(step - 1)} hitSlop={12} accessibilityLabel="뒤로">
        <Text style={[styles.back, { color: c.accent }]}>‹</Text>
      </Pressable>
    ) : (
      <View style={{ height: 34 }} />
    );

  const steps = [
    // 0-1
    <Step key="lang" title="어떤 언어를 배우고 있나요?" sub="공유한 문장 중 이 언어만 골라서 저장해요.">
      {LANGUAGES.map((l) => (
        <Row key={l.code} onPress={() => setLang(l.code)} right={<Check checked={lang === l.code} />}>
          <Body>
            {l.flag} {l.label}
          </Body>
        </Row>
      ))}
    </Step>,
    // 0-2
    <Step key="level" title="지금 실력은 어느 정도예요?" sub="앞으로의 학습에 적용돼요. 설정에서 바꿀 수 있어요.">
      {LEVELS.map((l) => (
        <Row key={l.code} onPress={() => setLevel(l.code)} right={<Check checked={level === l.code} />}>
          <Body>
            {l.label} <Small>{l.code}</Small>
          </Body>
          {l.sub ? <Sub>{l.sub}</Sub> : null}
        </Row>
      ))}
      <Row onPress={() => setLevel('unknown')} right={<Check checked={level === 'unknown'} />}>
        <Body>모르겠어요</Body>
        <Sub>처음 단계(A1)부터 시작해요</Sub>
      </Row>
    </Step>,
    // 0-3
    <Step key="notify" title="복습 알림을 받을까요?" sub="잊어버릴 때쯤 저장한 표현을 다시 보여드려요.">
      <View style={styles.bigIcon}>
        <SymbolView name="bell.badge" size={88} tintColor={c.accent} />
      </View>
    </Step>,
    // 0-4
    <Step key="time" title="언제 복습할까요?" sub="정하지 않으면 최근 학습 시간에 맞춰 알려드려요.">
      {TIMES.map((t) => (
        <Row key={t.value} onPress={() => setTime(t.value)} right={<Check checked={time === t.value} />}>
          <Body>{t.label}</Body>
          <Sub>{t.sub}</Sub>
        </Row>
      ))}
    </Step>,
    // 0-5
    <Step key="share" title="다른 앱에서 바로 저장해요" sub="문장을 고르고 공유 → ‘표현 저장’을 누르면 끝이에요.">
      <View style={styles.bigIcon}>
        <SymbolView name="square.and.arrow.up" size={96} tintColor={c.accent} />
      </View>
      <Sub style={{ textAlign: 'center' }}>처음엔 공유 시트 맨 끝 ‘더 보기’에서 ‘표현 저장’을 켜 주세요.</Sub>
    </Step>,
  ];

  const footer = [
    <Button key="0" title="다음" disabled={!lang} onPress={() => setStep(1)} />,
    <Button key="1" title="다음" disabled={!level} onPress={() => setStep(2)} />,
    <View key="2" style={styles.twoButtons}>
      <Button
        title="나중에"
        kind="secondary"
        style={{ flex: 1 }}
        onPress={() => {
          setAllowed(false);
          setStep(4);
        }}
      />
      <Button
        title="알림 받기"
        style={{ flex: 1 }}
        onPress={async () => {
          setAllowed(await requestPermission());
          setStep(3);
        }}
      />
    </View>,
    time ? (
      <Button key="3" title="다음" onPress={() => setStep(4)} />
    ) : (
      // 미선택 시 회색 '건너뛰기' → 기본값 (2차 피드백 0-4)
      <Button key="3" title="건너뛰기" kind="secondary" onPress={() => setStep(4)} />
    ),
    <Button key="4" title="시작하기" loading={saving} onPress={() => finish(!time)} />,
  ];

  return (
    <View
      style={[styles.root, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12, backgroundColor: c.bg }]}
    >
      {back}
      <ScrollView contentContainerStyle={{ gap: 10, paddingVertical: 8 }}>{steps[step]}</ScrollView>
      {error && <Small style={{ color: c.danger }}>{error}</Small>}
      {footer[step]}
    </View>
  );
}

function Step({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      {/* 안내 문구는 위로 (2차 피드백 0-3·0-5), 제목 한 줄 + 회색 서브텍스트 */}
      <Title>{title}</Title>
      <Sub>{sub}</Sub>
      <View style={{ gap: 8, marginTop: 8 }}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 20, gap: 8 },
  back: { fontSize: 34, fontWeight: '600', height: 34, lineHeight: 36 },
  twoButtons: { flexDirection: 'row', gap: 10 },
  bigIcon: { alignItems: 'center', paddingVertical: 32 },
});
