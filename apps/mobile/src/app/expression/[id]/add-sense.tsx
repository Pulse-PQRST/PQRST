// '+ 뜻 추가' — 9-3 상세·9-4 편집에서 여는 iOS 기본 모달(편집과 같은 presentation: 'modal')
//   12/15 실기기: 원래 RN Modal 시트였는데 키보드와 올라오는 속도가 제각각이고 손잡이를 끌 수 없었음 →
//   편집 화면처럼 시스템 모달로(아래로 끌어 닫기, 입력칸이 위라 키보드와 안 겹침)
//   '추가'를 누르면 바로 저장(add_sense RPC). 닫히면 상세·편집이 다시 불러옴(useFocusEffect)
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ErrorText, Field, Input, Page, T, TopBar } from '@/components/ui';
import { addSense } from '@/lib/library';
import { errorMessage } from '@/lib/errors';

export default function AddSense() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [meaning, setMeaning] = useState('');
  const [example, setExample] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!meaning.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await addSense(id, meaning.trim(), example);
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
      <T v="caption">뜻만 적어도 복습 카드가 만들어져요</T>
    </Page>
  );
}
