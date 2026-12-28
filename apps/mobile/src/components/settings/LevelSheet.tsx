// 설정 → 난이도 — 위에 언어 칩, 아래 난이도 목록 + 자동으로 맞추기
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip, ErrorText, ListItem, Radio, Sheet, T, Toggle } from '@/components/ui';
import { t } from '@/i18n';
import { logEvent } from '@/lib/events';
import { LEVEL_UNKNOWN, languageOf, LEVELS } from '@/lib/languages';
import { learningRows, useProfile } from '@/lib/profile';

import { useOnOpen } from './use-on-open';

export function LevelSheet({
  visible,
  onClose,
  error,
  report,
}: {
  visible: boolean;
  onClose: () => void;
  /** 저장하지 못한 이유 */
  error: string | null;
  /** 저장 결과를 알리고, 저장됐는지 돌려준다 */
  report: (err: string | null) => boolean;
}) {
  const { profile, languages, setLevel } = useProfile();
  const rows = learningRows(languages, profile.target_lang);
  const [lang, setLang] = useState<string | null>(profile.target_lang);
  /** 저장하는 중인 것. 끝나기를 기다리지 않고 바로 보인다 (Toggle과 같음) */
  const [saving, setSaving] = useState<{ lang: string; level: string; level_auto: boolean } | null>(null);
  useOnOpen(visible, () => setLang(profile.target_lang));
  const saved = rows.find((l) => l.lang === lang) ?? rows[0];
  const current = saved && saving?.lang === saved.lang ? { ...saved, ...saving } : saved;

  const pickLevel = async (lang: string, code: string) => {
    const unknown = code === LEVEL_UNKNOWN.code;
    const before = languages.find((l) => l.lang === lang);
    const level = unknown ? (current?.level ?? 'A1') : code;
    const mine = { lang, level, level_auto: unknown };
    setSaving(mine);
    const err = await setLevel(lang, level, unknown);
    setSaving((now) => (now === mine ? null : now)); // 그사이 또 골랐으면 그 값을 둔다
    const ok = report(err);
    if (ok && before && (before.level !== level || before.level_auto !== unknown)) {
      logEvent('level_changed', { lang, from: before.level, to: level, reason: 'manual', auto: unknown });
    }
    return ok;
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={t.settings.learning.level}>
      {rows.length > 1 && (
        <View style={styles.chips}>
          {rows.map((l) => (
            <Chip
              key={l.lang}
              label={`${languageOf(l.lang)?.flag ?? ''} ${languageOf(l.lang)?.label ?? l.lang}`}
              selected={l.lang === current?.lang}
              onPress={() => setLang(l.lang)}
            />
          ))}
        </View>
      )}
      {current && (
        <>
          <ListItem
            title={t.settings.learning.levelAuto}
            sub={t.settings.learning.levelAutoSub}
            right={
              <Toggle
                key={current.lang}
                label={t.settings.learning.levelAuto}
                value={current.level_auto}
                onChange={(v) => pickLevel(current.lang, v ? LEVEL_UNKNOWN.code : current.level)}
              />
            }
          />
          <View>
            {LEVELS.map((l, i) => {
              const selected = !current.level_auto && l.code === current.level;
              return (
                <ListItem
                  key={l.code}
                  title={l.label}
                  sub={current.level_auto && l.code === current.level ? t.settings.learning.levelCurrentAuto(l.sub) : l.sub}
                  selected={selected}
                  divider={i < LEVELS.length - 1}
                  right={<Radio selected={selected} />}
                  onPress={() => pickLevel(current.lang, l.code)}
                />
              );
            })}
          </View>
          <T v="caption">{t.settings.learning.levelManualHint}</T>
        </>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
