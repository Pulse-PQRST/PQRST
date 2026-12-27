// 앱 로그인으로 /capture·/analyze를 부를 때의 인증
//   capture-client.ts에 두지 않는다. 그 파일은 iPhone 공유 확장도 쓰는데, 확장은 메모리 때문에 supabase-js를 싣지 않는다
import type { CaptureAuth } from './capture-client';
import { supabase } from './supabase';

export async function appAuth(): Promise<CaptureAuth> {
  const { data } = await supabase.auth.getSession();
  return { kind: 'jwt', jwt: data.session?.access_token ?? '' };
}
