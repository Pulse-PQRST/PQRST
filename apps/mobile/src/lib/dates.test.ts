import { strictEqual } from 'node:assert';
import { test } from 'node:test';

import { shownDue } from './dates.ts';

test('a card reviewed today comes back tomorrow at the earliest', () => {
  const now = new Date(2026, 11, 27, 15);
  const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();
  strictEqual(shownDue(at(27, 16), at(27, 15), now), at(28, 0)); // 학습 단계 10분 뒤
  strictEqual(shownDue(at(30, 9), at(27, 15), now), at(30, 9));
  strictEqual(shownDue(at(27, 9), at(26, 15), now), at(27, 9)); // 오늘 아직 안 풂
  strictEqual(shownDue(at(27, 9), null, now), at(27, 9)); // 새 카드
});
