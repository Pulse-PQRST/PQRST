import { equal } from 'node:assert/strict';
import { test } from 'node:test';

import { SenseExistsError } from './sense-save.ts';
import { UserError, userText } from './user-error.ts';

test('앱이 쓴 문구만 보인다', () => {
  equal(userText(new UserError('이미 있는 태그예요.')), '이미 있는 태그예요.');
  equal(userText(new SenseExistsError('이미 있는 뜻이에요.')), '이미 있는 뜻이에요.');
});

test('서버가 준 영어 메시지는 보이지 않는다', () => {
  equal(userText({ message: 'upstream unavailable', code: '503' }), null);
  equal(userText(new Error('Edge Function returned a non-2xx status code')), null);
  equal(userText('boom'), null);
});
