// 홈의 마스코트를 언제 움직일지 — 앱을 켤 때 한 번 인사하고, 홈으로 돌아올 때 가끔 놀러 나온다 (HomeShow.tsx)
//   오늘 목표를 채운 뒤(awake)에만 나온다. 아직이면 앱을 켤 때 잠깐 깼다가(peek) 다시 잔다
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

import type { HomeShow } from '@/components/home/HomeShow';

import { isFirstVisit, markGreeted, markShown, mayVisit, takeStudied } from './home-visit';
import { type Act, GREETINGS, pickAct, VISITS } from './mascot-home';

/** 첫 화면이 걷히고 나서 */
const GREET_MS = 500;
/** 다른 화면이 다 닫히고(약 0.3초) 카드가 보인 뒤 0.4초쯤 */
const VISIT_MS = 700;

let last: Act | null = null;

/** waking: 오늘 목표를 막 채워 곧 깨어난다 (WakingLogo.tsx). 그때는 다른 것을 하지 않는다 */
export function useHomeVisits({ show, ready, awake, waking, focused }: { show: HomeShow; ready: boolean; awake: boolean; waking: boolean; focused: boolean }) {
  const still = useReducedMotion();
  const { play, stop } = show;
  /** 앱을 막 켜서 아직 인사하지 않았다 */
  const [first, setFirst] = useState(isFirstVisit);
  const [peek, setPeek] = useState(false);
  const now = useRef({ awake, waking });
  useEffect(() => {
    now.current = { awake, waking };
  }, [awake, waking]);

  useEffect(() => {
    if (!first || !ready || !focused) return;
    const timer = setTimeout(async () => {
      markGreeted();
      takeStudied();
      if (now.current.awake) {
        const act = pickAct(GREETINGS, null, Math.random());
        if (await play(act)) markShown(Date.now());
      } else if (!now.current.waking) setPeek(true);
      setFirst(false);
    }, GREET_MS);
    return () => clearTimeout(timer);
  }, [first, ready, focused, play]);

  // 홈으로 돌아올 때마다. 처음 켰을 때는 위에서 인사한다
  const away = useRef(false);
  useEffect(() => {
    if (!focused) {
      away.current = true;
      stop();
      return;
    }
    if (!away.current) return;
    const timer = setTimeout(async () => {
      away.current = false;
      const studied = takeStudied();
      // 목표를 막 채웠으면 깨어나는 모습이 나온다 (WakingLogo.tsx)
      if (!now.current.awake || !mayVisit(Date.now(), studied)) return;
      const act = pickAct(VISITS, last, Math.random());
      if (!(await play(act))) return;
      last = act;
      markShown(Date.now());
    }, VISIT_MS);
    return () => clearTimeout(timer);
  }, [focused, play, stop]);

  return { waiting: first && awake && !still, peek };
}
