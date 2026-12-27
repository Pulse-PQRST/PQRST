// POST /delete-account  (body 없음)  — 로그인한 사람의 계정과 기록을 모두 지운다. 되돌릴 수 없다
//   지울 계정은 JWT에서만 정한다 — 요청 값으로 다른 사람을 지정할 수 없다
//   이미 지워진 계정이면(응답을 못 받고 다시 누른 경우) 그대로 성공
//   인증: apikey(publishable) + Authorization: Bearer <사용자 JWT>
import { deleteAccount } from "../_shared/delete_account.ts";
import { json } from "../_shared/http.ts";
import { userEndpoint } from "../_shared/user_endpoint.ts";

const BUCKET = "captures";

export default userEndpoint("delete_account", async (_req, { admin, userId }) => {
  await deleteAccount({
    async listImages(id) {
      const { data, error } = await admin.storage.from(BUCKET).list(id, { limit: 100 });
      if (error) throw error;
      return (data ?? []).map((f) => `${id}/${f.name}`);
    },
    async removeImages(paths) {
      const { error } = await admin.storage.from(BUCKET).remove(paths);
      if (error) throw error;
    },
    async deleteUser(id) {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error && error.status !== 404) throw error;
    },
  }, userId);
  return json(200, { deleted: true });
});
