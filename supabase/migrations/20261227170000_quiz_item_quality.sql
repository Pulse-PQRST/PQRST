-- 낼 수 없는 빈칸 문제를 빼고, 뜻을 고치면 옛 뜻으로 만든 AI 문제를 뺀다. 표는 그대로
--   빼는 방법은 status = 'retired'. 모자란 새 문장은 다음에 풀 때 /grade가 채우고, 그때까지는 플래시카드가 나온다

-- 1. 이미 만든 빈칸 문제. 규칙은 supabase/functions/_shared/text.ts의 badBlank와 같다 ----------
--   낱말 가운데의 빈칸(gr___) · 정답이 문장에 또 보임(You never ___ what you know)
update public.quiz_items q set status = 'retired'
  from (
    select i.id, e.lang, i.prompt ->> 'sentence' as sentence,
           replace(lower(replace(i.prompt ->> 'sentence', '’', '''')), '___', E'\n') as rest,
           regexp_replace(lower(replace(btrim(i.model_answer), '’', '''')), '([^[:alnum:][:space:]])', '\\\1', 'g') as ans
      from public.quiz_items i
      join public.senses s on s.id = i.sense_id
      join public.expressions e on e.id = s.expression_id
     where i.type in ('cloze_saved', 'cloze_ai') and i.status = 'ready'
       and i.prompt ->> 'sentence' like '%\_\_\_%' and btrim(coalesce(i.model_answer, '')) <> ''
  ) x
 where q.id = x.id
   and case
         when x.lang = 'zh' then x.rest ~ x.ans
         -- 다른 한자에 붙은 자리(日本의 本)는 다른 낱말이다
         when x.lang = 'ja' then x.rest ~ (
           case when x.ans ~ '^[々〆一-鿿]' then '(^|[^々〆一-鿿])' else '' end || x.ans ||
           case when x.ans ~ '[々〆一-鿿]$' then '($|[^々〆一-鿿])' else '' end)
         else x.sentence ~ '[[:alnum:]]___|___[[:alnum:]]'
           or x.rest ~ ('(^|[^[:alnum:]])' || x.ans || '($|[^[:alnum:]])')
       end;

-- 2. 뜻을 고쳤을 때 -------------------------------------------------------------------
--   저장한 문장의 문제(cloze_saved, compose_saved)는 사용자가 만난 문장이라 남긴다
--   앱이 이어서 /sense-items를 불러 새 뜻으로 다시 만든다
create function public.retire_old_meaning_items()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.quiz_items set status = 'retired'
   where sense_id = new.id and type in ('cloze_ai', 'compose_ai') and status = 'ready';
  -- 플래시카드 앞면의 AI 예문. 요미가나는 저장한 문장이 없을 때만 그 예문의 것이다
  update public.quiz_items
     set prompt = case
           when exists (select 1 from public.contexts c where c.sense_id = new.id and c.sentence is not null)
             then prompt - 'example' - 'example_translation'
           else prompt - 'example' - 'example_translation' - 'furigana'
         end
   where sense_id = new.id and type = 'flashcard' and prompt ? 'example';
  return null;
end;
$$;
revoke execute on function public.retire_old_meaning_items() from public, anon, authenticated;
create trigger senses_meaning_changed
  after update of meaning on public.senses
  for each row when (btrim(new.meaning) is distinct from btrim(old.meaning))
  execute function public.retire_old_meaning_items();
