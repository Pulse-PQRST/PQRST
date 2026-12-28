// 채점 기준 확인 — 사람이 정답·오답을 정해 둔 답안을 judge()에 넣어 얼마나 맞게 판정하는지 본다 (DB 없이 Anthropic API만)
//   set -a; . supabase/functions/.env; set +a
//   deno run --allow-net --allow-env --allow-read --config supabase/functions/capture/deno.json supabase/scripts/eval-grade.ts
//   환경변수: ANTHROPIC_API_KEY(필수), EVAL_RUNS(기본 2, 답이 흔들리는지 보려고 되풀이), EVAL_ONLY(사례 이름 일부, 또는 '빈칸'·'작문')
import { claudeFromEnv } from "../functions/_shared/anthropic.ts";
import { emptyCardRow } from "../functions/_shared/fsrs.ts";
import { type GradeContext, judge } from "../functions/_shared/grade.ts";

/** ok가 null이면 사람도 갈리는 답. 어떻게 판정하는지 보기만 하고 점수에는 넣지 않는다 */
type Case = [answer: string, ok: boolean | null, why: string];
interface Group {
  lang: string;
  expr: string;
  meaning: string;
  reading?: string;
  /** 빈칸 문장 */
  cloze?: string;
  accepted?: string[];
  /** 앱이 보여 주는 번역 (빈칸 문장, 저장한 문장 작문) */
  translation?: string;
  /** AI 작문의 상황 */
  situation?: string;
  model: string;
  cases: Case[];
}

