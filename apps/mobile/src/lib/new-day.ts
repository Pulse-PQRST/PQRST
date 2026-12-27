// 화면을 켜 둔 채 자정을 넘길 때 — 앱으로 돌아올 때 다시 불러오는 것만으로는 어제의 '오늘 학습 완료', '내일'이 그대로 남는다
import { msToNextDay } from './dates';

/** 날이 바뀔 때마다 부른다. 돌려주는 함수를 부르면 그만둔다 */
export function onNewDay(run: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    timer = setTimeout(() => {
      run();
      wait();
    }, msToNextDay() + 1000);
  };
  wait();
  return () => clearTimeout(timer);
}
