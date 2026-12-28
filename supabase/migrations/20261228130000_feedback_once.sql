-- 의견을 보냈는데 답만 받지 못하면 앱은 실패로 알고, 다시 누르면 같은 글이 두 번 들어간다
--   같은 사람이 한 시간 안에 다시 보낸 같은 글은 넣지 않는다. 앱에는 보낸 것으로 답한다
create function public.skip_repeated_feedback()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.feedback f
              where f.user_id = new.user_id and f.body = new.body and f.created_at > now() - interval '1 hour') then
    return null;
  end if;
  return new;
end;
$$;
revoke execute on function public.skip_repeated_feedback() from public, anon, authenticated;

create trigger feedback_once before insert on public.feedback
  for each row when (current_user = 'authenticated') execute function public.skip_repeated_feedback();
