import { strictEqual } from 'node:assert';
import { test } from 'node:test';

import { limitReset, msToNextDay, relativeTime, shortDate, shownDue } from './dates.ts';

const now = new Date(2026, 11, 27, 15);
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString();
const log = (rating: number, judged_by: string, mode = 'today') => ({ rating, judged_by, quiz_sessions: { mode } });

test('올해가 아닌 날짜에는 연도를 붙인다', () => {
  strictEqual(shortDate(at(5, 9), now), '12/05');
  strictEqual(shortDate(at(31, 23, 59), new Date(2027, 0, 1, 0, 1)), '2026/12/31');
});

test('counts down to local midnight', () => {
  strictEqual(msToNextDay(new Date(2026, 11, 31, 23, 59, 30)), 30_000); // 해가 바뀔 때
  strictEqual(msToNextDay(new Date(2026, 11, 28)), 24 * 60 * 60 * 1000);
});

test('a card finished today comes back tomorrow at the earliest', () => {
  strictEqual(shownDue(at(27, 16), [log(3, 'self')], now), at(28, 0)); // 학습 단계 10분 뒤
  strictEqual(shownDue(at(30, 9), [log(3, 'self')], now), at(30, 9));
  strictEqual(shownDue(at(27, 16), [log(1, 'rule')], now), at(28, 0)); // 틀린 빈칸도 끝낸 것
  strictEqual(shownDue(at(27, 16), [log(1, 'self'), log(3, 'self')], now), at(28, 0)); // 다시 → 쉬움
  strictEqual(shownDue(at(27, 9), [], now), at(27, 9)); // 오늘 아직 안 풂
});

test("'오늘 다시'만 누른 카드는 오늘 또 나온다. 추가 학습에서 눌렀으면 내일", () => {
  strictEqual(shownDue(at(27, 15, 1), [log(1, 'self')], now), at(27, 15, 1));
  strictEqual(shownDue(at(27, 15, 1), [log(1, 'self', 'extra')], now), at(28, 0));
  strictEqual(shownDue(at(27, 15, 1), [log(1, 'self'), log(1, 'self', 'extra')], now), at(27, 15, 1));
});

test('지난 시각은 내림한다', () => {
  const ago = (min: number) => relativeTime(new Date(now.getTime() - min * 60000).toISOString(), now.getTime()).replace(/\u00a0/g, ' ');
  strictEqual(ago(0.9), '방금 전');
  strictEqual(ago(90), '1시간 전');
  strictEqual(ago(36 * 60), '1일 전');
});

test('AI 한도는 서울의 자정에 다시 찬다', () => {
  const failed = '2026-12-27T14:52:00Z'; // 서울 23:52
  strictEqual(limitReset(failed, Date.parse('2026-12-27T14:59:59Z')), false);
  strictEqual(limitReset(failed, Date.parse('2026-12-27T15:00:00Z')), true);
  strictEqual(limitReset(null, Date.parse('2026-12-27T15:00:00Z')), false);
});
