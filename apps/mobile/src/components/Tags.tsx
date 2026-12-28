// 태그 시트 두 개 — 붙이고 떼기(TagPicker — 표현 상세, 검토), 내가 만든 태그 관리(TagManager)
//   Modal은 닫히면 안쪽을 없애므로 열 때마다 새로 불러오고 처음 상태에서 시작한다
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { t } from '@/i18n';
import { ask } from '@/lib/ask';
import { errorMessage } from '@/lib/errors';
import { deleteTag, fetchTags, saveTag, type Tag, TAG_NAME_MAX, tagLabel, tagRef } from '@/lib/tags';
import { oneSpace } from '@/lib/text-match';
import { useReconnected } from '@/lib/use-connection';
import { UserError } from '@/lib/user-error';

import { Button, Chip, ErrorText, Input, LoadingBlock, Sheet, T } from './ui';

/** 같은 이름인지 서버(save_tag)와 같은 기준으로 본다 */
const named = (name: string) => (tag: Tag) => tagLabel(tag).toLowerCase() === oneSpace(name).toLowerCase();

function useTags() {
  const [tags, setTags] = useState<Tag[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      fetchTags().then((x) => {
        setTags(x);
        return x;
      }),
    [],
  );
  const open = useCallback(
    () =>
      load().then(
        () => setError(null),
        (e) => setError(errorMessage(e)),
      ),
    [load],
  );
  useEffect(() => {
    open();
  }, [open]);
  useReconnected(() => {
    if (!tags) open();
  });
  const retry = () => {
    setError(null);
    open();
  };
  /** 방금 만들거나 이름을 바꾼 태그를 목록에 넣는다. 다시 받다가 실패하면 저장되지 않은 것처럼 보인다 */
  const put = (id: string, name: string) => {
    const now = tags ?? [];
    const tag: Tag = { id, key: null, name };
    const all = now.some((x) => x.id === id) ? now.map((x) => (x.id === id ? tag : x)) : [...now, tag];
    setTags(all);
    return all;
  };
  const drop = (id: string) => setTags((now) => now && now.filter((x) => x.id !== id));
  return { tags, load, put, drop, error, setError, retry };
}

