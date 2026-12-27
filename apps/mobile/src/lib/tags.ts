// 태그 — 기본 태그 7개(key 있음, 모두 같이 씀) + 내가 만든 태그
//   새 표현은 분석할 때 제안한 것을 검토에서 고쳐 저장하고, 덱 표현은 덱에 정해 둔 태그와 '기본 덱'이 붙는다. 저장한 뒤에는 표현 상세에서 붙이고 뗀다
import { t } from '@/i18n';

import { supabase } from './supabase';
import { UserError } from './user-error';

export interface Tag {
  id: string;
  /** 기본 태그의 이름표. 내가 만든 태그는 null */
  key: string | null;
  name: string;
}

/** 서버와 같은 제한 (save_tag) */
export const TAG_NAME_MAX = 20;

export const tagLabel = (tag: Tag): string => (tag.key ? t.tags.names[tag.key] : undefined) ?? tag.name;

/** 태그를 가리키는 값: 기본 태그는 key, 내 태그는 id. 제안은 key만 오므로 id로는 맞출 수 없다 */
export const tagRef = (tag: Tag): string => tag.key ?? tag.id;

/** 제안한 key → 태그. 목록을 불러오기 전에도 이름을 보여 줄 수 있다 */
export const suggestedTag = (key: string): Tag => ({ id: key, key, name: key });

/** 기본 태그가 먼저, 그다음 내가 만든 순서 */
export async function fetchTags(): Promise<Tag[]> {
  const { data, error } = await supabase
    .from('tags')
    .select('id, key, name')
    .order('position', { nullsFirst: false })
    .order('created_at');
  if (error) throw error;
  return data as Tag[];
}

/** 만들기, id가 있으면 이름 바꾸기 → 태그 id */
export async function saveTag(name: string, id?: string): Promise<string> {
  const { data, error } = await supabase.rpc('save_tag', { p_name: name, p_id: id ?? null });
  if (error) throw t.tags.errors[error.message] ? new UserError(t.tags.errors[error.message]) : error;
  return data as string;
}

/** 태그만 지운다. 표현은 남는다 */
export async function deleteTag(id: string) {
  const { error } = await supabase.from('tags').delete().eq('id', id);
  if (error) throw error;
}

/** 표현의 태그를 이 목록으로 맞춘다 */
export async function setExpressionTags(expressionId: string, tagIds: string[]) {
  const { error } = await supabase.rpc('set_expression_tags', { p_expression_id: expressionId, p_tag_ids: tagIds });
  if (error?.message === 'expression_not_found') throw new UserError(t.errors.notFound);
  if (error) throw error;
}
