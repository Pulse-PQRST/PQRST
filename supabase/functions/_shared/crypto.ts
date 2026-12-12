/** SHA-256 hex digest — capture token 해시 (DB의 `encode(sha256(convert_to(token,'UTF8')),'hex')`와 같은 값) */
export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
