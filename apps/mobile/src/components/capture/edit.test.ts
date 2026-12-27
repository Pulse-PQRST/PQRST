/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mergeInto, nameOf, renameDraft, sameDraft } from './edit.ts';
import type { Draft } from './model';

const draft = (over: Partial<Draft>): Draft => ({
  key: 'a',
  candidateId: 'a',
  checked: false,
  expanded: true,
  expression: 'recieve',
  baseForm: null,
  pos: 'noun',
  isEasy: true,
  contextSentence: 'I recieve it.',
  senses: [
    { key: 'a:0', meaning: '옛 뜻', index: 0, matched: 's1', inContext: true, checked: true, cefr: 'C2', grammar: null, reading: 'r', tip: 't' },
    { key: 'a:1', meaning: '다른 뜻', index: 1, matched: null, inContext: false, checked: true, cefr: 'C2', grammar: null, reading: null, tip: null },
  ],
  tags: null,
  ...over,
});
const source = { expression: 'recieve', sentence: 'I recieve it.' };

test('표현을 고치면 새로 찾은 뜻 하나만 남고, 앞 표현의 정보는 남지 않는다', () => {
  const d = renameDraft(draft({}), 'receive', '옛 뜻', { expression: 'receive', base_form: null, meaning: '받다', details: { pos: 'verb', cefr: 'A2' }, sentence: 'I receive it.' }, source);
  assert.deepEqual([nameOf(d), d.pos, d.contextSentence, d.checked], ['receive', 'verb', 'I receive it.', true]);
  assert.deepEqual(d.senses.map((s) => [s.meaning, s.cefr, s.reading, s.tip, s.matched, s.index]), [['받다', 'A2', null, null, null, null]]);
  assert.equal(d.writtenAs, 'recieve', '원문 카드에는 보낸 글자 그대로 있다');
});

test('활용형이면 문장은 그대로, 이름은 고친 표현', () => {
  const s = { expression: 'tuvieron', sentence: 'Ellos tuvieron suerte.' };
  const d = renameDraft(draft({}), 'tener', '', { expression: 'tuvieron', base_form: 'tener', meaning: '가지다', details: {}, sentence: s.sentence }, s);
  assert.deepEqual([nameOf(d), d.expression, d.contextSentence, d.writtenAs], ['tener', 'tuvieron', s.sentence, null]);
});

test('뜻을 찾지 못하면 적힌 뜻만 두고, 문장은 표현이 있을 때만 둔다', () => {
  const gone = renameDraft(draft({}), 'receive', '받다', null, source);
  assert.deepEqual([gone.senses[0].meaning, gone.senses[0].cefr, gone.pos, gone.contextSentence], ['받다', null, null, '']);
  assert.equal(renameDraft(draft({}), 'it', '그것', null, source).contextSentence, source.sentence);
});

test('고친 표현이 다른 후보로 있으면 하나로 합친다', () => {
  const list = [draft({}), draft({ key: 'b', expression: 'Receive' }), draft({ key: 'c', expression: 'tuvieron', baseForm: 'tener' })];
  assert.equal(sameDraft(list, 'receive', 'a')?.key, 'b');
  assert.equal(sameDraft(list, 'tener', 'a')?.key, 'c');
  assert.equal(sameDraft(list, 'recieve', 'a'), undefined, '자기 자신은 아니다');
  assert.deepEqual(mergeInto(list, 'a', 'b').map((d) => [d.key, d.checked]), [['b', true], ['c', false]]);
});
