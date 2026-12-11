(() => {
  const get = id => document.getElementById(id);
  const form = get("support-form");
  form.addEventListener("submit", event => {
    event.preventDefault();
    const data = new FormData(form);
    get("support-message").value = [
      "职有你反馈",
      "问题类型　" + data.get("category"),
      "问题描述　" + (data.get("description") || "待补充"),
      "复现步骤　" + (data.get("steps") || "待补充"),
      "页面　" + location.origin + location.pathname,
    ].join("\n\n");
    get("support-result").hidden = false;
    get("support-copy-status").textContent = "反馈内容已整理，可以复制后通过 GitHub 联系。";
  });
  get("support-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(get("support-message").value);
      get("support-copy-status").textContent = "已复制反馈内容。";
    } catch {
      get("support-message").focus();
      get("support-message").select();
      get("support-copy-status").textContent = "已选中反馈内容，可以手动复制。";
    }
  });
})();
