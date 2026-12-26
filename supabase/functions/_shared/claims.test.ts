import { deepStrictEqual as assertEquals } from "node:assert";
import { appUser, oauthSession } from "./claims.ts";

Deno.test("appUser: app session passes, OAuth client token is refused", () => {
  const app = { sub: "u1", role: "authenticated" };
  assertEquals(appUser(app), { ok: true, userId: "u1" });
  assertEquals(appUser({ ...app, client_id: "c1" }), { ok: false, status: 403, error: "oauth_token_not_allowed" });
});

Deno.test("appUser: no claims, no sub or another role → 401", () => {
  for (const c of [null, undefined, { role: "authenticated" }, { sub: "u1", role: "anon" }]) {
    assertEquals(appUser(c), { ok: false, status: 401, error: "invalid_jwt" });
  }
});

Deno.test("oauthSession: only Claude tokens have one; a missing session id never matches", () => {
  assertEquals(oauthSession({ sub: "u", session_id: "s" }), null);
  assertEquals(oauthSession({ sub: "u", client_id: "c", session_id: "s" }), {
    p_user_id: "u",
    p_client_id: "c",
    p_session_id: "s",
  });
  assertEquals(oauthSession({ sub: "u", client_id: "c" })?.p_session_id, "00000000-0000-0000-0000-000000000000");
});
