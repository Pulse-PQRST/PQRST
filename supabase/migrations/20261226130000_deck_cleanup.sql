-- 시험 덱과 주제 없는 덱(general)을 지운다. 이미 내 표현으로 복사된 것은 그대로 남는다
-- 새 내용(번역의 굵은 표시, 요미가나, 태그)은 바로 뒤의 20261226130001~5가 넣는다
delete from public.deck_cards where topic in ('general', 'exam');
alter table public.deck_cards alter column topic drop default;
alter table public.deck_cards drop constraint deck_cards_topic_check;
alter table public.deck_cards add constraint deck_cards_topic_check check (topic in ('daily', 'travel', 'work', 'media'));
