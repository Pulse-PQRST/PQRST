/** 화면에 그대로 보여도 되는 문구를 담은 오류. 서버가 준 메시지는 영어라 담지 않는다 (lib/errors.ts). 아무것도 불러오지 않아 node 테스트로 돌린다 */
export class UserError extends Error {}

/** 보여도 되는 문구. 없으면 null */
export const userText = (e: unknown): string | null => (e instanceof UserError ? e.message : null);
