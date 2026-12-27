import { useState } from 'react';

/** 시트가 열리는 렌더에서 한 번. 설정의 시트는 닫혀 있을 때도 남아 있어서(닫히는 애니메이션, 진행 중인 요청) 열 때 상태를 되돌린다 */
export function useOnOpen(visible: boolean, reset: () => void) {
  const [was, setWas] = useState(visible);
  if (visible === was) return;
  setWas(visible);
  if (visible) reset();
}
