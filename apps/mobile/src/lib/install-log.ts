// 처음 화면부터 온보딩까지의 로그 — 설치마다 만든 임의의 id로 log_install_events RPC에 남긴다
//   events 표는 계정이 있어야 쓸 수 있어서, 가입 전이나 온보딩 중간에 나간 사람을 보려고 따로 둔다 (docs/schema.md install_events)
//   못 보낸 것은 기기에 모아 두었다가 다음에 같이 보낸다. 이메일 같은 개인정보는 넣지 않는다
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { newClientId } from './id';
import { supabase } from './supabase';

const ID_KEY = 'install.id';
const QUEUE_KEY = 'install.queue';
/** 서버가 한 번에 받는 수 (log_install_events) */
const BATCH = 20;
/** 계속 못 보내도 이보다 많이 쌓지 않음 */
const QUEUE_MAX = 60;

type InstallEvent =
  | { name: 'install_opened' }
  /** 회원가입(account)과 온보딩 화면을 봄. index는 단계 번호 (단계가 바뀔 수 있어 비교할 때는 step 이름으로) */
  | { name: 'onboarding_view'; step: string; index: number }
  /** 회원가입·로그인 시도와 결과 ('ok' 또는 오류 코드) */
  | { name: 'account_submit'; mode: 'signup' | 'login'; result: string }
  | { name: 'onboarding_done'; account: 'email' | 'anonymous' };

interface Row {
  name: string;
  props: Record<string, unknown>;
  client_ts: string;
}

// 저장·전송이 겹쳐 같은 이벤트를 두 번 보내지 않게 한 줄로 세운다
let chain: Promise<void> = Promise.resolve();
const inOrder = (job: () => Promise<void>) => (chain = chain.then(job).catch((e) => console.warn('install log', String(e))));

async function installId(): Promise<string> {
  const saved = await AsyncStorage.getItem(ID_KEY);
  if (saved) return saved;
  const id = newClientId();
  await AsyncStorage.setItem(ID_KEY, id);
  return id;
}

async function readQueue(): Promise<Row[]> {
  try {
    const rows = JSON.parse((await AsyncStorage.getItem(QUEUE_KEY)) ?? '[]');
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

async function flush() {
  let rows = await readQueue();
  while (rows.length) {
    const { error } = await supabase.rpc('log_install_events', { p_install_id: await installId(), p_events: rows.slice(0, BATCH) });
    if (error) return console.warn('install log', error.message);
    rows = rows.slice(BATCH);
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(rows));
  }
}

export function logInstall({ name, ...props }: InstallEvent) {
  const row: Row = {
    name,
    props: { platform: Platform.OS, ...(__DEV__ ? { dev: true } : {}), ...props },
    client_ts: new Date().toISOString(),
  };
  return inOrder(async () => {
    const rows = [...(await readQueue()), row].slice(-QUEUE_MAX);
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(rows));
    await flush();
  });
}
