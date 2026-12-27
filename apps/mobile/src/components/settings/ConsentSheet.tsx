// 설정 → 개인정보 처리 동의 — 동의한 내용과 날짜를 다시 본다. 가입할 때 본 것과 같은 문구다
//   선택 동의는 여기서 켜고 끈다. 끄면 시각을 지운다
import { View } from 'react-native';

import { ConsentDetails } from '@/components/ConsentItems';
import { Card, ErrorText, Sheet, T, Toggle } from '@/components/ui';
import { t } from '@/i18n';
import { CONSENTS, consentedAt, isRequired } from '@/lib/consent';
import { fullDate } from '@/lib/dates';
import { logSettingChanged } from '@/lib/events';
import { useProfile } from '@/lib/profile';

export function ConsentSheet({
  visible,
  onClose,
  error,
  report,
}: {
  visible: boolean;
  onClose: () => void;
  error: string | null;
  /** 저장 결과를 넘긴다. 성공이면 true */
  report: (err: string | null) => boolean;
}) {
  const { profile, update } = useProfile();
  const setQuality = async (on: boolean) => {
    let before = !on;
    const err = await update((now) => {
      before = now.quality_consent_at !== null;
      return { quality_consent_at: on ? new Date().toISOString() : null };
    });
    if (!err) logSettingChanged('quality_consent', before, on);
    return report(err);
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t.consent.title}>
      <View style={{ gap: 12 }}>
        {CONSENTS.map((k) => {
          const at = consentedAt(profile, k);
          return (
            <Card key={k} style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <T v="item">{(isRequired(k) ? t.consent.required : t.consent.optional)(t.consent.items[k].title)}</T>
                  <T v="caption">{at ? t.consent.agreedAt(fullDate(at)) : t.consent.notAgreed}</T>
                </View>
                {!isRequired(k) && <Toggle label={t.consent.items[k].title} value={!!at} onChange={setQuality} />}
              </View>
              <ConsentDetails item={k} />
            </Card>
          );
        })}
      </View>
      {error && <ErrorText>{error}</ErrorText>}
      <T v="caption">{t.consent.withdraw}</T>
    </Sheet>
  );
}
