import assert from 'node:assert/strict';
import { test } from 'node:test';

import { answerWithReading, bareExpression, dots, findExpression, flashcardSentence, formIn, joinTranslations, keepKatakana, keepTogether, oneSpace, sameText, searchRank, sentenceWith, shownForm, shownReading, softBreaks, typingRank } from './text-match.ts';

test('sentenceWith: one sentence, the picked context first, a whole word before a part', () => {
  const raw = 'I ate at a great place. We eat late. Never give up. Give up now.';
  assert.equal(sentenceWith('eat', [], raw), 'We eat late.');
  assert.equal(sentenceWith('give up', ['Never give up.', null], raw), 'Never give up.');
  assert.equal(sentenceWith('grea', [], raw), 'I ate at a great place.');
  assert.equal(sentenceWith('bye', [], raw), null);
  assert.equal(sentenceWith('bye', [], null), null);
  assert.equal(sentenceWith('本', [], '日本に行く。この本を買った。'), '日本に行く。');
});

test('findExpression: whole word first, curly apostrophe matches, else part of a word', () => {
  assert.equal(findExpression("Le bateau est sur l'eau.", 'eau'), 20);
  assert.equal(findExpression('Dans un an, je pars.', 'AN'), 8);
  assert.equal(findExpression('Il a changé d’avis.', "d'avis"), 12);
  assert.equal(findExpression('decided to put\noff the vote', 'put off'), 11);
  assert.equal(findExpression('Two cats.', 'cat'), 4);
  assert.equal(findExpression('昨日映画を見た。', '映画'), 2);
  assert.equal(findExpression('Hello.', 'bye'), -1);
  assert.equal(findExpression('Hello.', ''), -1);
});

test('formIn: the form used in the sentence, from the blank made of the same sentence', () => {
  const s = 'Siempre duermo ocho horas.';
  assert.equal(formIn(s, [{ model_answer: 'dormí', blank: '___ mal.' }, { model_answer: 'duermo', blank: 'Siempre ___ ocho horas.' }]), 'duermo');
  // 문장을 고쳤으면 옛 문제의 정답을 쓰지 않는다
  assert.equal(formIn('Duermo poco.', [{ model_answer: 'duermo', blank: 'Siempre ___ ocho horas.' }]), null);
  assert.equal(formIn('It costs $& now.', [{ model_answer: '$&', blank: 'It costs ___ now.' }]), '$&');
  assert.equal(formIn(s, [{ model_answer: null, blank: null }]), null);
  assert.equal(formIn(s, undefined), null);
  assert.equal(formIn(null, []), null);
});

test('shownForm: without a blank, the form extracted from the same capture', () => {
  const candidates = [{ expression: 'came clean', base_form: 'come clean' }, { expression: 'vase', base_form: null }];
  const x = { sentence: 'She came clean.', quiz_items: [], captures: { candidates } };
  assert.equal(shownForm(x, 'come clean'), 'came clean');
  assert.equal(shownForm(x, 'Come clean'), 'came clean');
  assert.equal(shownForm({ ...x, quiz_items: [{ model_answer: 'She', blank: '___ came clean.' }] }, 'come clean'), 'She');
  // 그 글의 다른 문장이거나 글이 없으면 표현 그대로
  assert.equal(shownForm({ ...x, sentence: 'Come on.' }, 'come clean'), 'come clean');
  assert.equal(shownForm({ ...x, captures: null }, 'come clean'), 'come clean');
  // 원문은 둥근 아포스트로피, 추출한 표현은 곧은 것
  const fr = [{ expression: "m'en suis rendu compte", base_form: 'se rendre compte' }];
  assert.equal(shownForm({ sentence: 'Je m’en suis rendu compte.', quiz_items: [], captures: { candidates: fr } }, 'se rendre compte'), "m'en suis rendu compte");
});