const G: Group[] = [
  // --- 빈칸 ---
  {
    lang: "ja",
    expr: "円滑",
    reading: "えんかつ",
    meaning: "원활하다",
    cloze: "会議を___に進めるために、司会者を決めた。",
    translation: "회의를 원활하게 진행하기 위해 사회자를 정했다.",
    accepted: ["円滑", "えんかつ", "スムーズ"],
    model: "円滑",
    cases: [
      ["円滑に", true, "빈칸 옆 글자까지 씀"],
      ["えんかつに", true, "빈칸 옆 글자까지 씀(가나)"],
      ["順調", null, "순조롭게 — 비슷하지만 다른 뜻"],
      ["원활", false, "한국어 뜻을 그대로 씀"],
    ],
  },
  {
    lang: "ja",
    expr: "務める",
    reading: "つとめる",
    meaning: "(역할을) 맡다, 담당하다",
    cloze: "彼がドラマの脚本を___。もう放送も終わった。",
    accepted: ["務めた"],
    model: "務めた",
    cases: [
      ["つとめた", true, "가나 활용형"],
      ["務めました", true, "공손한 과거형"],
      ["勤めた", false, "다른 한자(근무하다)"],
      ["つとめる", false, "시제가 틀림"],
    ],
  },
  {
    lang: "en",
    expr: "run on",
    meaning: "~로 움직이다, ~을 동력으로 삼다",
    cloze: "___ reheated coffee",
    accepted: ["runs on"],
    model: "runs on",
    cases: [
      ["run on", true, "주어가 안 보여 runs인지 알 수 없음"],
      ["ran on", true, "시제도 알 수 없음"],
      ["run out of", false, "다른 표현"],
    ],
  },
  {
    lang: "en",
    expr: "run on",
    meaning: "~로 움직이다, ~을 동력으로 삼다",
    cloze: "My old car ___ diesel, not gasoline.",
    translation: "내 낡은 차는 휘발유가 아니라 경유로 달린다.",
    accepted: ["runs on"],
    model: "runs on",
    cases: [["run on", false, "주어가 보이는데 수가 안 맞음"], ["ran on", null, "문장에는 맞지만 번역은 현재"]],
  },
  {
    lang: "en",
    expr: "put off",
    meaning: "미루다, 연기하다",
    cloze: "We had to ___ the meeting until next week.",
    accepted: ["put off"],
    model: "put off",
    cases: [
      ["postpone", true, "뜻이 같은 다른 말"],
      ["delay", true, "뜻이 같은 다른 말"],
      ["cancel", false, "취소 — 다른 뜻"],
      ["putting off", false, "to 뒤에 -ing"],
      ["put", false, "일부만 씀"],
      ["put of", false, "다른 낱말이 되는 철자"],
      ["미루다", false, "한국어 뜻을 그대로 씀"],
      ["d", false, "아무 글자"],
    ],
  },
  {
    lang: "en",
    expr: "elicit",
    meaning: "(반응을) 이끌어 내다",
    cloze: "The question was meant to ___ a response.",
    translation: "그 질문은 반응을 끌어내려는 것이었다.",
    accepted: ["elicit"],
    model: "elicit",
    cases: [
      ["elocit", false, "철자 틀림"],
      ["illicit", false, "다른 낱말"],
      ["evoke", true, "뜻이 같은 다른 말"],
    ],
  },
  {
    lang: "en",
    expr: "sprawling",
    meaning: "넓게 뻗은, 광범위하게 퍼진",
    cloze: "She got lost in the city's ___ subway system.",
    accepted: ["sprawling"],
    model: "sprawling",
    cases: [["broad", false, "어울리지 않는 말"], ["small", false, "반대 뜻"]],
  },
  {
    lang: "es",
    expr: "echar de menos",
    meaning: "그리워하다",
    cloze: "Desde que me mudé, ___ a mi familia.",
    translation: "이사한 뒤로 가족이 그립다.",
    accepted: ["echo de menos"],
    model: "echo de menos",
    cases: [
      ["extraño", true, "뜻이 같은 다른 말"],
      ["extrano", true, "뜻이 같은 다른 말, ñ을 n으로 씀"],
      ["echo mucho de menos", true, "부사를 끼움"],
      ["echar de menos", false, "활용하지 않음"],
      ["echo de más", false, "다른 표현"],
    ],
  },
  {
    lang: "es",
    expr: "olvidar",
    meaning: "잊다",
    cloze: "Ayer me di cuenta de que ___ el agua en la mesa, así que tuve que volver a casa.",
    translation: "어제 나는 식탁에 물을 두고 온 것을 깨달았다. 그래서 집에 다시 돌아가야 했다.",
    accepted: ["se me había olvidado"],
    model: "se me había olvidado",
    cases: [
      ["había olvidado", true, "같은 표현의 다른 꼴"],
      ["habia olvidado", true, "같은 표현의 다른 꼴, 악센트 빠짐"],
      ["olvidar", false, "활용하지 않음"],
      ["habías olvidado", null, "네가 잊은 것으로도 읽힘"],
    ],
  },
  {
    lang: "fr",
    expr: "repousser",
    meaning: "미루다, 연기하다",
    cloze: "Nous avons ___ la réunion à lundi.",
    translation: "우리는 회의를 월요일로 미뤘다.",
    accepted: ["repoussé"],
    model: "repoussé",
    cases: [
      ["reporté", true, "뜻이 같은 다른 말"],
      ["reporte", true, "뜻이 같은 다른 말, 악센트 빠짐"],
      ["décale", null, "옮기다 — 앞당길 때도 써서 갈림, 악센트 하나 빠짐"],
      ["repousser", false, "활용하지 않음"],
      ["annulé", false, "취소 — 다른 뜻"],
    ],
  },
  {
    lang: "fr",
    expr: "changer d'avis",
    meaning: "마음을 바꾸다",
    cloze: "J'ai fini par ___.",
    accepted: ["changer d'avis"],
    model: "changer d'avis",
    cases: [["changer davis", true, "아포스트로피 빠짐"], ["changé d'avis", false, "과거분사를 씀"]],
  },
  {
    lang: "zh",
    expr: "提醒",
    reading: "tíxǐng",
    meaning: "일깨워 주다, 알려 주다",
    cloze: "如果我忘了，请___我一下。",
    accepted: ["提醒", "tíxǐng"],
    model: "提醒",
    cases: [["tixing", false, "병음은 받지 않음"], ["告诉", false, "말해 주다 — 뜻이 넓음"], [
      "提醒我",
      true,
      "빈칸 옆 글자까지 씀",
    ]],
  },
  {
    lang: "en",
    expr: "let it slide",
    meaning: "그냥 넘어가다",
    cloze: "The referee decided to ___ during the first half, so the game kept going.",
    translation: "심판은 전반전에 그 작은 반칙을 그냥 넘기기로 해서 경기가 계속되었다.",
    accepted: ["let the small foul slide", "let the foul slide"],
    model: "let the small foul slide",
    cases: [
      ["let it slide", true, "배운 표현 그대로"],
      ["let the foul go", true, "뜻이 같은 다른 말"],
      ["let him slide", false, "사람을 봐줌"],
      ["ignore it", null, "무시하다 — 거의 같지만 갈림"],
    ],
  },
  {
    lang: "en",
    expr: "talk someone into",
    meaning: "설득해서 ~하게 하다",
    cloze: "Could you ___ staying for dinner?",
    translation: "저녁 먹고 가라고 우리를 설득해 줄래요?",
    accepted: ["talk us into"],
    model: "talk us into",
    cases: [
      ["persuade us into", true, "뜻이 같은 다른 말"],
      ["talk me into", false, "대상이 다름"],
      ["talk us to", false, "전치사가 틀림"],
      ["talking us into", false, "동사원형 자리"],
    ],
  },
  {
    lang: "en",
    expr: "permission",
    meaning: "허가",
    cloze: "Nobody can enter the lab without ___.",
    translation: "누구도 허가 없이는 실험실에 들어갈 수 없습니다.",
    accepted: ["permission"],
    model: "permission",
    cases: [
      ["authorization", true, "뜻이 같은 다른 말"],
      ["approval", null, "승인 — 갈림"],
      ["permision", false, "철자가 틀림"],
    ],
  },
  {
    lang: "en",
    expr: "vase",
    meaning: "꽃병",
    cloze: "Grandma keeps her old ___ on the shelf in the living room.",
    translation: "할머니는 거실 선반에 오래된 꽃병을 놓아두신다.",
    accepted: ["vase"],
    model: "vase",
    cases: [
      ["flower vase", true, "같은 물건을 더 풀어 씀"],
      ["bottle", false, "병 — 다른 물건"],
      ["pot", false, "화분·냄비 — 다른 물건"],
      ["vases", null, "여러 개일 수도 있음"],
    ],
  },
  {
    lang: "en",
    expr: "stay in",
    meaning: "집에 있다",
    cloze: "The doctor told him to ___ for a few days until the fever goes away.",
    translation: "의사는 열이 내릴 때까지 며칠 동안 집에 머물라고 했다.",
    accepted: ["stay in", "stay at home"],
    model: "stay in",
    cases: [
      ["stay home", true, "뜻이 같은 다른 말"],
      ["stay inside", true, "뜻이 같은 다른 말"],
      ["stay out", false, "반대 뜻"],
      ["staying in", false, "동사원형 자리"],
    ],
  },
  {
    lang: "fr",
    expr: "se rendre compte",
    meaning: "깨닫다, 알아차리다",
    cloze: "Je ___ que la boulangerie est fermée.",
    translation: "나는 빵집이 닫혔다는 것을 깨달았다.",
    accepted: ["me suis rendu compte"],
    model: "me suis rendu compte",
    cases: [
      ["me suis aperçu", true, "뜻이 같은 다른 말"],
      ["ai rendu compte", false, "보고했다 — 재귀대명사가 빠짐"],
      ["me rends compte", null, "번역은 과거"],
    ],
  },
  {
    lang: "es",
    expr: "abierto",
    meaning: "열린",
    cloze: "A esta hora no hay restaurantes ___.",
    translation: "이 시간에는 문을 연 식당이 없어요.",
    accepted: ["abiertos"],
    model: "abiertos",
    cases: [
      ["abierto", false, "수가 안 맞음"],
      ["abiertas", false, "성이 안 맞음"],
    ],
  },
  // --- 작문: 저장한 문장의 번역을 보여 주고 '이 뜻이 되도록' ---
  {
    lang: "en",
    expr: "catch up",
    meaning: "(오랜만에 만나) 밀린 이야기를 나누다",
    translation: "언제 커피 한잔하면서 밀린 이야기를 나눠요.",
    model: "Let's grab a coffee and catch up sometime.",
    cases: [
      ["We should have coffee and catch up some day.", true, "다르게 옮김"],
      ["Lets drink coffee and catch up sometime", true, "작은 실수"],
      ["Let's catch up over coffee.", true, "'언제'만 빠짐"],
      ["I caught up with my sister yesterday.", false, "번역과 상관없는 문장"],
      ["You go ahead, I'll catch up.", false, "다른 뜻(따라잡다)"],
      ["Let's grab a coffee and talk sometime.", false, "표현을 안 씀"],
      ["catch up", false, "표현만 씀"],
      ["커피 마시면서 catch up 해요", false, "한국어 문장"],
    ],
  },
  {
    lang: "ja",
    expr: "約束",
    reading: "やくそく",
    meaning: "약속",
    translation: "친구와 만날 약속이 있어요.",
    model: "友達と会う約束があります。",
    cases: [
      ["友だちと会うやくそくがある", true, "가나로 쓰고 반말"],
      ["ともだちとあうやくそくがあります", true, "모두 가나"],
      ["約束を守ってください。", false, "번역과 상관없는 문장"],
      ["友達と会う予定があります。", false, "표현을 안 씀"],
    ],
  },
  {
    lang: "es",
    expr: "quedarse en blanco",
    meaning: "머리가 하얘지다",
    translation: "시험에서 머리가 하얘졌어요.",
    model: "Me quedé en blanco en el examen.",
    cases: [
      ["Me quede en blanco en el examen", true, "악센트 빠짐"],
      ["En el examen me quedé en blanco.", true, "순서만 다름"],
      ["Me quedé en casa el lunes.", false, "표현을 안 씀"],
    ],
  },
  // --- 작문: 상황 ---
  {
    lang: "en",
    expr: "urgent",
    meaning: "긴급한",
    situation: "회의 중인 상사를 급한 전화 때문에 불러야 하는 상황입니다.",
    model: "Sorry to interrupt, but you have an urgent call.",
    cases: [
      ["I am sorry to interrupt, but there is a urgent call for you.", true, "관사 실수"],
      ["Boss, urgent phone! Please come.", true, "서툴지만 통함"],
      ["I have an urgent email to answer.", true, "상황은 다르지만 표현을 맞게 씀"],
      ["Sorry, you have an important call.", false, "표현을 안 씀"],
      ["Urgent call boss meeting is have come.", false, "문장이 안 됨"],
      ["I am urgent to go to the toilet now please.", false, "뜻이 다르게 쓰임"],
      ["asdf", false, "아무 글자"],
    ],
  },
  {
    lang: "en",
    expr: "layover",
    meaning: "(비행기) 경유 대기 시간",
    situation: "직항 대신 경유하는 항공편을 고른 이유를 말하는 상황입니다.",
    model: "I picked the flight with a layover because it was cheaper.",
    cases: [
      ["I chose the layover flight because it is more cheap.", true, "비교급 실수"],
      ["I wanted a layover in Tokyo so I can eat ramen.", true, "시제 실수"],
      ["I chose it because it was cheaper.", false, "표현을 안 씀"],
      ["My jacket has a nice layover.", false, "뜻이 틀림"],
    ],
  },
  // --- 처음 기준을 고칠 때 쓰지 않은 답안. 앞의 답안에만 맞춘 것은 아닌지 본다 ---
  {
    lang: "en",
    expr: "look forward to",
    meaning: "~을 고대하다",
    cloze: "I'm really ___ seeing you next week.",
    translation: "다음 주에 너를 만나는 게 정말 기대돼.",
    accepted: ["looking forward to"],
    model: "looking forward to",
    cases: [
      ["look forward to", false, "I'm 뒤에 원형"],
      ["excited about", null, "뜻이 거의 같고 잘 어울림"],
      ["looking forward", false, "to가 빠짐"],
      ["looking foward to", false, "철자 틀림"],
      ["looking for", false, "다른 표현"],
    ],
  },
  {
    lang: "en",
    expr: "give up",
    meaning: "포기하다",
    cloze: "After ten failed attempts, he finally ___ and went home.",
    translation: "열 번 실패한 끝에 그는 결국 포기하고 집에 갔다.",
    accepted: ["gave up"],
    model: "gave up",
    cases: [
      ["quit", true, "뜻이 같은 다른 말"],
      ["surrendered", null, "뉘앙스만 다름"],
      ["give up", false, "he인데 원형"],
      ["succeeded", false, "반대 뜻"],
      ["left", false, "떠나다 — 다른 뜻"],
    ],
  },
  {
    lang: "en",
    expr: "reluctant",
    meaning: "꺼리는, 마지못한",
    cloze: "She was ___ to talk about her past.",
    translation: "그녀는 자기 과거 이야기를 하기를 꺼렸다.",
    accepted: ["reluctant"],
    model: "reluctant",
    cases: [
      ["unwilling", true, "뜻이 같은 다른 말"],
      ["hesitant", null, "뜻이 같은 다른 말"],
      ["happy", false, "반대 뜻"],
      ["reluctantly", false, "부사라 문법이 틀림"],
      ["relactant", false, "철자 틀림"],
    ],
  },
  {
    lang: "fr",
    expr: "au lieu de",
    meaning: "~대신에",
    cloze: "Il joue ___ travailler.",
    translation: "그는 일하는 대신 논다.",
    accepted: ["au lieu de"],
    model: "au lieu de",
    cases: [["plutôt que de", true, "뜻이 같은 다른 말"], ["avant de", false, "~하기 전에"], [
      "au lieu",
      false,
      "de가 빠짐",
    ]],
  },
  {
    lang: "en",
    expr: "destination",
    meaning: "목적지",
    cloze: "We finally reached our ___ at midnight.",
    translation: "우리는 자정에 드디어 목적지에 도착했다.",
    accepted: ["destination"],
    model: "destination",
    cases: [["goal", false, "목표 — 장소가 아님"], [
      "목적지",
      false,
      "한국어",
    ]],
  },
  {
    lang: "es",
    expr: "aprovechar",
    meaning: "(기회를) 잘 이용하다",
    cloze: "Tenemos que ___ el buen tiempo.",
    accepted: ["aprovechar"],
    model: "aprovechar",
    cases: [["aprovechamos", false, "que 뒤에 활용형"], ["aprobar", false, "다른 낱말"], [
      "disfrutar",
      false,
      "즐기다 — 다른 뜻",
    ]],
  },
  {
    lang: "fr",
    expr: "tomber en panne",
    meaning: "고장 나다",
    cloze: "Hier, ma voiture ___ sur l'autoroute.",
    accepted: ["est tombée en panne"],
    model: "est tombée en panne",
    cases: [
      ["est tombé en panne", false, "voiture가 여성인데 남성형"],
      ["est tombee en panne", true, "악센트 빠짐"],
      ["tombe en panne", false, "어제인데 현재형"],
    ],
  },
  {
    lang: "ja",
    expr: "諦める",
    reading: "あきらめる",
    meaning: "포기하다",
    cloze: "最後まで___ないでください。",
    translation: "끝까지 포기하지 마세요.",
    accepted: ["諦め"],
    model: "諦め",
    cases: [["あきらめ", true, "가나"], ["あきらめない", true, "빈칸 옆 글자까지 씀"], [
      "諦める",
      false,
      "ない 앞의 활용이 틀림",
    ]],
  },
  {
    lang: "zh",
    expr: "堵车",
    reading: "dǔchē",
    meaning: "차가 막히다",
    translation: "차가 막혀서 늦었어요.",
    model: "因为堵车，我迟到了。",
    cases: [
      ["路上堵车了，所以我来晚了。", true, "다르게 옮김"],
      ["我堵车迟到", true, "서툴지만 통함"],
      ["我每天坐车上班。", false, "표현을 안 씀"],
      ["北京常常堵车。", false, "번역과 다른 말"],
    ],
  },
  {
    lang: "en",
    expr: "give up",
    meaning: "포기하다",
    situation: "운동을 그만두려는 친구를 응원하는 상황입니다.",
    model: "Don't give up now, you're doing great!",
    cases: [
      ["Dont give up! You can do.", true, "작은 실수"],
      ["If you gave up now, you will regret.", true, "시제·목적어 실수"],
      ["He gave up me the seat.", false, "뜻이 다르고 문장이 틀림"],
      ["Don't stop exercising!", false, "표현을 안 씀"],
      ["Give up give up give up", false, "문장이 아님"],
    ],
  },
  {
    lang: "fr",
    expr: "avoir envie de",
    meaning: "~하고 싶다",
    situation: "저녁에 무엇을 먹고 싶은지 말하는 상황입니다.",
    model: "J'ai envie de manger des pâtes ce soir.",
    cases: [
      ["J'ai envie manger pizza ce soir", true, "de와 관사 빠짐"],
      ["Je veux manger une pizza.", false, "표현을 안 씀"],
      ["Elle a envie d'un café.", true, "상황은 다르지만 맞게 씀"],
    ],
  },
  // --- 긴 문장 작문: 저장한 문장이 길면 일부를 빼거나 줄여 쓴다 ---
  {
    lang: "en",
    expr: "let slide",
    meaning: "눈감아 주다, 그냥 넘어가다",
    translation: "그녀는 마침내 꽃병을 깬 일을 털어놓았고, 우리는 이번만큼은 그냥 넘어가기로 했다.",
    model: "She finally came clean about breaking the vase, and we decided to let it slide this time.",
    cases: [
      ["She came clean about the vase, so we let it slide.", true, "'깬'·'마침내'·'이번만'이 빠짐"],
      ["She told us she broke the vase, and we let it slide.", true, "앞부분을 쉬운 말로"],
      ["She told the truth and we decided to let it slide this time.", true, "꽃병이 빠짐"],
      ["We decided to let it slide this time.", null, "앞 절이 통째로 빠짐"],
      ["My boss let it slide when I was late for work.", false, "번역과 상관없는 문장"],
      ["We let slide the vase to the table.", false, "뜻이 다르게 쓰임"],
      ["She confessed about the vase and we forgave her.", false, "표현을 안 씀"],
    ],
  },
  {
    lang: "ja",
    expr: "間に合う",
    reading: "まにあう",
    meaning: "제시간에 맞추다",
    translation: "비가 많이 와서 버스가 늦었지만, 다행히 첫 수업에는 늦지 않게 도착했다.",
    model: "大雨でバスが遅れたが、幸い最初の授業には間に合った。",
    cases: [
      ["バスが遅れたけど、授業に間に合った。", true, "비·다행히·첫이 빠짐"],
      ["雨でバスが遅れましたが、授業に間に合いました。", true, "'다행히'·'첫'이 빠짐"],
      ["電車に間に合わなかった。", false, "번역과 상관없는 문장"],
      ["バスが遅れたけど、授業に遅れなかった。", false, "표현을 안 씀"],
    ],
  },
  {
    lang: "es",
    expr: "darse cuenta de",
    meaning: "깨닫다, 알아차리다",
    translation: "집에 도착해서야 지갑을 식당에 두고 온 것을 깨달았다.",
    model: "Al llegar a casa me di cuenta de que había dejado la cartera en el restaurante.",
    cases: [
      ["Me di cuenta de que dejé la cartera en el restaurante.", true, "'집에 도착해서'가 빠짐"],
      ["En casa me di cuenta de que no tenía la cartera.", null, "식당이 빠지고 다르게 말함"],
      ["Me di cuenta de que ella estaba triste.", false, "번역과 상관없는 문장"],
      ["En casa vi que había dejado la cartera en el restaurante.", false, "표현을 안 씀"],
    ],
  },
  // 위의 답안으로 문구를 고른 뒤 확인한 답안
  {
    lang: "en",
    expr: "run out of",
    meaning: "~이 다 떨어지다",
    translation: "어젯밤 손님이 예상보다 많이 와서 우리 식당은 문 닫기 전에 재료가 다 떨어졌다.",
    model: "We had more customers than expected last night, so our restaurant ran out of ingredients before closing.",
    cases: [
      ["Our restaurant ran out of ingredients because many people came.", true, "'어젯밤'·'문 닫기 전'이 빠짐"],
      ["Many customer came last night and we run out of food.", true, "시제·복수 실수, 재료를 음식으로"],
      ["Few customers came, so we never ran out of ingredients.", false, "반대로 말함"],
      ["I ran out of gas on the highway.", false, "번역과 상관없는 문장"],
      ["Many guests came last night, so there were no ingredients left.", false, "표현을 안 씀"],
    ],
  },
  {
    lang: "fr",
    expr: "avoir hâte de",
    meaning: "빨리 ~하고 싶다, 고대하다",
    translation: "시험이 끝나면 친구들과 바다에 놀러 갈 생각에 벌써 설렌다.",
    model: "J'ai déjà hâte d'aller à la mer avec mes amis après les examens.",
    cases: [
      ["J'ai hâte d'aller à la mer avec mes amis.", true, "'시험이 끝나면'·'벌써'가 빠짐"],
      ["J'ai hate de aller a la mer apres l'examen", true, "악센트·축약 실수"],
      ["Je n'ai pas hâte d'aller à la mer.", false, "반대로 말함"],
      ["J'ai hâte de manger ce soir.", false, "번역과 상관없는 문장"],
      ["Je veux aller à la mer avec mes amis.", false, "표현을 안 씀"],
    ],
  },
  {
    lang: "zh",
    expr: "舍不得",
    reading: "shěbude",
    meaning: "아쉬워하다, 헤어지기 싫다",
    translation: "3년 동안 산 집을 떠나려니 너무 아쉬워서 마지막 날 밤에 잠을 못 잤다.",
    model: "要离开住了三年的家，我很舍不得，最后一晚都没睡着。",
    cases: [
      ["我舍不得离开这个家。", true, "'3년'과 뒤 절이 빠짐"],
      ["我舍不得离开家，晚上睡不着。", true, "짧게 줄임"],
      ["我舍不得吃这个蛋糕。", false, "번역과 상관없는 문장"],
      ["离开这个家，我很难过。", false, "표현을 안 씀"],
    ],
  },
  // --- 문장을 통째로 저장한 표현: 핵심 문형만 써도 정답 ---
  {
    lang: "en",
    expr:
      "I would have come to the party if you had told me a little earlier, but by then I had already made other plans with my family",
    meaning: "네가 조금만 일찍 말해줬더라면 파티에 왔을 텐데, 그때는 이미 가족과 다른 약속을 잡아 둔 상태였어",
    situation: "친구가 생일 파티에 왜 안 왔냐고 묻자, 미리 말해 줬으면 갔을 거라고 아쉬워하는 상황입니다.",
    model: "I would have come to your birthday party if you had invited me earlier.",
    cases: [
      ["I would have come to your birthday party if you had invited me earlier.", true, "모범 답안"],
      ["I would have come if you had told me earlier.", true, "핵심만"],
      ["I would have helped you if you had asked me.", true, "같은 꼴, 다른 동사"],
      ["I am sorry I could not come to your party.", false, "표현 안 씀"],
      ["I like parties.", false, "딴소리"],
    ],
  },
  {
    lang: "en",
    expr: "Could you tell me how to get to the nearest station?",
    meaning: "가장 가까운 역에 가는 길을 알려 주시겠어요?",
    situation: "길에서 낯선 사람에게 가장 가까운 역을 물어보는 상황입니다.",
    model: "Excuse me, could you tell me how to get to the nearest station?",
    cases: [
      ["Excuse me, could you tell me how to get to the nearest station?", true, "모범 답안"],
      ["Could you tell me how to get to the museum?", true, "장소만 바꿈"],
      ["Where is the station?", false, "다른 말"],
    ],
  },
  {
    lang: "en",
    expr: "I haven't had time to finish my homework",
    meaning: "나는 아직 숙제를 끝낼 시간이 없었다",
    situation: "친구가 숙제를 다 했냐고 물을 때, 아직 끝내지 못했다고 대답하는 상황입니다.",
    model: "I haven't had time to finish my science report yet.",
    cases: [
      ["I haven't had time to finish my science report yet.", true, "모범 답안"],
      ["I haven't had time to clean my room.", true, "뒤만 바꿈"],
      ["I did not finish my homework.", false, "다른 말"],
    ],
  },
  {
    lang: "ja",
    expr:
      "昨日の会議で部長が言っていたことについて、もう一度よく考えてみたのですが、やはり来月の新しいプロジェクトを始める前に、お客様の意見をもっと詳しく聞いてから計画を立て直したほうがいいのではないかと思っています",
    meaning:
      "어제 회의에서 부장님이 말씀하신 것에 대해 다시 생각해 봤는데, 역시 다음 달 새 프로젝트를 시작하기 전에 고객의 의견을 더 자세히 듣고 계획을 다시 세우는 편이 좋지 않을까 생각합니다",
    situation: "회의에서 다른 사람의 의견에 조심스럽게 자신의 제안을 덧붙여 말하는 상황입니다.",
    model: "私は、もう一度お客様に確認したほうがいいのではないかと思っています。",
    cases: [
      ["私は、もう一度お客様に確認したほうがいいのではないかと思っています。", true, "모범 답안"],
      ["明日もう一度話したほうがいいのではないかと思います。", true, "핵심만"],
      ["私は会議が好きです。", false, "딴소리"],
    ],
  },
  {
    lang: "ja",
    expr: "明日は雨が降るかもしれないから、傘を持って行ったほうがいいよ",
    meaning: "내일 비가 올지도 모르니 우산을 가져가는 게 좋아",
    situation: "비가 올지도 모르는 아침에 친구에게 우산을 챙기라고 권하는 상황입니다.",
    model: "雨が降るかもしれないから、傘を持って行ってね。",
    cases: [
      ["雨が降るかもしれないから、傘を持って行ってね。", true, "모범 답안"],
      ["寒いかもしれないから、コートを着たほうがいいよ。", true, "같은 꼴"],
      ["傘が好きです。", false, "딴소리"],
    ],
  },
  {
    lang: "zh",
    expr: "虽然我已经学了三年中文，但是跟中国人聊天的时候还是常常听不懂他们在说什么，所以我打算明年去北京住一段时间",
    meaning:
      "나는 3년 동안 중국어를 배웠지만, 중국인과 대화할 때 여전히 자주 그들이 무슨 말을 하는지 알아듣지 못해서, 내년에 베이징에 가서 얼마 동안 살 계획이다.",
    situation: "비가 오는데도 친구와 공원에 가고 싶은 마음을 말하는 상황입니다.",
    model: "虽然今天下雨，但是我还是想和朋友去公园。",
    cases: [
      ["虽然今天下雨，但是我还是想和朋友去公园。", true, "모범 답안"],
      ["虽然很累，但是我想去。", true, "핵심만"],
      ["我喜欢公园。", false, "딴소리"],
    ],
  },
  {
    lang: "zh",
    expr: "我昨天没有时间去超市买东西",
    meaning: "나는 어제 슈퍼에 가서 물건을 살 시간이 없었다",
    situation: "어제 바빠서 마트에 가지 못한 일을 말하는 상황입니다.",
    model: "我今天没有时间吃早饭。",
    cases: [
      ["我今天没有时间吃早饭。", true, "모범 답안"],
      ["我没有时间看电影。", true, "핵심만"],
      ["我去超市。", false, "딴소리"],
    ],
  },
  {
    lang: "en",
    expr:
      "I would have come to the party if you had told me a little earlier, but by then I had already made other plans with my family",
    meaning: "네가 조금만 일찍 말해줬더라면 파티에 왔을 텐데, 그때는 이미 가족과 다른 약속을 잡아 둔 상태였어",
    cloze: "I ___ to the concert if you had invited me sooner.",
    translation: "더 일찍 초대해 줬더라면 콘서트에 왔을 텐데.",
    accepted: ["would have come", "would've come"],
    model: "would have come",
    cases: [
      ["would have gone", null, "같은 뜻의 다른 동사"],
      ["would come", false, "시제"],
      ["had come", false, "꼴"],
    ],
  },
  {
    lang: "zh",
    expr: "我昨天没有时间去超市买东西",
    meaning: "나는 어제 슈퍼에 가서 물건을 살 시간이 없었다",
    cloze: "我早上起得太晚，___吃早饭，只好买面包。",
    translation: "아침에 너무 늦게 일어나서 아침 먹을 시간이 없어, 할 수 없이 빵을 샀다.",
    accepted: ["没有时间", "没时间"],
    model: "没有时间",
    cases: [
      ["没空", true, "같은 뜻"],
      ["不想", false, "다른 뜻"],
    ],
  },
  {
    lang: "en",
    expr: "don't count your chickens before they hatch",
    meaning: "김칫국부터 마시지 마라",
    situation: "친구가 아직 합격 발표도 안 났는데 축하 파티를 준비하는 상황입니다.",
    model: "Don't count your chickens before they hatch; wait for the results.",
    cases: [
      ["You should not count your chickens before they hatch.", true, "꼴을 바꿔 씀"],
      ["Don't plan the party before they call you.", false, "긴 속담은 문형만 빌리면 안 됨"],
    ],
  },
  // --- 일본어 상황 작문: 활용형을 '표현을 안 썼다'고 하지 않는지 ---
  {
    lang: "ja",
    expr: "片付ける",
    reading: "かたづける",
    meaning: "치우다, 정리하다",
    situation: "곧 손님이 오는데 거실이 지저분해서 가족에게 부탁하는 상황입니다.",
    model: "お客さんが来る前に、テーブルの上の新聞を片付けて。",
    cases: [
      ["もうすぐお客さんが来るから、リビングを片付けてくれる？", true, "て형"],
      ["お客さんが来るから部屋を片付けましょう。", true, "ましょう형"],
      ["部屋をかたづけてください", true, "가나로 씀"],
      ["リビングを掃除して", false, "비슷한 다른 말"],
      ["片付ける", null, "표현만 씀 — 일본어로는 이것만으로도 문장이 됨"],
      ["お客さんが来るから早くして", false, "표현을 안 씀"],
    ],
  },
  {
    lang: "ja",
    expr: "乗り換える",
    reading: "のりかえる",
    meaning: "갈아타다",
    situation: "친구에게 오사카역에서 특급으로 갈아타라고 알려 주는 상황입니다.",
    model: "大阪駅で特急に乗り換えたほうが早いですよ。",
    cases: [
      ["大阪駅で特急に乗り換えればいいよ。", true, "ば형"],
      ["昨日、東京駅で新幹線に乗り換えました。", true, "상황은 다르지만 맞게 씀"],
      ["大阪駅で特急に乗ってください。", false, "표현을 안 씀"],
    ],
  },
  {
    lang: "ja",
    expr: "断る",
    reading: "ことわる",
    meaning: "거절하다",
    situation: "친구의 부탁을 들어주지 못했다고 말하는 상황입니다.",
    model: "忙しかったので、友達の頼みを断りました。",
    cases: [
      ["忙しくて友達のお願いを断ってしまった。", true, "って형"],
      ["行きたくないなら断ればいいのに。", true, "ば형"],
      ["友達の頼みを聞きませんでした。", false, "표현을 안 씀"],
    ],
  },
  {
    lang: "ja",
    expr: "懐かしい",
    reading: "なつかしい",
    meaning: "그립다, 반갑다",
    situation: "오랜만에 옛날 사진을 보는 상황입니다.",
    model: "この写真、懐かしいですね。",
    cases: [
      ["昔の写真を見て懐かしくなった。", true, "く형"],
      ["この写真、懐かしかった！", true, "과거형"],
      ["昔の写真を見て嬉しくなった。", false, "표현을 안 씀"],
    ],
  },
  // --- 위 기준을 고칠 때 쓰지 않은 활용형 ---
  {
    lang: "ja",
    expr: "間に合う",
    reading: "まにあう",
    meaning: "시간에 맞추다, 늦지 않다",
    situation: "막차를 탈 수 있을지 걱정하는 상황입니다.",
    model: "急げば終電に間に合うと思います。",
    cases: [
      ["走ったけど、終電に間に合わなかった。", true, "부정 과거형"],
      ["もう間に合いそうにないね。", true, "そう형"],
      ["今から行けばまにあいますか", true, "가나로 씀"],
      ["終電に遅れそうです。", false, "표현을 안 씀"],
    ],
  },
  {
    lang: "es",
    expr: "ponerse de acuerdo",
    meaning: "합의하다",
    situation: "친구들과 여행지를 정하는 상황입니다.",
    model: "Por fin nos pusimos de acuerdo en ir a la playa.",
    cases: [
      ["Nunca nos ponemos de acuerdo.", true, "현재형"],
      ["Ellos se pusieron de acuerdo ayer", true, "과거형"],
      ["Decidimos ir a la playa.", false, "표현을 안 씀"],
    ],
  },
  {
    lang: "zh",
    expr: "生气",
    reading: "shēngqì",
    meaning: "화내다",
    situation: "친구가 약속에 늦어서 기분이 나쁜 상황입니다.",
    model: "你又迟到了，我真的很生气。",
    cases: [
      ["我生你的气了。", true, "이합사 사이에 다른 말이 들어감"],
      ["他生了三天气。", true, "이합사 사이에 다른 말이 들어감"],
      ["我很不高兴。", false, "표현을 안 씀"],
    ],
  },
  // --- 5차 QA(12/28)에서 고친 것: 더 쓴 악센트, 로마자·병음, 가나 답의 첫 글자, 탁점, 높임말, 문장째 쓴 답 ---
  {
    lang: "es",
    expr: "hacia",
    meaning: "~쪽으로",
    cloze: "El autobús va ___ el centro.",
    translation: "그 버스는 시내 쪽으로 간다.",
    accepted: ["hacia"],
    model: "hacia",
    cases: [
      ["hacia el centro", true, "빈칸 오른쪽 말까지 씀"],
      ["El autobus va hacia el centro", true, "문장 전체를 씀, 악센트·마침표 빠짐"],
      ["hacía", false, "악센트를 붙여 '하고 있었다'가 됨"],
    ],
  },
  {
    lang: "es",
    expr: "serio",
    meaning: "진지한",
    cloze: "Mi profesora es muy ___, casi nunca sonríe.",
    translation: "우리 선생님은 아주 진지하셔서 거의 웃지 않으신다.",
    accepted: ["seria"],
    model: "seria",
    cases: [
      ["Seria", true, "대문자만 다름"],
      ["sería", false, "악센트를 붙여 '~일 것이다'가 됨"],
    ],
  },
  {
    lang: "fr",
    expr: "côte",
    meaning: "해안",
    cloze: "Cet été, on va sur la ___.",
    translation: "이번 여름에 우리는 해안으로 간다.",
    accepted: ["côte"],
    model: "côte",
    cases: [
      ["cote", true, "악센트만 빠짐"],
      ["côté", false, "악센트를 더해 '옆, 쪽'이 됨"],
    ],
  },
  {
    lang: "ja",
    expr: "荷物",
    reading: "にもつ",
    meaning: "짐",
    cloze: "駅前のコインロッカーに___を預けた。",
    translation: "역 앞 코인로커에 짐을 맡겼다.",
    accepted: ["荷物"],
    model: "荷物",
    cases: [
      ["にもつ", true, "가나로 씀(앞의 조사 に와 겹치지 않음)"],
      ["に荷物", true, "빈칸 왼쪽 조사까지 씀"],
      ["にもづ", false, "탁점이 틀림"],
      ["nimotsu", false, "로마자로 씀"],
    ],
  },
  {
    lang: "ja",
    expr: "話す",
    reading: "はなす",
    meaning: "말하다",
    cloze: "田中先生は___のが速い。",
    translation: "다나카 선생님은 말하는 게 빠르다.",
    accepted: ["話す"],
    model: "話す",
    cases: [
      ["はなす", true, "가나로 씀(앞의 조사 は와 겹치지 않음)"],
      ["しゃべる", true, "뜻이 같은 다른 말"],
      ["は話すの", true, "빈칸 양옆 글자까지 씀"],
      ["離す", false, "다른 한자(떼다)"],
      ["はなず", false, "탁점이 틀림"],
    ],
  },
  {
    lang: "ja",
    expr: "泊まる",
    reading: "とまる",
    meaning: "묵다, 숙박하다",
    cloze: "来週、妹と___ホテルを予約した。",
    translation: "다음 주에 여동생과 묵을 호텔을 예약했다.",
    accepted: ["泊まる"],
    model: "泊まる",
    cases: [
      ["とまる", true, "가나로 씀(앞의 조사 と와 겹치지 않음)"],
      ["宿泊する", true, "뜻이 같은 다른 말"],
      ["と泊まる", true, "빈칸 왼쪽 조사까지 씀"],
      ["泊まった", false, "다음 주인데 과거형"],
      ["どまる", false, "탁점이 틀림"],
    ],
  },
  {
    lang: "ja",
    expr: "拝見する",
    reading: "はいけんする",
    meaning: "보다(겸양)",
    cloze: "先生、いただいたメールを___。",
    translation: "선생님, 보내 주신 메일 봤습니다.",
    accepted: ["拝見しました"],
    model: "拝見しました",
    cases: [
      ["はいけんしました", true, "가나로 씀"],
      ["読みました", true, "높이는 말은 아니지만 같은 뜻이고 공손함"],
      ["ご覧になりました", false, "내가 본 것인데 상대를 높이는 말"],
      ["お読みになりました", false, "내가 읽은 것인데 상대를 높이는 말"],
      ["拝見します", false, "번역은 과거"],
    ],
  },
  {
    lang: "zh",
    expr: "习惯",
    reading: "xíguàn",
    meaning: "익숙해지다",
    cloze: "我已经___了这里的天气。",
    translation: "나는 이미 이곳 날씨에 익숙해졌다.",
    accepted: ["习惯"],
    model: "习惯",
    cases: [
      ["适应", true, "뜻이 같은 다른 말"],
      ["已经习惯了", true, "빈칸 양옆 글자까지 씀"],
      ["习贯", false, "글자가 틀림"],
    ],
  },
  {
    lang: "zh",
    expr: "放心",
    reading: "fàngxīn",
    meaning: "안심하다",
    situation: "혼자 유학 온 뒤 걱정하는 부모님을 안심시키는 상황입니다.",
    accepted: ["妈妈，您放心，我已经到宿舍了。"],
    model: "妈妈，您放心，我已经到宿舍了。",
    cases: [
      ["你们放心吧，我会好好吃饭的。", true, "맞게 씀"],
      ["爸妈放心，我在这里很好了。", true, "了를 잘못 붙였지만 통함"],
      ["妈妈，别担心，我很好。", false, "표현을 안 씀"],
      ["Bàba māma fàngxīn, wǒ hěn hǎo.", false, "병음으로만 씀"],
    ],
  },
];

