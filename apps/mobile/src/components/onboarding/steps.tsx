// 온보딩 단계마다의 본문. 순서와 버튼은 OnboardingFlow
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { Heading } from '@/components/FirstScreen';
import { DailyCountSlider } from '@/components/NotificationSheets';
import { QuizSizeSlider } from '@/components/StepSlider';
import { Card, Checkbox, Chip, ListItem, Radio, T, Toggle, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { TOPICS, type Topic } from '@/lib/decks';
import { LANGUAGES, LEVEL_UNKNOWN, languageOf, levelLabel, LEVELS } from '@/lib/languages';

import type { Answers } from './answers';

const LEVEL_CHOICES = [...LEVELS, LEVEL_UNKNOWN];
const longest = (xs: string[]) => xs.reduce((a, b) => (b.length > a.length ? b : a));
const LONGEST_SUB = longest(LEVEL_CHOICES.map((l) => l.sub));
const LONGEST_TOPIC_SUB = longest([t.onboarding.topics.picked, t.onboarding.topics.none]);
const flagName = (lang: string) => `${languageOf(lang)?.flag ?? ''} ${languageOf(lang)?.label ?? lang}`;

export function LanguageStep({ langs, onChange }: { langs: string[]; onChange: (langs: string[]) => void }) {
  const toggle = (code: string) => onChange(langs.includes(code) ? langs.filter((x) => x !== code) : [...langs, code]);
  return (
    <>
      <Heading title={t.onboarding.lang.title} sub={t.onboarding.lang.sub} />
      <View>
        {LANGUAGES.map((l) => (
          <ListItem
            key={l.code}
            title={`${l.flag}  ${l.label}`}
            sub={l.native}
            selected={langs.includes(l.code)}
            onPress={() => toggle(l.code)}
            right={<Checkbox checked={langs.includes(l.code)} />}
          />
        ))}
      </View>
    </>
  );
}

/**
 * 고른 것에 따라 바뀌는 설명. 고르기 전에도 가장 긴 설명만큼 자리를 비워 둔다.
 *   설명이 끼어들거나 줄 수가 바뀌면 다음 언어의 칩이 움직여 잘못 누른다
 */
function SubSlot({ room, children }: { room: string; children?: string }) {
  return (
    <View>
      <T v="sub" style={{ opacity: 0 }} accessibilityElementsHidden importantForAccessibility="no">
        {room}
      </T>
      {children ? <T v="sub" style={StyleSheet.absoluteFill}>{children}</T> : null}
    </View>
  );
}

export function LevelStep({
  langs,
  levels,
  onPick,
}: {
  langs: string[];
  levels: Record<string, string>;
  onPick: (lang: string, level: string) => void;
}) {
  return (
    <>
      <Heading title={t.onboarding.level.title} sub={t.onboarding.level.sub} />
      {langs.map((lang) => {
        const picked = LEVEL_CHOICES.find((l) => l.code === levels[lang]);
        return (
          <View key={lang} style={{ gap: 12 }}>
            <T v="heading">{flagName(lang)}</T>
            <View style={styles.chips} accessibilityRole="radiogroup">
              {LEVEL_CHOICES.map((l) => (
                <Chip
                  key={l.code}
                  label={l.label}
                  selected={picked?.code === l.code}
                  onPress={() => onPick(lang, l.code)}
                />
              ))}
            </View>
            <SubSlot room={LONGEST_SUB}>{picked?.sub}</SubSlot>
          </View>
        );
      })}
    </>
  );
}

/** 언어마다 기본 덱을 받을지와 주제 */
export function TopicsStep({
  langs,
  answers,
  onChange,
}: {
  langs: string[];
  answers: Pick<Answers, 'levels' | 'noDeck' | 'topics'>;
  onChange: (f: (a: Answers) => Answers) => void;
}) {
  const toggle = (lang: string, topic: Topic) =>
    onChange((a) => {
      const x = a.topics[lang] ?? [];
      return { ...a, topics: { ...a.topics, [lang]: x.includes(topic) ? x.filter((y) => y !== topic) : [...x, topic] } };
    });
  return (
    <>
      <Heading title={t.onboarding.topics.title} sub={t.onboarding.topics.sub} />
      {langs.map((lang) => {
        const on = !answers.noDeck.includes(lang);
        const picked = answers.topics[lang] ?? [];
        return (
          <View key={lang} style={{ gap: 12 }}>
            <View style={styles.topicHead}>
              <T v="heading" style={{ flexGrow: 1 }}>
                {/* '잘 모르겠어요'는 입문 덱으로 시작한다 */}
                {t.onboarding.topics.langLevel(flagName(lang), levelLabel(answers.levels[lang] === LEVEL_UNKNOWN.code ? 'A1' : answers.levels[lang]))}
              </T>
              <View style={styles.deckToggle}>
                <T v="sub">{t.onboarding.topics.deck}</T>
                <Toggle
                  label={t.onboarding.topics.deckOf(languageOf(lang)?.label ?? '')}
                  value={on}
                  onChange={(v) => onChange((a) => ({ ...a, noDeck: v ? a.noDeck.filter((x) => x !== lang) : [...a.noDeck, lang] }))}
                />
              </View>
            </View>
            {on && (
              <>
                <View style={styles.chips}>
                  {TOPICS.map((topic) => (
                    <Chip
                      key={topic}
                      label={t.tags.names[topic]}
                      selected={picked.includes(topic)}
                      onPress={() => toggle(lang, topic)}
                    />
                  ))}
                </View>
                <SubSlot room={LONGEST_TOPIC_SUB}>{picked.length ? t.onboarding.topics.picked : t.onboarding.topics.none}</SubSlot>
              </>
            )}
          </View>
        );
      })}
    </>
  );
}

export function AutoSaveStep({ on, onChange }: { on: boolean | null; onChange: (on: boolean) => void }) {
  return (
    <>
      <Heading title={t.onboarding.autosave.title} />
      <Choice
        selected={on === true}
        title={t.onboarding.autosave.autoTitle}
        sub={t.onboarding.autosave.autoSub}
        onPress={() => onChange(true)}
      />
      <Choice
        selected={on === false}
        title={t.onboarding.autosave.manualTitle}
        sub={t.onboarding.autosave.manualSub}
        onPress={() => onChange(false)}
      />
      <T v="sub">{t.onboarding.autosave.changeLater}</T>
    </>
  );
}

/** 하루 문제 개수. hasDeck: 기본 덱을 받는 언어가 있으면 첫날 문제가 더 적은 이유를 적는다 (덱은 10개씩 사흘에 나눠 나온다) */
export function GoalStep({ value, onChange, hasDeck }: { value: number; onChange: (n: number) => void; hasDeck: boolean }) {
  return (
    <>
      <Heading title={t.onboarding.goal.title} sub={t.onboarding.goal.sub} />
      <View>
        <T v="item">{t.common.quizSize}</T>
        <QuizSizeSlider value={value} onCommit={onChange} />
      </View>
      {hasDeck && <T v="caption">{t.onboarding.goal.deckNote}</T>}
    </>
  );
}

export function NotifyStep({
  lang,
  dailyCount,
  onDailyCount,
}: {
  /** 첫 학습 언어. 알림 예시의 표현을 고른다 */
  lang: string | undefined;
  dailyCount: number;
  onDailyCount: (n: number) => void;
}) {
  return (
    <>
      <Heading title={t.onboarding.notify.title} sub={t.onboarding.notify.sub} />
      <View>
        <T v="item">{t.onboarding.notify.dailyCount}</T>
        <DailyCountSlider value={dailyCount} onCommit={onDailyCount} />
      </View>
      <NotificationPreview lang={lang} />
      <T v="caption">{t.onboarding.notify.quietHours}</T>
    </>
  );
}

function Choice({ selected, title, sub, onPress }: { selected: boolean; title: string; sub: string; onPress: () => void }) {
  return (
    <Card tone={selected ? 'strong' : 'outline'} selected={selected} onPress={onPress} style={{ flexDirection: 'row', gap: 12, padding: 20 }}>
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

const PREVIEW_WORDS: Record<string, string> = { en: 'catch up', es: 'papel', fr: 'papier', ja: '約束', zh: '机会' };

/** 알림 예시 (F8 8-1 모양 그대로) */
function NotificationPreview({ lang }: { lang: string | undefined }) {
  const c = useColors();
  return (
    <View style={[styles.preview, { backgroundColor: c.fill }]}>
      <View style={[styles.previewCard, { backgroundColor: c.bg, borderColor: c.line }]}>
        <Image source={require('@/assets/images/icon.png')} style={styles.appIcon} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="text" style={{ fontWeight: '700' }}>
            {t.notify.review[0].title(PREVIEW_WORDS[lang ?? 'en'] ?? PREVIEW_WORDS.en)}
          </T>
          <T v="sub">{t.notify.review[0].body('')}</T>
        </View>
        <T v="tiny">{t.onboarding.preview.time}</T>
      </View>
      <T v="tiny" style={{ textAlign: 'center' }}>
        {t.onboarding.preview.caption}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  // 큰 글씨에서 한 줄에 안 들어가면 스위치를 다음 줄로. 안 넘기면 언어 이름이 한 글자씩 세로로 떨어진다
  topicHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  deckToggle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  preview: { borderRadius: 12, padding: 16, gap: 8 },
  previewCard: { borderWidth: 1, borderRadius: 18, padding: 15, flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  appIcon: { width: 32, height: 32, borderRadius: 8 },
});