test('shownForm: saved again in another form, else the form first saved', () => {
  const again = [{ expression: "s'est moqué de", base_form: 'se moquer de' }];
  const x = { sentence: 'Il s’est moqué de son frère.', quiz_items: [], captures: { candidates: again } };
  assert.equal(shownForm(x, 'se moquer de', "s'est moquée de"), "s'est moqué de");
  const first = { sentence: 'Elle s’est moquée de moi.', quiz_items: [], captures: null };
  assert.equal(shownForm(first, 'se moquer de', "s'est moquée de"), "s'est moquée de");
});

test('shownReading: hides a reading that repeats the word', () => {
  assert.equal(shownReading('うるさい', 'うるさい'), null);
  assert.equal(shownReading('おみやげ', 'お土産'), 'おみやげ');
  assert.equal(shownReading(null, 'x'), null);
  assert.equal(shownReading('しゃわーをあびる', 'シャワーを浴びる'), 'シャワーをあびる');
  assert.equal(shownReading('じゅぎょうをさぼる', '授業をサボる'), 'じゅぎょうをサボる');
  assert.equal(shownReading('ふせいアクセス', '不正アクセス'), 'ふせいアクセス');
  assert.equal(shownReading('てれびをつける', 'テレビをつける'), null);
  assert.equal(shownReading('いっかげつ', '一ヶ月'), 'いっかげつ');
  assert.equal(keepKatakana('シャワーを浴びて (しゃわーをあびて)', 'シャワーを浴びる'), 'シャワーを浴びて (シャワーをあびて)');
});

test('answerWithReading: 활용한 정답은 한자 줄기가 같을 때만 읽는 법을 붙인다', () => {
  const show = (answer: string, expression: string, reading: string | null) => answerWithReading(answer, { expression, reading });
  assert.equal(show('会議', '会議', 'かいぎ'), '会議 (かいぎ)');
  assert.equal(show('片付けて', '片付ける', 'かたづける'), '片付けて (かたづけて)');
  assert.equal(show('乗り換えて', '乗り換える', 'のりかえる'), '乗り換えて (のりかえて)');
  assert.equal(show('予約した', '予約する', 'よやくする'), '予約した (よやくした)');
  assert.equal(show('来た', '来る', 'くる'), '来た');
  assert.equal(show('出来た', '出来る', 'できる'), '出来た (できた)');
  assert.equal(show('良かった', '良い', 'いい'), '良かった');
  assert.equal(show('良かった', '良い', 'よい'), '良かった (よかった)');
  assert.equal(show('シャワーを浴びて', 'シャワーを浴びる', 'しゃわーをあびる'), 'シャワーを浴びて (シャワーをあびて)');
  assert.equal(show('サボって', 'サボる', 'さぼる'), 'サボって');
  assert.equal(show('かたづけて', '片付ける', 'かたづける'), 'かたづけて');
  assert.equal(show('会議中', '会議', 'かいぎ'), '会議中');
  assert.equal(show('うるさい', 'うるさい', 'うるさい'), 'うるさい');
  assert.equal(show('加班了', '加班', 'jiābān'), '加班了');
  assert.equal(show('加班', '加班', 'jiābān'), '加班 (jiābān)');
  assert.equal(show('eau', 'eau', null), 'eau');
});

test('searchRank: the same word first, then a word that starts with it, then the rest', () => {
  assert.equal(searchRank('so', 'So'), 0);
  assert.equal(searchRank('e-mail', 'email'), 0);
  assert.equal(searchRank('solve', 'so'), 1);
  assert.equal(searchRank('give someone a heads up', 'so'), 2);
  assert.equal(searchRank('up', 'so'), null);
});

