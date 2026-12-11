(() => {
  "use strict";

  const endpoint = new URL("api/workspace", window.location.href);
  let account;
  let revision;
  let pending = null;
  let blocked = false;
  let saving = false;
  let timeout;
  let report;
  const pendingKey = () => "zhiyouni.pending." + account;

  function persistPending() {
    try {
      if (pending) localStorage.setItem(pendingKey(), JSON.stringify({ revision, docs: pending }));
      else localStorage.removeItem(pendingKey());
      return true;
    } catch {
      return false;
    }
  }

  async function connect(onStatus) {
    if (window.ZHIYOUNI_STATIC) return {available:false};
    report = onStatus;
    if (!["https:", "http:"].includes(location.protocol)) return { available: false };
    let response;
    try {
      response = await fetch(endpoint, { cache: "no-store" });
      if (!response.headers.get("content-type")?.includes("application/json")) return { available: false };
      if (response.status === 401) return { available: true };
      if (!response.ok) return { available: true, error: true };
      const body = await response.json();
      if (!body.account || !Number.isInteger(body.revision) || !Array.isArray(body.docs)) {
        return { available: true, error: true };
      }
      account = body.account;
      revision = body.revision;
      try {
        const saved = JSON.parse(localStorage.getItem(pendingKey()) || "null");
        if (saved && Array.isArray(saved.docs) && JSON.stringify(saved.docs) !== JSON.stringify(body.docs)) {
          pending = saved.docs;
          blocked = saved.revision !== revision;
          if (blocked) report("conflict");
          else schedule();
        } else {
          persistPending();
        }
      } catch {
        // A draft unavailable in browser storage does not prevent opening the account.
      }
      return { available: true, signedIn: true, docs: pending ?? body.docs };
    } catch {
      return { available: true, error: true };
    }
  }

  function schedule() {
    clearTimeout(timeout);
    timeout = setTimeout(flush, 450);
  }

  function save(docs) {
    pending = docs;
    const retained = blocked ? false : persistPending();
    if (blocked) {
      // Keep the original base revision so reopening the page cannot overwrite the account.
      try {
        const saved = JSON.parse(localStorage.getItem(pendingKey()) || "null");
        if (saved) localStorage.setItem(pendingKey(), JSON.stringify({ ...saved, docs }));
      } catch {
        // The copy in memory can still be exported.
      }
      report("conflict");
    } else {
      report(retained ? "saving" : "memory");
      schedule();
    }
  }

  async function flush() {
    if (!pending || saving || blocked) return;
    saving = true;
    const snapshot = pending;
    let succeeded = false;
    try {
      const response = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision, docs: snapshot }),
      });
      if (response.status === 409) {
        blocked = true;
        report("conflict");
        return;
      }
      if (!response.ok) throw new Error("Cloud save failed");
      const result = await response.json();
      if (!Number.isInteger(result.revision) || result.revision !== revision + 1) throw new Error("Invalid save response");
      revision = result.revision;
      if (pending === snapshot) pending = null;
      persistPending();
      succeeded = true;
      report(pending ? "saving" : "saved");
    } catch {
      report(persistPending() ? "error" : "memory");
    } finally {
      saving = false;
      if (pending && succeeded) schedule();
    }
  }

  function discardPending() {
    clearTimeout(timeout);
    pending = null;
    persistPending();
  }

  window.addEventListener("beforeunload", (event) => {
    if (!pending) return;
    event.preventDefault();
    event.returnValue = true;
  });
  window.zhiyouniCloud = { connect, save, flush, discardPending };
})();
