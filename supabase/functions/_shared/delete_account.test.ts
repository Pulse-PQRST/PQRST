import { deepStrictEqual as assertEquals, rejects } from "node:assert";
import { deleteAccount, type DeleteAccountDeps } from "./delete_account.ts";

function fake(files: string[], over: Partial<DeleteAccountDeps> = {}) {
  const log: string[] = [];
  const deps: DeleteAccountDeps = {
    listImages: (u) => Promise.resolve(files.filter((f) => f.startsWith(`${u}/`)).slice(0, 2)),
    removeImages: (paths) => {
      log.push(`images:${paths.length}`);
      for (const p of paths) files.splice(files.indexOf(p), 1);
      return Promise.resolve();
    },
    deleteUser: (u) => {
      log.push(`user:${u}`);
      return Promise.resolve();
    },
    ...over,
  };
  return { deps, log, files };
}

Deno.test("deleteAccount: 이미지를 나눠서 다 지운 뒤 사용자를 지우고, 남의 이미지는 두기", async () => {
  const { deps, log, files } = fake(["u1/a", "u1/b", "u1/c", "u2/a"]);
  await deleteAccount(deps, "u1");
  assertEquals(log, ["images:2", "images:1", "user:u1"]);
  assertEquals(files, ["u2/a"]);
});

Deno.test("deleteAccount: 이미지를 못 지우면 사용자는 남김 (다시 시도할 수 있게)", async () => {
  const { deps, log } = fake(["u1/a"], { removeImages: () => Promise.reject(new Error("storage")) });
  await rejects(() => deleteAccount(deps, "u1"), /storage/);
  assertEquals(log, []);
});

Deno.test("deleteAccount: 지워도 계속 남아 있으면 멈추고 실패", async () => {
  const { deps, log } = fake(["u1/a"], { removeImages: () => Promise.resolve() });
  await rejects(() => deleteAccount(deps, "u1"), /images_remain/);
  assertEquals(log, []);
});

Deno.test("deleteAccount: 지우는 사이에 올라온 이미지도 지움", async () => {
  const f = fake([]);
  f.deps.deleteUser = () => {
    f.files.push("u1/late");
    return Promise.resolve();
  };
  await deleteAccount(f.deps, "u1");
  assertEquals(f.files, []);
});