/** 태그를 아직 못 불러왔을 때 */
function NotLoaded({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  if (!error) return <LoadingBlock />;
  return (
    <>
      <ErrorText>{error}</ErrorText>
      <Button title={t.common.retry} kind="secondary" onPress={onRetry} />
    </>
  );
}

/** 목록의 높이. 태그가 많아도 키보드 위에 입력칸과 저장 버튼이 다 보이게 작은 화면(iPhone SE, mini)에서는 줄 수를 줄인다.
 *  마지막 줄은 반쯤 잘려 보여서 더 있는 것을 알 수 있다 */
const useChipArea = () => {
  const { height } = useWindowDimensions();
  const rows = height < 700 ? 3 : height < 830 ? 4 : 5;
  return { maxHeight: rows * 40 + 12 };
};

/** 태그 목록. reveal을 새로 주면 그 태그가 보이게 민다. 태그가 많으면 방금 만든 것이 아래에 가려져 만들어지지 않은 것처럼 보인다 */
function TagChips({
  tags,
  isSelected,
  onPress,
  reveal,
}: {
  tags: Tag[];
  isSelected: (ref: string) => boolean;
  onPress?: (tag: Tag) => void;
  reveal: { ref: string } | null;
}) {
  const area = useChipArea();
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const tops = useRef<Record<string, number>>({});
  const show = (y: number | undefined) => y !== undefined && list.current?.scrollTo({ y, animated: false });
  useEffect(() => {
    if (reveal) show(tops.current[reveal.ref]);
  }, [reveal]);
  return (
    <ScrollView ref={list} nestedScrollEnabled style={[styles.chipArea, area]} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
      {tags.map((x) => {
        const ref = tagRef(x);
        return (
          <View
            key={x.id}
            onLayout={(e) => {
              tops.current[ref] = e.nativeEvent.layout.y;
              if (ref === reveal?.ref) show(tops.current[ref]); // 방금 만든 태그는 자리가 이제 정해진다
            }}
          >
            <Chip label={tagLabel(x)} selected={isSelected(ref)} onPress={onPress && (() => onPress(x))} />
          </View>
        );
      })}
    </ScrollView>
  );
}

export function TagPicker({
  visible,
  onClose,
  selected,
  onSave,
}: {
  visible: boolean;
  onClose: () => void;
  /** 지금 붙어 있는 태그 */
  selected: Tag[];
  /** 고른 태그 전부. 실패하면 시트에 오류가 보인다 */
  onSave: (tags: Tag[]) => void | Promise<void>;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={t.tags.pickTitle}>
      <PickerBody selected={selected} onSave={onSave} />
    </Sheet>
  );
}

function PickerBody({ selected, onSave }: { selected: Tag[]; onSave: (tags: Tag[]) => void | Promise<void> }) {
  const { tags, load, put, error, setError, retry } = useTags();
  const [picked, setPicked] = useState(() => selected.map(tagRef));
  const [reveal, setReveal] = useState<{ ref: string } | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  // '기본 덱'은 덱 표현에만 자동으로 붙는다. 붙어 있을 때 떼기만 할 수 있다
  const choicesOf = (all: Tag[]) => all.filter((x) => x.key !== 'deck' || selected.some((s) => s.key === 'deck'));
  const choices = choicesOf(tags ?? []);
  const make = async (text: string): Promise<[string, Tag[]]> => {
    try {
      const id = await saveTag(text);
      return [id, choicesOf(put(id, text))];
    } catch (e) {
      // 목록을 받은 뒤 생긴 같은 이름의 태그 (다른 기기에서 만들었거나, 앞서 만들고 답을 받지 못했다) → 그 태그를 고른다
      const all = e instanceof UserError ? choicesOf(await load().catch(() => [])) : [];
      const made = all.find(named(text));
      if (!made) throw e;
      return [tagRef(made), all];
    }
  };
  // 적은 이름이 이미 있으면 그 태그를 고르고, 없으면 만든다
  const withNew = async (): Promise<Tag[]> => {
    const text = oneSpace(name);
    if (!text) return choices.filter((x) => picked.includes(tagRef(x)));
    const same = choices.find(named(text));
    // 고를 수 없는 '기본 덱'
    if (!same && tags?.some(named(text))) throw new UserError(t.tags.existsBasic);
    const [ref, all] = same ? [tagRef(same), choices] : await make(text);
    const next = picked.includes(ref) ? picked : [...picked, ref];
    setPicked(next);
    setName('');
    setReveal({ ref });
    return all.filter((x) => next.includes(tagRef(x)));
  };
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      // 다른 기기에서 만든 태그와 이름이 같으면 그 태그가 목록에 보이게
      if (e instanceof UserError) await load().catch(() => {});
      setError(errorMessage(e, t.errors.saveFailedRetry));
    } finally {
      setBusy(false);
    }
  };

  if (!tags) return <NotLoaded error={error} onRetry={retry} />;
  return (
    <>
      <TagChips
        tags={choices}
        isSelected={(ref) => picked.includes(ref)}
        onPress={
          busy ? undefined : (x) => setPicked((p) => (p.includes(tagRef(x)) ? p.filter((r) => r !== tagRef(x)) : [...p, tagRef(x)]))
        }
        reveal={reveal}
      />
      <Input
        value={name}
        onChangeText={(v) => {
          setName(v);
          setError(null); // 앞에 적은 이름에 대한 오류
        }}
        placeholder={t.tags.newName}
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
          run(async () => onSave(await withNew()))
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
  const { tags, load, put, drop, error, setError, retry } = useTags();
  /** 고치는 태그. null이면 새로 만들기 */
  const [editing, setEditing] = useState<Tag | null>(null);
  const [reveal, setReveal] = useState<{ ref: string } | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const edit = (tag: Tag | null) => {
    setEditing(tag);
    setName(tag?.name ?? '');
    setError(null);
  };
  const run = async (work: () => Promise<unknown>, failed: string) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      edit(null);
      await load().catch(() => {}); // 바꾼 것은 이미 목록에 넣었다. 실패했다고 하면 저장되지 않은 줄 안다
    } catch (e) {
      // 다른 기기에서 만들거나 지운 태그일 수 있다
      const now = e instanceof UserError ? await load().catch(() => null) : null;
      if (now && editing && !now.some((x) => x.id === editing.id)) edit(null);
      setError(errorMessage(e, failed));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (tag: Tag) => {
    if (await ask(t.tags.removeTitle(tag.name), t.tags.removeBody, t.common.delete, { destructive: true }))
      run(() => deleteTag(tag.id).then(() => drop(tag.id)), t.errors.deleteFailedRetry);
  };

  if (!tags) return <NotLoaded error={error} onRetry={retry} />;
  const mine = tags.filter((x) => !x.key);
  const canSave = !!name.trim() && oneSpace(name) !== editing?.name;
  // 기본 태그는 이 목록에 없다. '같은 이름이 있다'고만 하면 어디 있는지 알 수 없다
  const isBasic = tags.some((x) => x.key && named(name)(x));
  const save = () => {
    if (isBasic) return setError(t.tags.existsBasic);
    run(async () => {
      const id = await saveTag(name, editing?.id);
      put(id, oneSpace(name));
      setReveal({ ref: id });
    }, t.errors.saveFailedRetry);
  };
  return (
    <>
      <T v="caption">{mine.length ? t.tags.manageHint : t.tags.manageEmpty}</T>
      {mine.length > 0 && (
        <TagChips
          tags={mine}
          isSelected={(ref) => ref === editing?.id}
          onPress={busy ? undefined : (x) => edit(x.id === editing?.id ? null : x)}
          reveal={reveal}
        />
      )}
      <Input
        value={name}
        onChangeText={(v) => {
          setName(v);
          setError(null); // 앞에 적은 이름에 대한 오류
        }}
        placeholder={editing ? t.tags.name : t.tags.newName}
        maxLength={TAG_NAME_MAX}
        editable={!busy}
        returnKeyType="done"
        onSubmitEditing={() => canSave && save()}
      />
      {error && <ErrorText>{error}</ErrorText>}
      <View style={styles.buttons}>
        {editing && <Button title={t.common.delete} kind="ghost" style={{ flex: 1 }} disabled={busy} onPress={() => remove(editing)} />}
        <Button
          title={editing ? t.common.save : t.common.add}
          style={{ flex: 1 }}
          loading={busy}
          disabled={!canSave}
          onPress={save}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  chipArea: { flexGrow: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  buttons: { flexDirection: 'row', gap: 8 },
});
