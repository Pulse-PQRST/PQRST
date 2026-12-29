// 설정 → 의견 보내기. feedback 표에 쓴다 (앱은 쓰기만 하고 읽지 못함)
//   보내지 않고 닫으면 쓰던 글은 앱을 끌 때까지 남아 있다
import Constants from 'expo-constants';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';

import { t } from '@/i18n';
import { isNetworkError } from '@/lib/connection';
import { supabase } from '@/lib/supabase';

import { useOnOpen } from './settings/use-on-open';
import { Button, DialogBox, ErrorText, Input, Sheet, T, useToast } from './ui';

/** 서버 제한과 같다 (feedback.body) */
const MAX = 1000;
/** 신고 글 앞에 붙는 화면 정보의 자리. 화면마다 길이가 달라서, 쓰던 글을 다른 화면에서 보내도 넘치지 않게 떼어 둔다 */
const HEAD_MAX = 200;

export function FeedbackSheet({
  visible,
  onClose,
  report,
  onSent,
}: {
  visible: boolean;
  onClose: () => void;
  /** 신고 손잡이에서 열었을 때 글 앞에 붙여 보내는 화면 정보 (report-context.ts) */
  report?: string;
  /** 토스트 대신. 퀴즈 같은 네이티브 모달 위에는 토스트가 안 보인다 */
  onSent?: () => void;
}) {
  const head = report ? `${`[신고] ${report}`.slice(0, HEAD_MAX - 1)}\n` : ''; // i18n-ignore 팀이 읽는 표시
  const title = report ? t.settings.report.title : t.settings.feedback.title;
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
      .insert({ body: head + text, platform: Platform.OS, app_version: Constants.expoConfig?.version ?? null });
    setSending(false);
    if (error) {
      console.warn('feedback', error.message);
      return setFailed(isNetworkError(error) ? t.errors.network : t.settings.feedback.failed);
    }
    setBody('');
    onClose();
    if (onSent) onSent();
    else show(t.settings.feedback.sent);
  };

  const close = () => !sending && onClose();
  const form = (
    <>
      <Input
        value={body}
        onChangeText={setBody}
        placeholder={report ? t.settings.report.placeholder : fontScale > 2 ? t.settings.feedback.placeholderShort : t.settings.feedback.placeholder}
        accessibilityLabel={title}
        maxLength={report ? MAX - HEAD_MAX : MAX}
        multiline
        autoFocus
        editable={!sending}
        // 큰 글씨에서도 안내 글(두세 줄)이 잘리지 않게
        containerStyle={{ minHeight: 96 * Math.min(Math.max(fontScale, 1), 2) }}
        style={{ maxHeight: 200 }}
      />
      {report && <T v="caption">{t.settings.report.attached(report)}</T>}
      {failed && <ErrorText>{failed}</ErrorText>}
      <Button title={t.settings.feedback.send} loading={sending} disabled={!text} onPress={send} />
    </>
  );
  // iOS의 Modal(Sheet)은 퀴즈·편집 같은 네이티브 모달 위에 루트에서 띄울 수 없다 (AskHost와 같음) → 창 맨 위에 직접 그린다
  if (report && Platform.OS === 'ios')
    return visible ? (
      <FullWindowOverlay>
        <KeyboardAvoidingView behavior="padding" style={StyleSheet.absoluteFill}>
          <DialogBox>
            <T v="heading">{title}</T>
            {form}
            <Button title={t.common.cancel} kind="ghost" disabled={sending} onPress={close} />
          </DialogBox>
        </KeyboardAvoidingView>
      </FullWindowOverlay>
    ) : null;
  return (
    <Sheet visible={visible} onClose={close} title={title}>
      {form}
    </Sheet>
  );
}
