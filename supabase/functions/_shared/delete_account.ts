// 계정 삭제 순서. 이미지는 DB와 이어져 있지 않아서(FK 없음) 직접 지우고, 나머지는 auth.users를 지우면 cascade로 같이 지워진다
//   llm_calls(비용 기록)만 남는데 user_id가 비워져 누구 것인지 알 수 없다
export interface DeleteAccountDeps {
  /** 이 사용자의 이미지 파일 경로. 한 번에 일부만 줘도 된다 */
  listImages(userId: string): Promise<string[]>;
  removeImages(paths: string[]): Promise<void>;
  /** 이미 없는 사용자면 그냥 넘어간다 */
  deleteUser(userId: string): Promise<void>;
}

/** 지우기가 조용히 실패해도 끝없이 돌지 않게 (한 번에 100개씩, 1만 개까지) */
const MAX_ROUNDS = 100;

async function removeAllImages(deps: DeleteAccountDeps, userId: string): Promise<void> {
  for (let i = 0; i < MAX_ROUNDS; i++) {
    const paths = await deps.listImages(userId);
    if (!paths.length) return;
    await deps.removeImages(paths);
  }
  throw new Error("images_remain");
}

/** 이미지부터 지운다 — 중간에 실패하면 계정이 남아 있어 다시 누를 수 있다 */
export async function deleteAccount(deps: DeleteAccountDeps, userId: string): Promise<void> {
  await removeAllImages(deps, userId);
  await deps.deleteUser(userId);
  // 그 사이에 공유 확장이 올린 이미지. 계정은 이미 지웠으므로 실패해도 성공으로 답한다
  await removeAllImages(deps, userId).catch((e) =>
    console.error(JSON.stringify({ fn: "delete_account", error: String(e) }))
  );
}
