(() => {
  "use strict";
  if (window.ZHIYOUNI_STATIC) return;
  if (!["127.0.0.1", "localhost", "[::1]"].includes(location.hostname)) return;
  const get = id => document.getElementById(id);
  let ready = false;
  let signedIn = false;
  let nextSend = 0;

  async function post(path, body) {
    const response = await fetch("/api/local-auth/" + path, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error || "操作失败，请重试"), { retryAfter: data.retryAfter });
    return data;
  }
  function countdown() {
    const seconds = Math.max(0, Math.ceil((nextSend - Date.now()) / 1000));
    get("phone-send").disabled = seconds > 0;
    get("phone-send").textContent = seconds ? seconds + " 秒后重新获取" : "获取测试验证码";
  }
  async function configure(result) {
    try {
      const response = await fetch("/api/local-auth", { cache: "no-store" });
      if (!response.ok || !(await response.json()).localTest) return;
    } catch { return; }
    signedIn = Boolean(result.signedIn);
    const link = get("account-link");
    link.hidden = false;
    link.href = "#phone-login";
    link.removeAttribute("target");
    link.textContent = signedIn ? "退出账号" : "手机号登录";
    if (ready) return;
    ready = true;
    link.addEventListener("click", async event => {
      event.preventDefault();
      if (signedIn) {
        try { await post("logout", {}); location.reload(); }
        catch (error) { window.zhiyouniWorkspace.notice(error.message); }
      } else {
        get("phone-error").textContent = "";
        get("phone-dialog").showModal();
      }
    });
  }
  get("phone-close").addEventListener("click", () => get("phone-dialog").close());
  get("phone-send").addEventListener("click", async () => {
    get("phone-error").textContent = "";
    get("phone-send").disabled = true;
    try {
      const data = await post("code", { phone: get("phone-number").value });
      nextSend = Date.now() + data.retryAfter * 1000;
      get("phone-test-code").textContent = data.testCode;
      get("phone-test-box").hidden = false;
      get("phone-code").focus();
    } catch (error) {
      get("phone-error").textContent = error.message;
      if (error.retryAfter) nextSend = Date.now() + error.retryAfter * 1000;
    } finally { countdown(); }
  });
  get("phone-form").addEventListener("submit", async event => {
    event.preventDefault();
    get("phone-error").textContent = "";
    get("phone-submit").disabled = true;
    try {
      await post("verify", { phone: get("phone-number").value, code: get("phone-code").value });
      location.reload();
    } catch (error) {
      get("phone-error").textContent = error.message;
      get("phone-submit").disabled = false;
    }
  });
  setInterval(countdown, 1000);
  window.zhiyouniLocalAuth = { configure };
})();
