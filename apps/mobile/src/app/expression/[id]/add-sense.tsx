// '+ 뜻 추가' — 9-3 상세·9-4 편집에서 여는 iOS 기본 모달(편집과 같은 presentation: 'modal')
//   RN Modal 시트가 아니라 시스템 모달 — 아래로 끌어 닫을 수 있고, 입력칸이 위라 키보드와 안 겹침
//   상세(9-3)에서 열면 '추가'를 누를 때 바로 저장(add_sense RPC) + 문제 만들기(/sense-items: 예문 문제·AI 문제)
//   편집(9-4)에서 열면(draft=1) 바로 저장하지 않고 편집 화면에 '새 뜻'으로 넘긴다. 편집에서 '저장'을 누를 때 같이 저장된다
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ErrorText, Field, Input, Page, T, TopBar } from '@/components/ui';
import { addSense, requestSenseItems } from '@/lib/library';
import { addDraftSense } from '@/lib/sense-draft';
import { errorMessage } from '@/lib/errors';

export default function AddSense() {
  const { id, draft } = useLocalSearchParams<{ id: string; draft?: string }>();
  const [meaning, setMeaning] = useState('');
  const [example, setExample] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      router.back();
    } catch (e) {
      setError(errorMessage(e, '추가하지 못했어요'));
      setBusy(false);
    }
  };

  return (
    <Page
      top={
        <TopBar
          title="뜻 추가"
          left={{ label: '취소', onPress: () => router.back() }}
          right={{ label: busy ? '추가 중…' : '추가', bold: true, onPress: submit, disabled: busy || !meaning.trim() }}
        />
      }
    >
      {error && <ErrorText>{error}</ErrorText>}
      <Field label="뜻">
        <Input value={meaning} onChangeText={setMeaning} placeholder="뜻" autoFocus returnKeyType="next" maxLength={200} />
      </Field>
      <Field label="예문 (선택)">
        <Input
          value={example}
          onChangeText={setExample}
          placeholder="예문"
          autoCapitalize="none"
          returnKeyType="done"
          onSubmitEditing={submit}
          maxLength={500}
        />
      </Field>
      <T v="caption">예문을 지정하지 않으면 자동으로 문제가 생성돼요</T>
    </Page>
  );
}
