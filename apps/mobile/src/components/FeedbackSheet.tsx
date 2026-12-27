// 설정 → 의견 보내기. feedback 표에 쓴다 (앱은 쓰기만 하고 읽지 못함)
//   보내지 않고 닫으면 쓰던 글은 앱을 끌 때까지 남아 있다
import Constants from 'expo-constants';
import { useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

import { t } from '@/i18n';
import { isNetworkError } from '@/lib/connection';
import { supabase } from '@/lib/supabase';

import { useOnOpen } from './settings/use-on-open';
import { Button, ErrorText, Input, Sheet, useToast } from './ui';

/** 서버 제한과 같다 (feedback.body) */
const MAX = 1000;

export function FeedbackSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { show } = useToast();
  const { fontScale } = useWindowDimensions();
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const text = body.trim();
  useOnOpen(visible, () => setFailed(null));

  const send = async () => {
    if (!text || sending) return;
    setSending(true);
    setFailed(null);
    const { error } = await supabase
      .from('feedback')
      .insert({ body: text, platform: Platform.OS, app_version: Constants.expoConfig?.version ?? null });
    setSending(false);
    if (error) {
      console.warn('feedback', error.message);
      return setFailed(isNetworkError(error) ? t.errors.network : t.settings.feedback.failed);
    }
    setBody('');
    onClose();
    show(t.settings.feedback.sent);
  };

  return (
    <Sheet visible={visible} onClose={() => !sending && onClose()} title={t.settings.feedback.title}>
      <Input
        value={body}
        onChangeText={setBody}
        placeholder={fontScale > 2 ? t.settings.feedback.placeholderShort : t.settings.feedback.placeholder}
        accessibilityLabel={t.settings.feedback.title}
        maxLength={MAX}
        multiline
        autoFocus
        editable={!sending}
        // 큰 글씨에서도 안내 글(두세 줄)이 잘리지 않게
        containerStyle={{ minHeight: 96 * Math.min(Math.max(fontScale, 1), 2) }}
        style={{ maxHeight: 200 }}
      />
      {failed && <ErrorText>{failed}</ErrorText>}
      <Button title={t.settings.feedback.send} loading={sending} disabled={!text} onPress={send} />
    </Sheet>
  );
}
