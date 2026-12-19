# 숙어 판정 기준 예시 (en, 50개)

추출 프롬프트(`supabase/functions/_shared/prompts/extract_v3.ts`)가 단어와 숙어를 자주 헷갈려서, 사람이 직접 판정한 기준점이다. 2026-12-19에 50개를 판정하고 멈췄다.

- 라벨: `숙어` / `숙어 아님` / `애매함`. 예문 속 뜻으로 판정했다.
- 쓰는 법: few-shot 예시나 평가 셋으로 쓴다. `애매함`은 정답으로 쓰지 말고, 모델이 어느 쪽으로 답해도 틀리지 않은 것으로 본다.
- 프롬프트와 다른 점: `extract_v3`의 `kind`는 `word` / `phrase`(연어, 구동사) / `idiom`(뜻이 부분의 합이 아님) 세 가지다. 이 셋은 비유적 구동사(give up, put off)와 굳은 기능어 표현(at least, of course)도 `숙어`로 본다. 그래서 이 셋을 쓰려면 `kind` 정의를 고치거나 라벨을 나눠서 옮겨야 한다. `docs/questions/docs-idiom-labels.md` 참고.
- 이어서 판정할 때는 같은 형식으로 51번부터 덧붙이고, 아래 집계와 기준도 같이 고친다.

| # | 표현 | 예문 | 라벨 | 메모 |
|---|---|---|---|---|
| 1 | give up | She gave up smoking last year. | 숙어 | |
| 2 | make a decision | We need to make a decision today. | 애매함 | 재판정: make a mistake·make friends(숙어 아님)와 다르게 유지 |
| 3 | break the ice | He told a joke to break the ice. | 숙어 | |
| 4 | look after | Can you look after my cat this weekend? | 숙어 | |
| 5 | ice cream | Let's get some ice cream. | 숙어 아님 | 복합명사, 단어로 취급 |
| 6 | by the way | By the way, did you call your mom? | 숙어 | |
| 7 | take a shower | I usually take a shower in the morning. | 숙어 아님 | |
| 8 | spill the beans | Who spilled the beans about the party? | 숙어 | |
| 9 | run out of | We ran out of milk again. | 숙어 | |
| 10 | in charge of | She is in charge of the marketing team. | 숙어 | |
| 11 | pick up | Can you pick up that box from the floor? | 애매함 | 글자 그대로의 뜻 |
| 12 | take a look | Let me take a look at your essay. | 숙어 아님 | |
| 13 | heavy rain | Heavy rain is expected tonight. | 숙어 아님 | |
| 14 | at least | It will take at least two hours. | 숙어 | |
| 15 | kick the bucket | The old man finally kicked the bucket. | 숙어 | |
| 16 | turn on | Turn on the light, please. | 숙어 아님 | |
| 17 | a piece of cake | The exam was a piece of cake. | 숙어 | |
| 18 | depend on | It depends on the weather. | 숙어 아님 | |
| 19 | as soon as | Call me as soon as you arrive. | 숙어 | |
| 20 | make sense | That explanation makes sense. | 숙어 | |
| 21 | look up | Look it up in the dictionary. | 애매함 | |
| 22 | fast food | I try not to eat fast food. | 숙어 아님 | |
| 23 | get along with | I get along with my coworkers. | 숙어 | |
| 24 | on time | The train arrived on time. | 애매함 | |
| 25 | pay attention to | Please pay attention to the details. | 숙어 아님 | |
| 26 | strong coffee | I need a cup of strong coffee. | 숙어 아님 | |
| 27 | under the weather | I'm feeling a bit under the weather today. | 숙어 | |
| 28 | in front of | There's a car in front of the house. | 애매함 | |
| 29 | put off | Don't put off your homework until Sunday. | 숙어 | |
| 30 | take care of | I'll take care of the kids tonight. | 숙어 | |
| 31 | take part in | Over 200 students took part in the event. | 숙어 | |
| 32 | make a mistake | Everyone makes mistakes. | 숙어 아님 | |
| 33 | make up | He made up an excuse for being late. | 숙어 | |
| 34 | keep an eye on | Can you keep an eye on my bag? | 숙어 | |
| 35 | have a look | Can I have a look at your notes? | 숙어 아님 | 재판정: 애매함→숙어 아님 (take a look과 맞춤) |
| 36 | come up with | She came up with a great idea. | 숙어 | |
| 37 | get up | I get up at seven every day. | 애매함 | |
| 38 | look forward to | I'm looking forward to the trip. | 숙어 | |
| 39 | in fact | In fact, I've never been there. | 숙어 | |
| 40 | of course | Of course you can come. | 숙어 | |
| 41 | make friends | It's easy to make friends at school. | 숙어 아님 | |
| 42 | take place | The meeting will take place on Monday. | 숙어 | |
| 43 | break down | My car broke down on the highway. | 숙어 | |
| 44 | next to | She sat next to me. | 애매함 | 재판정: 숙어→애매함 (in front of와 맞춤) |
| 45 | at once | Come here at once! | 숙어 | 재판정: 애매함→숙어 (at least와 맞춤) |
| 46 | do the dishes | I'll do the dishes after dinner. | 숙어 | |
| 47 | fall in love | They fell in love in Paris. | 숙어 | |
| 48 | hold on | Hold on a second, I'll get my keys. | 숙어 | |
| 49 | a lot of | There were a lot of people at the concert. | 숙어 | |
| 50 | give a speech | He gave a speech at the wedding. | 숙어 아님 | |

## 집계 (50개)
숙어 30 / 숙어 아님 13 / 애매함 7 (재판정 반영)

## 지금까지 보이는 기준 (추정)
- 숙어: 부분의 뜻을 합쳐도 전체 뜻이 바로 안 나오는 것
  - 관용구: break the ice, spill the beans, kick the bucket, a piece of cake, under the weather, keep an eye on
  - 비유적 구동사: give up, look after, run out of, put off, get along with, come up with, make up, break down, hold on, look forward to
  - 동사를 예측하기 어려운 동사+명사: take place, take part in, take care of, do the dishes, fall in love, make sense
  - 굳어서 기능어처럼 쓰는 표현: by the way, at least, as soon as, in fact, of course, in charge of, a lot of, at once
- 숙어 아님: 부분의 합으로 뜻이 보이는 것
  - 복합명사: ice cream, fast food (단어로 취급)
  - 형용사+명사 연어: heavy rain, strong coffee
  - 뜻이 그대로 보이는 동사+전치사: depend on, turn on
  - 명사가 뜻을 다 가진 경동사: take a shower, take a look, have a look, pay attention to, make a mistake, make friends, give a speech
- 애매함: pick up(그대로의 뜻), look up, get up, make a decision, on time, in front of, next to

## 서로 엇갈리는 쌍 재판정
- [x] take a look vs have a look → 둘 다 숙어 아님
- [x] make a mistake·make friends(숙어 아님) vs make a decision(애매함) → 지금대로 유지
- [x] next to vs in front of → 둘 다 애매함
- [x] at least vs at once → 둘 다 숙어
- [ ] take care of(숙어) vs pay attention to(숙어 아님) → 재판정 전에 멈춤. 지금은 판정한 그대로 둔다
