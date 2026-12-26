// 태그 시트 두 개 — 표현에 붙이고 떼기(TagPicker), 내가 만든 태그 관리(TagManager)
//   Modal은 닫히면 안쪽을 없애므로 열 때마다 새로 불러오고 처음 상태에서 시작한다
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { ask } from '@/lib/ask';
import { errorMessage } from '@/lib/errors';
import { deleteTag, fetchTags, saveTag, setExpressionTags, type Tag, TAG_NAME_MAX, tagLabel } from '@/lib/tags';

import { Button, Chip, ErrorText, Input, LoadingBlock, Sheet, T } from './ui';

function useTags() {
  const [tags, setTags] = useState<Tag[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () =>
    fetchTags()
      .then(setTags)
      .catch((e) => setError(errorMessage(e)));
  useEffect(() => {
    load();
  }, []);
  return { tags, load, error, setError };
}

export function TagPicker({
  visible,
  onClose,
  expressionId,
  selected,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  expressionId: string;
  /** 지금 붙어 있는 태그 id */
  selected: string[];
  onSaved: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={t.tags.pickTitle}>
      <PickerBody expressionId={expressionId} selected={selected} onSaved={onSaved} />
    </Sheet>
  );
}

function PickerBody({ expressionId, selected, onSaved }: { expressionId: string; selected: string[]; onSaved: () => void }) {
  const { tags, load, error, setError } = useTags();
  const [picked, setPicked] = useState(selected);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  // '기본 덱'은 덱 표현에만 자동으로 붙는다. 붙어 있을 때 떼기만 할 수 있다
  const choices = (tags ?? []).filter((x) => x.key !== 'deck' || selected.includes(x.id));
  // 적은 이름이 이미 있으면 그 태그를 고르고, 없으면 만든다
  const withNew = async (): Promise<string[]> => {
    const text = name.trim();
    if (!text) return picked;
    const same = choices.find((x) => tagLabel(x).toLowerCase() === text.toLowerCase());
    const id = same?.id ?? (await saveTag(text));
    const next = picked.includes(id) ? picked : [...picked, id];
    setPicked(next);
    setName('');
    if (!same) await load();
    return next;
  };
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (!tags) return error ? <ErrorText>{error}</ErrorText> : <LoadingBlock />;
  return (
    <>
      <View style={styles.chips}>
        {choices.map((x) => (
          <Chip
            key={x.id}
            label={tagLabel(x)}
            selected={picked.includes(x.id)}
            onPress={() => setPicked((p) => (p.includes(x.id) ? p.filter((id) => id !== x.id) : [...p, x.id]))}
          />
        ))}
      </View>
      <Input
        value={name}
        onChangeText={setName}
        placeholder={t.tags.newName}
        accessibilityLabel={t.tags.newName}
        maxLength={TAG_NAME_MAX}
        editable={!busy}
        returnKeyType="done"
        onSubmitEditing={() => run(withNew)}
      />
      {error && <ErrorText>{error}</ErrorText>}
      <Button
        title={t.common.save}
        loading={busy}
        onPress={() =>
          run(async () => {
            await setExpressionTags(expressionId, await withNew());
            onSaved();
          })
        }
      />
    </>
  );
}

export function TagManager({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title={t.tags.manage}>
      <ManagerBody />
    </Sheet>
  );
}

function ManagerBody() {
  const { tags, load, error, setError } = useTags();
  /** 고치는 태그. null이면 새로 만들기 */
  const [editing, setEditing] = useState<Tag | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const edit = (tag: Tag | null) => {
    setEditing(tag);
    setName(tag?.name ?? '');
    setError(null);
  };
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      edit(null);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (tag: Tag) => {
    if (await ask(t.tags.removeTitle(tag.name), t.tags.removeBody, t.common.delete, { destructive: true })) run(() => deleteTag(tag.id));
  };

  if (!tags) return error ? <ErrorText>{error}</ErrorText> : <LoadingBlock />;
  const mine = tags.filter((x) => !x.key);
  return (
    <>
      <T v="caption">{mine.length ? t.tags.manageHint : t.tags.manageEmpty}</T>
      {mine.length > 0 && (
        <View style={styles.chips}>
          {mine.map((x) => (
            <Chip
              key={x.id}
              label={x.name}
              selected={x.id === editing?.id}
              onPress={busy ? undefined : () => edit(x.id === editing?.id ? null : x)}
            />
          ))}
        </View>
      )}
      <Input
        value={name}
        onChangeText={setName}
        placeholder={t.tags.newName}
        accessibilityLabel={editing ? t.tags.name : t.tags.newName}
        maxLength={TAG_NAME_MAX}
        editable={!busy}
      />
      {error && <ErrorText>{error}</ErrorText>}
      <View style={styles.buttons}>
        {editing && <Button title={t.common.delete} kind="ghost" style={{ flex: 1 }} disabled={busy} onPress={() => remove(editing)} />}
        <Button
          title={editing ? t.common.save : t.common.add}
          style={{ flex: 1 }}
          loading={busy}
          disabled={!name.trim() || name.trim() === editing?.name}
          onPress={() => run(() => saveTag(name, editing?.id))}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  buttons: { flexDirection: 'row', gap: 8 },
});