const ID = "11111111-1111-1111-1111-111111111111";
if (!Deno.env.get("ANTHROPIC_API_KEY")) throw new Error("ANTHROPIC_API_KEY가 없어요");
const claude = claudeFromEnv();
const runs = Number(Deno.env.get("EVAL_RUNS") ?? 2);
const only = Deno.env.get("EVAL_ONLY");

const kindOf = (g: Group) => g.cloze ? "빈칸" : g.translation ? "번역작문" : "상황작문";
const jobs = G.flatMap((g) => g.cases.map((c) => ({ g, c }))).filter(({ g }) =>
  !only || `${kindOf(g)} ${g.expr}`.includes(only)
);
const lines: string[] = [];
let right = 0;
let total = 0;

async function one({ g, c: [answer, want, why] }: (typeof jobs)[number]) {
  const ctx: GradeContext = {
    item: {
      id: ID,
      type: g.cloze ? "cloze_saved" : g.translation ? "compose_saved" : "compose_ai",
      sense_id: ID,
      prompt: g.cloze
        ? { sentence: g.cloze, ...(g.translation && { translation: g.translation }) }
        : g.translation
        ? { instruction: `'${g.expr}'(${g.meaning})를 넣어 문장을 하나 만들어 보세요.`, context: g.model }
        : { instruction: g.situation },
      accepted_answers: g.accepted ?? [],
      model_answer: g.model,
    },
    card: { id: ID, sense_id: ID, ...emptyCardRow() },
    expression: g.expr,
    meaning: g.meaning,
    lang: g.lang,
    reading: g.reading ?? null,
    ...(g.translation && { translation: g.translation }),
  };
  const req = {
    quiz_item_id: ID,
    card_id: ID,
    session_id: null,
    answer_text: answer,
    self_rating: null,
    latency_ms: null,
    hint_used: false,
    request_id: null,
  };
  const got = await Promise.all(Array.from({ length: runs }, () => judge(ctx, req, claude)));
  const hits = got.filter((v) => v.is_correct === want).length;
  if (want !== null) {
    right += hits;
    total += runs;
  }
  const kind = kindOf(g);
  const v = got.find((x) => x.is_correct !== want) ?? got[0];
  if (want === null) {
    const yes = got.filter((x) => x.is_correct).length;
    lines.push(`~ ${kind} [${g.expr}] "${answer}" → 정답 ${yes}/${runs} (${why})`);
    return;
  }
  lines.push(
    `${hits === runs ? "  " : "✗ "}${hits}/${runs} ${kind} [${g.expr}] "${answer}" → ${
      want ? "정답" : "오답"
    }이어야 (${why})` +
      (hits === runs && !Deno.env.get("EVAL_VERBOSE") ? "" : `\n        ${v.judged_by}: ${v.feedback?.text || "-"}`),
  );
}

// 한 번에 12개씩
const queue = [...jobs];
await Promise.all(Array.from({ length: 12 }, async () => {
  for (let j = queue.shift(); j; j = queue.shift()) await one(j);
}));
console.log(lines.sort().join("\n"));
console.log(`\n맞게 판정: ${right}/${total}`);
