// 앱이 정말 뒤로 갔다가 돌아왔는지 — AppState 값을 순서대로 넣으면, 돌아온 순간에만 true
//   'inactive'만 거친 것(iOS의 제어 센터, 알림 허용·붙여넣기 창)은 앱을 떠난 것이 아니다
//   처음 상태도 보지 않는다. Android는 켜는 중에 읽으면 'background'라, 켠 것을 돌아온 것으로도 세게 된다
export function returnDetector(): (state: string) => boolean {
  let left = false;
  return (state) => {
    if (state === 'background') left = true;
    if (state !== 'active' || !left) return false;
    left = false;
    return true;
  };
}
