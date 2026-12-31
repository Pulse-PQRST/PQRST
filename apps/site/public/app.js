import { MESSAGES, requestInvite } from "./invite.js";

const form = document.getElementById("invite");
const email = document.getElementById("email");
const consent = document.getElementById("consent");
const error = document.getElementById("invite-error");
const done = document.getElementById("invite-done");
const button = form.querySelector("button[type=submit]");

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (button.disabled) return;
  error.textContent = "";
  email.removeAttribute("aria-invalid");
  button.disabled = true;
  button.textContent = "보내는 중";

  const problem = await requestInvite(window.PULLIN_CONFIG, email.value, consent.checked);

  button.disabled = false;
  button.textContent = "초대 받기";
  if (!problem) {
    form.hidden = true;
    done.hidden = false;
    done.focus();
    return;
  }
  error.textContent = MESSAGES[problem];
  if (problem === "invalid_email") {
    email.setAttribute("aria-invalid", "true");
    email.focus();
  } else if (problem === "consent_required") {
    consent.focus();
  }
});
