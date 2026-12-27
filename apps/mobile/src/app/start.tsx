// 가입이 중간에 끊긴 익명 계정(중복 ID로 실패한 뒤 앱을 다시 연 경우 등)에 처음 화면을 다시 보인다
//   세션이 없을 때는 내비게이터 없이 루트가 StartFlow를 바로 그린다 (_layout.tsx)
import { StartFlow } from '@/components/StartFlow';
import { useProfile } from '@/lib/profile';

export default function Start() {
  return <StartFlow onReady={useProfile().refresh} />;
}
