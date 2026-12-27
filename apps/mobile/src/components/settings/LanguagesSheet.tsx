// 설정 → 학습 언어 — 온보딩 첫 단계와 같은 체크 목록. 고른 언어는 위에 순서대로, 오른쪽 ≡를 끌어 순서 바꿈
import { View } from 'react-native';

import { DragList } from '@/components/DragList';
import { Checkbox, ErrorText, ListItem, Sheet, T } from '@/components/ui';
import { t } from '@/i18n';
import { ask } from '@/lib/ask';
import { logSettingChanged } from '@/lib/events';
import { LANGUAGES, languageOf, learningLangs } from '@/lib/languages';
import { useProfile } from '@/lib/profile';

export function LanguagesSheet({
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
  const { profile, languages, saveLanguages } = useProfile();
  const langs = learningLangs(languages, profile.target_lang);
  const unpicked = LANGUAGES.filter((l) => !langs.includes(l.code));

  const setLangs = async (next: string[]) => {
    if (!next.length) return false; // 1개 이상
    const ok = report(await saveLanguages(next.map((lang) => ({ lang }))));
    if (ok) logSettingChanged('learning_langs', langs, next);
    return ok;
  };

  /** 빼면 그 언어의 난이도 설정이 지워진다 → 확인 */
  const removeLang = async (code: string) => {
    const s = t.settings.learning;
    const ok = await ask(s.removeLangTitle(languageOf(code)?.label ?? code), s.removeLangBody, s.removeLang, { destructive: true });
    if (ok) setLangs(langs.filter((x) => x !== code));
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={t.settings.learning.langs}>
      <View>
        <DragList
          items={langs}
          keyOf={(code) => code}
          accessibilityLabelOf={(code) => languageOf(code)?.label ?? code}
          onMove={setLangs}
          renderItem={(code, i) => {
            const l = languageOf(code);
            const last = langs.length === 1; // 1개 이상 — 마지막 하나는 못 뺌
            return (
              <ListItem
                title={l ? `${l.flag}  ${l.label}` : code}
                sub={l?.native}
                selected
                divider={i < langs.length - 1 || unpicked.length > 0}
                onPress={last ? undefined : () => removeLang(code)}
                right={<Checkbox checked />}
              />
            );
          }}
        />
        {unpicked.map((l, i) => (
          <ListItem
            key={l.code}
            title={`${l.flag}  ${l.label}`}
            sub={l.native}
            selected={false}
            divider={i < unpicked.length - 1}
            onPress={() => setLangs([...langs, l.code])}
            right={
              <>
                <Checkbox checked={false} />
                {/* 핸들 자리(44 = gap 12 + 32) — 체크박스 줄을 맞추고, 오른쪽 끝까지 눌리게 행 안에 둠 */}
                <View style={{ width: 32 }} />
              </>
            }
          />
        ))}
      </View>
      <T v="caption">{t.settings.learning.langsHint}</T>
      {error && <ErrorText>{error}</ErrorText>}
    </Sheet>
  );
}
