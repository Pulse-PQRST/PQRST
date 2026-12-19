# docs/idiom-labels — 숙어 판정 기준 예시 50개

- [ ] (2026-12-19) [프롬프트] 사람이 판정한 `숙어`에는 비유적 구동사(give up, put off)와 굳은 기능어 표현(at least, of course)이 들어가는데, `extract_v3`의 `kind`는 구동사를 `phrase`로 분류한다. `kind` 정의를 판정 기준에 맞출지, 판정 라벨을 `phrase`/`idiom`으로 나눌지 — 기본값: 프롬프트는 고치지 않았다 / 이 셋을 few-shot이나 평가에 그대로 쓰면 `phrase`와 `idiom`이 섞인다
- [ ] (2026-12-19) [프롬프트] take care of(숙어)와 pay attention to(숙어 아님)는 같은 "동사 + 명사 + 전치사" 꼴인데 판정이 다르다. 맞출지 — 기본값: 판정한 그대로 둔다 / 경동사 구문 기준이 흔들린다
