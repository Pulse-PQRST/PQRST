// 개발 앱에서 온보딩을 처음부터 다시 본다. 저장도 로그아웃도 하지 않는다 (src/app/onboarding-replay.tsx)
//   npm run onboarding         Android (USB로 연결한 폰이나 에뮬레이터)
//   npm run onboarding -- ios  켜져 있는 iOS 시뮬레이터
//   뒤에 tutorial을 붙이면 튜토리얼부터 (npm run onboarding -- tutorial)
//   앱이 여러 개 깔려 있으면 PKG=com.pullin.app.dev처럼 고른다. 개발 서버(npx expo start)가 켜져 있어야 한다
import { spawnSync } from 'node:child_process';

const ios = process.argv.includes('ios');
const link = `pqrst://onboarding-replay?${process.argv.includes('tutorial') ? 'from=tutorial' : 'from=start'}\\&run=${Date.now()}`;
// adb는 폰의 셸을 거쳐서 &를 막아야 한다
const url = ios ? link.replace('\\&', '&') : link;
const [cmd, args] =
  ios
    ? ['xcrun', ['simctl', 'openurl', 'booted', url]]
    : ['adb', ['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', url, ...(process.env.PKG ? [process.env.PKG] : [])]];
const r = spawnSync(cmd, args, { stdio: 'inherit' });
if (r.error) console.error(`${cmd}을 찾지 못했어요: ${r.error.message}`);
process.exit(r.status ?? 1);
