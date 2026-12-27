// 설정 → 개인정보 처리 동의 — 동의한 내용과 날짜를 다시 본다. 가입할 때 본 것과 같은 문구다
import { View } from 'react-native';

import { ConsentDetails } from '@/components/ConsentItems';
import { Card, Sheet, T } from '@/components/ui';
import { t } from '@/i18n';
import { CONSENTS, consentedAt } from '@/lib/consent';
import { fullDate } from '@/lib/dates';
import { useProfile } from '@/lib/profile';

export function ConsentSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { profile } = useProfile();
  return (
    <Sheet visible={visible} onClose={onClose} title={t.consent.title}>
      <View style={{ gap: 12 }}>
        {CONSENTS.map((k) => {
          const at = consentedAt(profile, k);
          return (
            <Card key={k} style={{ gap: 8 }}>
              <T v="item">{t.consent.items[k].title}</T>
              {at && <T v="caption">{t.consent.agreedAt(fullDate(at))}</T>}
              <ConsentDetails item={k} />
            </Card>
          );
        })}
      </View>
      <T v="caption">{t.consent.withdraw}</T>
    </Sheet>
  );
}
