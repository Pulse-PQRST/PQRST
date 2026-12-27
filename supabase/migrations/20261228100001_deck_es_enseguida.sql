-- 스페인어 덱 enseguida: 'y ___' 자리에 'inmediatamente'는 맞지 않는다 (i- 앞에서는 y가 e로 바뀐다)
update public.deck_cards d
   set sentences = (
     select jsonb_agg(case when s.v ->> 'sentence' = 'La vi y ___ supe que era tu hermana.'
                           then jsonb_set(s.v, '{accepted}', (s.v -> 'accepted') - 'inmediatamente')
                           else s.v end order by s.n)
       from jsonb_array_elements(d.sentences) with ordinality s(v, n))
 where d.lang = 'es' and d.level = 'A2' and d.topic = 'work' and d.expression = 'enseguida';