test('typingRank: every step of typing a word finds it', () => {
  const steps: [string, string[]][] = [
    ['먹다', ['ㅁ', '머', '먹', '먹ㄷ', '먹다']],
    ['가구', ['ㄱ', '가', '각', '가구']],
    ['샤워하다', ['샤', '샹', '샤우', '샤워', '샤웧', '샤워하', '샤워핟']],
    ['닭고기', ['다', '달', '닭', '닭ㄱ', '닭고', '닭곡']],
    ['저녁 식사', ['저녁ㅅ', '저녁 ㅅ', '저녁 식']],
  ];
  for (const [word, typed] of steps) for (const q of typed) assert.equal(typingRank(word, q), 1, `${word} ${q}`);
  assert.equal(typingRank('맛있게 먹다', '먹ㄷ'), 2);
  assert.equal(typingRank('たべる', 'たb'), 1);
  // 일본어를 로마자로 칠 때 첫 자음
  for (const [word, q] of [['たべる', 't'], ['つくえ', 'ts'], ['しゃわー', 'sh'], ['シャワー', 's'], ['きょう', 'ky'], ['じかん', 'j']]) assert.equal(typingRank(word, q), 1, `${word} ${q}`);
  assert.equal(typingRank('たべる', 'k'), null);
  assert.equal(typingRank('たべる', 'tv'), null);
  assert.equal(typingRank('いたい', 't'), null);
  // 병음 키보드에서는 ü를 v로 친다
  for (const [word, q] of [['lǚyóu', 'lv'], ['lǚyóu', 'lv you'], ['nǚ ér', 'nver'], ['shōushìlǜ', 'shou shi lv']]) assert.equal(typingRank(word, q), 1, `${word} ${q}`);
  assert.equal(typingRank('먹다', '먹ㄴ'), null);
  assert.equal(typingRank('마시다', '먹'), null);
  assert.equal(typingRank('が', 'か'), null);
  assert.equal(typingRank('eat', ''), null);
});

test('searchRank: marks around the word do not matter', () => {
  assert.equal(searchRank('qué tal', '¿Qué tal?'), 0);
  assert.equal(searchRank('¡Vamos!', 'vamos'), 0);
  assert.equal(searchRank('～てから', '〜てから'), 0);
  assert.equal(searchRank('「てから」', 'てから'), 0);
  assert.equal(searchRank('(말·일을) 방해하다, 끊다', '말 일을 방해하다'), 1);
});

test('searchRank: accents, hyphens and spacing typed another way still find the expression', () => {
  const searchHit = (text: string | null, query: string) => searchRank(text, query) !== null;
  assert.equal(searchHit('faire demi-tour', 'demi tour'), true);
  assert.equal(searchHit('éclater', 'eclater'), true);
  assert.equal(searchHit('eclater', 'Éclater'), true);
  assert.equal(searchHit("changer d'avis", 'd’avis'), true);
  assert.equal(searchHit('e-mail', 'email'), true);
  assert.equal(searchHit('nǐ hǎo', 'nihao'), true);
  assert.equal(searchHit('かいぎ', 'かいぎ'), true);
  assert.equal(searchHit("can't even", 'cant even'), true);
  assert.equal(searchHit("what's up", 'What’s up?'), true);
  assert.equal(searchHit("l'eau", 'eau'), true);
  assert.equal(searchHit('5 p.m.', '5 pm'), true);
  assert.equal(searchHit('겨우, 간신히', '겨우 간신히'), true);
  assert.equal(searchHit('cœur', 'coeur'), true);
  assert.equal(searchHit('ギターをひく', 'ぎたーをひく'), true);
  assert.equal(searchHit('ふせいアクセス', 'フセイ'), true);
  assert.equal(searchHit('ラーメン', 'ﾗｰﾒﾝ'), true);
  // 낱말 사이에 걸친 글자로는 찾지 않는다. 탁점과 한글 받침은 다른 글자다
  assert.equal(searchHit('look into', 'kin'), false);
  assert.equal(searchHit('かいき', 'かいぎ'), false);
  assert.equal(searchHit('カイキ', 'かいぎ'), false);
  assert.equal(searchHit('학교', '하교'), false);
  assert.equal(searchHit(null, 'a'), false);
  assert.equal(searchHit('a', '-'), false);
  assert.equal(searchHit("can't", "'"), false);
});

