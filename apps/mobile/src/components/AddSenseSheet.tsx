// '+ 뜻 추가' 시트 — 5-4 직접 입력 시트와 같은 모양으로 뜻·예문 입력 (9-3·9-4 공통, Figma 메모 '뜻 추가')
import { useState } from 'react';

import { Button, ErrorText, Input, Sheet, T } from '@/components/ui';
import { addSense } from '@/lib/library';
import { errorMessage } from '@/lib/errors';

export function AddSenseSheet({
  expressionId,
  visible,
  onClose,
  onAdded,
}: {
  expressionId: string;
  visible: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [meaning, setMeaning] = useState('');
  const [example, setExample] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setMeaning('');
    setExample('');
    setError(null);
    onClose();
  };

  const submit = async () => {
    if (!meaning.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await addSense(expressionId, meaning.trim(), example);
      close();
      onAdded();
    } catch (e) {
      setError(errorMessage(e, '추가하지 못했어요'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={close} title="뜻 추가">
      <Input value={meaning} onChangeText={setMeaning} placeholder="뜻 (예: 서류)" autoFocus returnKeyType="next" />
      <Input
        value={example}
        onChangeText={setExample}
        placeholder="예문 (선택)"
        autoCapitalize="none"
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      <T v="caption">예문을 적으면 그 문장으로 빈칸 문제도 만들어져요</T>
      {error && <ErrorText>{error}</ErrorText>}
      <Button title="추가" disabled={!meaning.trim()} loading={busy} onPress={submit} />
    </Sheet>
  );
}
