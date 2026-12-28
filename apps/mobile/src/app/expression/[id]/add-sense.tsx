// '+ 뜻 추가' — 9-3 상세·9-4 편집에서 여는 iOS 기본 모달(편집과 같은 presentation: 'modal')
//   RN Modal 시트가 아니라 시스템 모달 — 아래로 끌어 닫을 수 있고, 입력칸이 위라 키보드와 안 겹침
//   상세(9-3)에서 열면 '추가'를 누를 때 바로 저장(add_sense RPC) + 문제 만들기(/sense-items: 예문 문제·AI 문제)
//   편집(9-4)에서 열면(draft=1) 바로 저장하지 않고 편집 화면에 '새 뜻'으로 넘긴다. 편집에서 '저장'을 누를 때 같이 저장된다
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import type { TextInputInstance } from 'react-native';

import { ErrorText, Field, Input, Page, T, TopBar } from '@/components/ui';
import { t } from '@/i18n';
import { useClose, useScreenBack } from '@/lib/back';
import { addSense, requestSenseItems } from '@/lib/library';
import { libraryChanged } from '@/lib/library-changes';
import { addDraftSense } from '@/lib/sense-draft';
import { errorMessage } from '@/lib/errors';

export default function AddSense() {
  const { id, draft } = useLocalSearchParams<{ id: string; draft?: string }>();
  const [meaning, setMeaning] = useState('');
  const [example, setExample] = useState('');
  const exampleRef = useRef<TextInputInstance>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = useClose();
  // 추가하는 중에는 나가지 않는다. 취소한 것처럼 보여도 저장된다 (끝나면 스스로 닫힌다)
  useScreenBack(() => busy);

  const submit = async () => {
    if (!meaning.trim() || busy) return;
    if (draft) {
      addDraftSense(id, { meaning: meaning.trim(), example: example.trim() });
      return router.back();
    }
    setBusy(true);
    setError(null);
    try {
      const senseId = await addSense(id, meaning.trim(), example);
      requestSenseItems(senseId);
      libraryChanged({ edited: id });
      close();
    } catch (e) {
      setError(errorMessage(e, t.expression.addSense.addFailed));
      setBusy(false);
    }
  };

  return (
    <Page
      locked={busy}
      top={
        <>
          {/* 추가하는 중에는 아래로 밀어도 닫히지 않는다 */}
          <Stack.Screen options={{ gestureEnabled: !busy }} />
          <TopBar
            inModal
            title={t.expression.addSense.title}
            left={{ label: t.common.cancel, onPress: () => router.back(), disabled: busy }}
            right={{ label: busy ? t.expression.addSense.adding : t.common.add, bold: true, onPress: submit, disabled: busy || !meaning.trim() }}
          />
        </>
      }
    >
      {error && <ErrorText>{error}</ErrorText>}
      <Field label={t.expression.meaning}>
        <Input
          value={meaning}
          onChangeText={(v) => {
            setMeaning(v);
            setError(null); // 앞에 적은 뜻에 대한 오류
          }}
          placeholder={t.expression.addSense.meaningPlaceholder}
          autoFocus
          nextRef={exampleRef}
          maxLength={200}
        />
      </Field>
      <Field label={t.expression.addSense.exampleLabel}>
        <Input
          inputRef={exampleRef}
          value={example}
          onChangeText={setExample}
          placeholder={t.expression.addSense.examplePlaceholder}
          autoCapitalize="none"
          returnKeyType="done"
          onSubmitEditing={submit}
          maxLength={500}
        />
      </Field>
      <T v="caption">{t.expression.addSense.autoQuestionsHint}</T>
    </Page>
  );
}