test('dots: 빈 것은 뺀다', () => {
  assert.equal(dots(['영어', null, '', '일본어']), '영어 · 일본어');
  assert.equal(dots(['명사']), '명사');
});

test('keepTogether: 점은 앞말에, 숫자와 영문은 뒤의 한글에 붙인다', () => {
  assert.equal(keepTogether('사진 입력 · 12분 전'), '사진 입력\u00a0· 12\u2060분 전');
  assert.equal(keepTogether('AI가 만든 3 문제'), 'AI\u2060가 만든 3 문제');
  assert.equal(keepTogether('“로그인”으로'), '“로그인”\u2060으로');
  assert.equal(keepTogether('come clean'), 'come clean');
});

test('softBreaks: 문장 중간의 줄바꿈은 큰 글씨에서 띄어쓰기로, 문장 끝의 줄바꿈은 그대로', () => {
  const x = '개수에 맞춰\u2028나와요.\n끝';
  assert.equal(softBreaks(x, false), '개수에 맞춰\n나와요.\n끝');
  assert.equal(softBreaks(x, true), '개수에 맞춰 나와요.\n끝');
});

test('joinTranslations: a sentence without an end mark is followed by a new line', () => {
  assert.equal(joinTranslations(['나는 갔다.', '좋았다!', '끝']), '나는 갔다. 좋았다! 끝');
  assert.equal(joinTranslations(['드디어 취직했어요', '빨리 시작하고 싶어요']), '드디어 취직했어요\n빨리 시작하고 싶어요');
  assert.equal(joinTranslations([]), '');
});

test('oneSpace: 서버 save_tag처럼 앞뒤를 떼고 이어진 빈칸을 하나로', () => {
  assert.equal(oneSpace('  여행  중국어 '), '여행 중국어');
  assert.equal(oneSpace('   '), '');
});

test('bareExpression: a quoted word inside the expression keeps both quotes', () => {
  for (const [typed, bare] of [
    ['say "cheese"', 'say "cheese"'],
    ['say “cheese”!', 'say “cheese”'],
    ['「はい」と言う', '「はい」と言う'],
    ['«oui» ou «non»', '«oui» ou «non»'],
    ['“give up”.', 'give up'],
    ['“give up.”', 'give up'],
    ['“give up', 'give up'],
    ['give up"', 'give up'],
  ]) {
    assert.equal(bareExpression(typed), bare);
  }
});

test('bareExpression: marks around a typed expression go, marks that belong to it stay', () => {
  for (const [typed, bare] of [
    ['加油！', '加油'],
    ['¿Qué tal?', 'Qué tal'],
    ['ça va ?', 'ça va'],
    ['give up. ', 'give up'],
    ['“heads up.”', 'heads up'],
    ['「お疲れ様」。', 'お疲れ様'],
    ['etc.', 'etc.'],
    ['7 a.m.', '7 a.m.'],
    ['C++', 'C++'],
    ["lookin'", "lookin'"],
    ['～てから', '～てから'],
    ['not only … but also', 'not only … but also'],
    ['?!', '?!'],
  ])
    assert.equal(bareExpression(typed), bare);
});

test('플래시카드 예문: 저장한 문장이 표현 그 자체면 AI 예문을 쓴다', () => {
  assert.ok(sameText('No way!', 'no way'));
  assert.ok(!sameText('No way, really?', 'No way'));
  const card = (context: string | null, example?: string) => flashcardSentence({ expression: 'No way', context, prompt: { example } });
  assert.equal(card('No way!', 'You won? No way!'), 'You won? No way!');
  assert.equal(card('No way!'), null);
  assert.equal(card('No way, really?', 'You won? No way!'), 'No way, really?');
  assert.equal(card(null, 'You won? No way!'), 'You won? No way!');
});
