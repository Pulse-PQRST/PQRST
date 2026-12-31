import { MESSAGES, requestInvite, sendInquiry } from "./send.js";

// 오류마다 고칠 칸
const FIELD = { invalid_email: "email", consent_required: "consent", body_required: "body", body_too_long: "body" };

function wire(id, send) {
  const form = document.getElementById(id);
  if (!form) return;
  const { email, consent, body } = form.elements;
  const error = document.getElementById(`${id}-error`);
  const done = document.getElementById(`${id}-done`);
  const button = form.querySelector("button[type=submit]");
  const label = button.textContent;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (button.disabled) return;
    error.textContent = "";
    form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
    button.disabled = true;
    button.textContent = "보내는 중";

    const problem = await send(window.PULLIN_CONFIG, { email: email.value, consent: consent.checked, body: body?.value });

    button.disabled = false;
    button.textContent = label;
    if (!problem) {
      form.hidden = true;
      done.hidden = false;
      done.focus();
      return;
    }
    error.textContent = MESSAGES[problem];
    const field = form.elements[FIELD[problem]];
    if (field) {
      field.setAttribute("aria-invalid", "true");
      field.focus();
    }
  });
}

const body = document.getElementById("body");
if (body) {
  const count = () => { document.getElementById("body-count").textContent = `${body.value.length}/${body.maxLength}자`; };
  body.addEventListener("input", count);
  addEventListener("pageshow", count); // 뒤로 가기로 돌아오면 쓰던 글이 남아 있다
}

wire("invite", requestInvite);
wire("inquiry", sendInquiry);
