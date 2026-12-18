// 이메일 연결 요청 검사 — deno test --config capture/deno.json _shared/
import { deepStrictEqual as assertEquals, throws } from "node:assert";
import { linkErrorCode, parseLinkEmail } from "./link_email.ts";

Deno.test("parseLinkEmail: trims and lowercases email, keeps password as typed", () => {
  assertEquals(parseLinkEmail({ email: "  Me@Example.COM ", password: " pass 12" }), {
    email: "me@example.com",
    password: " pass 12",
  });
});

Deno.test("parseLinkEmail: bad email or short password → 400", () => {
  throws(() => parseLinkEmail({ email: "nope", password: "123456" }), /invalid_email/);
  throws(() => parseLinkEmail({ email: "a@b.co", password: "12345" }), /invalid_password/);
  throws(() => parseLinkEmail(null), /invalid_email/);
});

Deno.test("linkErrorCode: existing email → 409 email_taken, weak password → 400", () => {
  assertEquals(linkErrorCode({ code: "email_exists", message: "x" }), { status: 409, code: "email_taken" });
  assertEquals(linkErrorCode({ message: "A user with this email address has already been registered" }), {
    status: 409,
    code: "email_taken",
  });
  assertEquals(linkErrorCode({ code: "weak_password" }), { status: 400, code: "invalid_password" });
  assertEquals(linkErrorCode({ message: "db down" }), { status: 500, code: "internal" });
});
