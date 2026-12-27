// POST /define  { expression, sentence?, lang, meaning?, original? }  — 직접 입력에서 후보에 없는 표현의 뜻을 채운다
//   → 200 { expression, base_form, meaning, details: {reading, cefr, grammar, tip, pos} }
//   expression은 오타를 바로잡은 것이다 (원문에 있는 글자면 그대로)
//   검토에서 표현을 고친 것이면 original(고치기 전에 문장에서 뽑은 글자)을 같이 보낸다. expression은 문장 속 꼴, base_form은 고친 표현이고,
//     sentence(저장할 문장, 없으면 null)가 더 온다. meaning을 보내면 그 뜻의 나머지를 채운다
//   앱은 결과를 고칠 수 있게 보여주고, /confirm에 senses[].details로 넘긴다. 실패(422·502)면 앱이 뜻을 직접 받는다.
//   인증: apikey(publishable) + Authorization: Bearer <사용자 JWT>
import { LlmError } from "../_shared/anthropic.ts";
import { define, parseDefineRequest } from "../_shared/define.ts";
import { meteredClaude } from "../_shared/llm.ts";
import { HttpError, json } from "../_shared/http.ts";
import { userEndpoint } from "../_shared/user_endpoint.ts";
import { loadLearner } from "../_shared/learner.ts";

export default userEndpoint("define", async (req, { admin, userId }) => {
  const body = parseDefineRequest(await req.json().catch(() => null));
  const result = await define(
    body,
    { ...(await loadLearner(admin, userId, body.lang)), userId },
    meteredClaude(admin),
  ).catch((e) => {
    throw e instanceof LlmError ? new HttpError(502, `llm_${e.code}`) : e;
  });
  return json(200, result);
});
