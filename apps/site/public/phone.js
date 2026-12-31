// 폰 고르기. 첫 화면이 깜빡이지 않게 <head>에서 바로 실행한다
//   처음에는 접속한 기기로 정하고, 고른 값은 다른 페이지로 옮겨도 유지한다 (탭을 닫으면 사라진다)
(function () {
  var root = document.documentElement;
  var saved = null;
  try { saved = sessionStorage.getItem("phone"); } catch (e) { /* 저장을 막은 브라우저 */ }
  if (saved !== "ios" && saved !== "android") saved = /Android/i.test(navigator.userAgent) ? "android" : "ios";
  root.dataset.phone = saved;

  function press() {
    document.querySelectorAll("[data-pick]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.pick === root.dataset.phone));
    });
  }
  document.addEventListener("DOMContentLoaded", press);
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-pick]");
    if (!b) return;
    root.dataset.phone = b.dataset.pick;
    try { sessionStorage.setItem("phone", b.dataset.pick); } catch (err) { /* 위와 같음 */ }
    press();
  });
})();
