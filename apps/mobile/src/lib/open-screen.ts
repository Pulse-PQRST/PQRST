// 누름으로 화면 열기 — 빨리 두 번 누르면(또는 두 줄을 이어 누르면) 화면이 두 겹으로 쌓여 '뒤로'를 두 번 눌러야 한다
//   새 화면이 덮기 전의 누름은 무시한다. 알림·공유처럼 누름이 아닌 것은 router.push를 그대로 쓴다
import { type Href, router } from 'expo-router';

const OPENING_MS = 600;
let openedAt = 0;

/** closeFirst: 지금 화면(전체 화면 모달)을 닫고 연다 */
export function openScreen(href: Href, { closeFirst = false } = {}): void {
  if (Math.abs(Date.now() - openedAt) < OPENING_MS) return;
  openedAt = Date.now();
  if (closeFirst) router.back();
  router.push(href);
}
