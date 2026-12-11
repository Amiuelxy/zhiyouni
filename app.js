(() => {
  "use strict";

  const pages = {
    prepare: ["面试准备", "按目标职位整理准备笔记。"],
    review: ["面试复盘", "记录每一轮面试。"],
    experience: ["我的经历库", "整理实习、项目和工作经历。"],
    questions: ["通用问答库", "记下以后还能用到的问答。"],
  };
  const legacySections = {
    focus: "岗位重点", intro: "自我介绍", ask: "反问与待确认",
    context: "面试过程", next: "下次改进",
    work: "工作内容", results: "有代表性的成果", obstacles: "最难的事与解决过程",
    story: "面试口述稿", answer: "我的回答",
  };
  const legacyMetadata = { company: "公司", role: "岗位", round: "面试轮次", date: "面试日期", category: "经历类型", period: "时间" };
  const formats = { p: "正文", h1: "一级标题", h2: "二级标题", h3: "三级标题" };
  const localKey = "zhiyouni.workspace.v2";
  const legacyKey = "zhiyouni.workspace.v1";
  const get = (id) => document.getElementById(id);
  const cloud = window.zhiyouniCloud;
  const state = { page: "home", docs: [], selected: {}, search: "", mode: "loading", synced: "saved" };
  let noticeTimeout;

  function make(tag, props = {}, children = []) {
    const element = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key.startsWith("aria-") || key === "role") element.setAttribute(key, value);
      else element[key] = value;
    }
    element.append(...children);
    return element;
  }

  function button(label, onClick, className = "secondary button") {
    const element = make("button", { type: "button", className, textContent: label });
    element.addEventListener("click", onClick);
    return element;
  }

  function notice(text) {
    const element = get("notice");
    clearTimeout(noticeTimeout);
    element.textContent = text;
    element.hidden = false;
    noticeTimeout = setTimeout(() => { element.hidden = true; }, 4400);
  }

  function newId() {
    return crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)),
      (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function legacyBlocks(doc) {
    const blocks = [];
    const paragraph = (text) => {
      if (typeof text === "string" && text.trim()) {
        blocks.push(...text.split(/\r?\n/).map((line) => ({ type: "p", text: line })));
      }
    };
    for (const [key, label] of Object.entries(legacyMetadata)) {
      const value = doc.metadata?.[key];
      if (typeof value === "string" && value.trim()) paragraph(label + " · " + value);
    }
    for (const [key, label] of Object.entries(legacySections)) {
      const value = doc.sections?.[key];
      if (typeof value !== "string" || !value.trim()) continue;
      blocks.push({ type: "h2", text: label });
      paragraph(value);
    }
    for (const qa of Array.isArray(doc.qa) ? doc.qa : []) {
      if (typeof qa?.question === "string" && qa.question.trim()) blocks.push({ type: "h3", text: qa.question });
      paragraph(qa?.answer);
      paragraph(qa?.followup);
    }
    return blocks;
  }

  function cleanDoc(doc) {
    if (doc?.kind === "application") return window.zhiyouniTracker.cleanRecord(doc);
    if (doc?.kind === "market") return window.zhiyouniMarket.cleanRecord(doc);
    if (!doc || !Object.hasOwn(pages, doc.kind) || !/^[a-zA-Z0-9_-]{1,64}$/.test(doc.id ?? "") ||
        typeof doc.id !== "string" || typeof doc.title !== "string") throw new Error("Invalid document");
    return {
      id: doc.id, kind: doc.kind, title: doc.title || (typeof doc.metadata?.role === "string" ? doc.metadata.role : ""),
      blocks: Array.isArray(doc.blocks)
        ? doc.blocks.filter((item) => item && Object.hasOwn(formats, item.type) && typeof item.text === "string")
          .map(({ type, text }) => ({ type, text }))
        : legacyBlocks(doc),
      updatedAt: Number.isFinite(doc.updatedAt) ? doc.updatedAt : 0,
    };
  }

  function readLocal() {
    return JSON.parse(localStorage.getItem(localKey) ?? localStorage.getItem(legacyKey) ?? "[]").map(cleanDoc);
  }

  function commit(change) {
    try {
      const current = state.mode === "account" ? state.docs : readLocal();
      const next = change(current);
      if (state.mode === "account") cloud.save(next);
      else localStorage.setItem(localKey, JSON.stringify(next));
      state.docs = next;
      saveStatus();
      window.dispatchEvent(new Event("workspacechange"));
      return true;
    } catch {
      notice("保存失败。请检查浏览器存储，或导出备份。");
      if (get("save-status")) get("save-status").textContent = "保存失败";
      return false;
    }
  }

  function update(id, changes) {
    if (!commit((docs) => docs.map((doc) => doc.id === id ? { ...doc, ...changes, updatedAt: Date.now() } : doc))) return;
    renderList();
  }

  function currentDocs() {
    return state.docs.filter((doc) => doc.kind === state.page).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function titleOf(doc) {
    return doc.title.trim() || "未命名文档";
  }

  function select(id, focus = false) {
    state.selected[state.page] = id;
    renderList();
    renderEditor();
    if (focus) get("doc-title")?.focus();
  }

  function create() {
    const doc = { id: newId(), kind: state.page, title: "", blocks: [], updatedAt: Date.now() };
    if (!commit((docs) => [...docs, doc])) return;
    if (state.search) {
      get("search").value = "";
      state.search = "";
    }
    select(doc.id, true);
  }

  function renderList() {
    const query = state.search.trim().toLocaleLowerCase();
    const items = currentDocs().filter((doc) =>
      [titleOf(doc), ...doc.blocks.map((block) => block.text)].some((value) => value.toLocaleLowerCase().includes(query)));
    get("doc-list").replaceChildren(...(items.length ? items.map((doc) => {
      const entry = button(titleOf(doc), () => select(doc.id), "doc-row");
      if (doc.id === state.selected[state.page]) entry.setAttribute("aria-current", "true");
      return entry;
    }) : [make("p", {
      className: "empty-message", textContent: query ? "没有符合搜索条件的文档。" : "还没有文档。",
    })]));
  }

  function blocksFrom(body) {
    const blocks = [];
    for (const child of body.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        if (child.textContent) blocks.push({ type: "p", text: child.textContent });
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const tag = child.tagName.toLowerCase();
        const lines = (child.innerText || "").replaceAll("\u00a0", " ").replace(/\n$/, "").split("\n");
        lines.forEach((text, index) => blocks.push({ type: index === 0 && Object.hasOwn(formats, tag) ? tag : "p", text }));
      }
    }
    return blocks;
  }

  function documentBody(doc) {
    const body = make("div", {
      id: "doc-body", className: "doc-body", contentEditable: "true",
      role: "textbox", "aria-label": "文档正文", "aria-multiline": "true",
    }, doc.blocks.map(({ type, text }) => make(type, { textContent: text }, text ? [] : [make("br")])));
    const selection = window.getSelection();
    let caret;
    const rememberCaret = () => {
      if (selection?.rangeCount && body.contains(selection.anchorNode) && body.contains(selection.focusNode)) {
        caret = selection.getRangeAt(0).cloneRange();
      }
    };
    const saveBody = () => {
      rememberCaret();
      update(doc.id, { blocks: blocksFrom(body) });
    };
    const toolbar = make("div", { className: "format-bar", role: "group", "aria-label": "段落样式" });
    for (const [type, label] of Object.entries(formats)) {
      const control = button(label, () => {
        body.focus();
        if (caret && body.contains(caret.commonAncestorContainer)) {
          selection.removeAllRanges();
          selection.addRange(caret);
        }
        if (!document.execCommand("formatBlock", false, type)) {
          const last = body.lastChild;
          const block = make(type, {}, [make("br")]);
          if (!last) body.append(block);
          else return notice("请把光标放在要设置的段落里。");
          selection.collapse(block, 0);
        }
        saveBody();
      }, "format-button");
      control.addEventListener("mousedown", (event) => { rememberCaret(); event.preventDefault(); });
      toolbar.append(control);
    }
    body.addEventListener("input", saveBody);
    for (const event of ["keyup", "mouseup", "blur"]) body.addEventListener(event, rememberCaret);
    body.addEventListener("paste", (event) => {
      event.preventDefault();
      const text = event.clipboardData?.getData("text/plain");
      if (text) document.execCommand("insertText", false, text);
    });
    body.addEventListener("drop", (event) => event.preventDefault());
    return [toolbar, body];
  }

  function renderEditor() {
    const editor = get("editor");
    if (state.mode === "loading" || state.mode === "error") {
      editor.replaceChildren(make("p", {
        className: "empty-message",
        textContent: state.mode === "loading" ? "正在打开文档…" : "暂时无法打开账号文档，请刷新重试。",
      }));
      return;
    }
    const doc = currentDocs().find((item) => item.id === state.selected[state.page]);
    const add = button("新建文档", create, "primary button");
    if (!doc) {
      editor.replaceChildren(make("div", { className: "editor-empty" }, [
        make("h2", { textContent: pages[state.page][0] }),
        make("p", { textContent: pages[state.page][1] }),
        add,
      ]));
      return;
    }
    const remove = button("删除文档", () => {
      if (confirm("删除「" + titleOf(doc) + "」？") && commit((docs) => docs.filter((item) => item.id !== doc.id))) {
        select(currentDocs()[0]?.id);
      }
    }, "text-button");
    const title = make("input", {
      id: "doc-title", className: "doc-title", value: doc.title, placeholder: "输入标题", "aria-label": "文档标题",
    });
    title.addEventListener("input", () => update(doc.id, { title: title.value }));
    editor.replaceChildren(make("div", { className: "editor-top" }, [
      make("span", { id: "save-status", className: "save-label", role: "status" }),
      make("div", { className: "editor-actions" }, [remove, add]),
    ]), title, ...documentBody(doc));
    saveStatus();
  }

  function showPage() {
    const [route, wanted] = location.hash.slice(1).split("/");
    const workspace = Object.hasOwn(pages, route);
    state.page = workspace || ["extension", "applications", "market"].includes(route) ? route : "home";
    get("home-view").hidden = state.page !== "home";
    get("workspace-view").hidden = !workspace;
    get("extension-view").hidden = state.page !== "extension";
    get("applications-view").hidden = state.page !== "applications";
    get("market-view").hidden = state.page !== "market";
    if (state.page === "applications") window.zhiyouniTracker.render();
    if (state.page === "market") window.zhiyouniMarket.render();
    const headerRoute = ["questions", "review"].includes(state.page) ? "prepare" : state.page;
    for (const link of document.querySelectorAll(".main-nav a, .workspace-nav a")) {
      if (link.hash === "#" + (link.closest(".main-nav") ? headerRoute : state.page)) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    if (workspace) {
      const [title, description] = pages[route];
      get("library-title").textContent = title;
      get("library-description").textContent = description;
      state.search = "";
      get("search").value = "";
      const docs = currentDocs();
      if (wanted && docs.some((doc) => doc.id === wanted)) state.selected[route] = wanted;
      else if (!docs.some((doc) => doc.id === state.selected[route])) state.selected[route] = docs[0]?.id;
      renderList();
      renderEditor();
    }
    const titles = { extension: "Edge 网申插件", applications: "投递流程表", market: "岗位市场", home: "求职工作台" };
    document.title = "职有你 · " + (workspace ? pages[route][0] : titles[state.page]);
    if (["features", "how-it-works", "faq", "contact"].includes(route)) {
      requestAnimationFrame(() => get(route)?.scrollIntoView({
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      }));
    } else window.scrollTo(0, 0);
  }

  function exportBackup() {
    const file = new Blob([JSON.stringify({ app: "zhiyouni", version: 2, docs: state.docs }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(file);
    const link = make("a", { href: url, download: "职有你-工作台备份.json" });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  }

  function mergeDocuments(incoming) {
    let added = 0;
    if (!commit((docs) => {
      const keyFor = (doc) => JSON.stringify([doc.kind, doc.title, doc.blocks, doc.application, doc.market]);
      const identical = new Set(docs.map(keyFor));
      const ids = new Set(docs.map((doc) => doc.id));
      const next = [...docs];
      for (const doc of incoming) {
        const key = keyFor(doc);
        if (identical.has(key)) continue;
        next.push(ids.has(doc.id) ? { ...doc, id: newId() } : doc);
        identical.add(key);
        ids.add(doc.id);
        added += 1;
      }
      return next;
    })) return;
    showPage();
    notice(added ? "已导入 " + added + " 份文档。" : "没有需要导入的新文档。");
  }

  async function importBackup(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      const backup = JSON.parse(await file.text());
      if (backup.app !== "zhiyouni" || ![1, 2].includes(backup.version) || !Array.isArray(backup.docs)) {
        throw new Error("Invalid backup");
      }
      mergeDocuments(backup.docs.map(cleanDoc));
    } catch {
      notice("这个文件不是有效的职有你工作台备份。");
    }
  }

  function saveStatus(status) {
    if (status) state.synced = status;
    const messages = {
      saved: "已保存到账号", saving: "正在保存…", error: "账号同步失败，草稿已保存在此浏览器",
      memory: "草稿尚未保存，请先导出备份", conflict: "账号有较新的版本，当前草稿已暂停同步",
    };
    const text = state.mode === "account" ? messages[state.synced] : "已保存到本机";
    get("save-status")?.replaceChildren(text);
    get("application-save").textContent = text;
    get("market-save").textContent = state.mode === "loading" || state.mode === "error" ? "" : text;
    get("application-error").hidden = state.mode !== "error" && !["conflict", "error", "memory"].includes(state.synced);
    get("application-error").textContent = state.mode === "error" ? "暂时无法打开账号记录，请刷新重试。" : text;
    get("storage-caption").textContent = state.mode === "account" ? text : "文档保存在当前浏览器。";
    const retry = state.mode === "account" && ["error", "memory"].includes(state.synced);
    const conflict = state.mode === "account" && state.synced === "conflict";
    get("sync-actions").hidden = !retry && !conflict;
    get("sync-retry").hidden = !retry;
    get("sync-latest").hidden = !conflict;
  }

  async function start() {
    showPage();
    const result = await cloud.connect(saveStatus);
    state.mode = result.signedIn ? "account" : result.error ? "error" : "local";
    try {
      state.docs = result.signedIn ? result.docs.map(cleanDoc) : readLocal();
    } catch {
      state.mode = "error";
    }
    const accountLink = get("account-link");
    if (result.available) {
      const route = Object.hasOwn(pages, location.hash.slice(1).split("/")[0]) || ["#applications", "#market"].includes(location.hash) ? location.hash : "#prepare";
      const action = result.signedIn ? "signout" : "signin";
      accountLink.href = "/" + action + "-with-chatgpt?return_to=" + encodeURIComponent("/" + route);
      accountLink.textContent = result.signedIn ? "退出账号" : "登录 / 注册";
      accountLink.hidden = false;
    }
    await window.zhiyouniLocalAuth?.configure(result);
    if (state.mode === "account") {
      try { get("migrate").hidden = !readLocal().length; } catch {}
    }
    get("import").disabled = state.mode === "error";
    get("export").disabled = state.mode === "error" && state.docs.length === 0;
    showPage();
    saveStatus();
    window.dispatchEvent(new Event("workspacechange"));
  }

  get("search").addEventListener("input", (event) => { state.search = event.target.value; renderList(); });
  get("export").addEventListener("click", exportBackup);
  get("import").addEventListener("click", () => get("import-file").click());
  get("import-file").addEventListener("change", importBackup);
  get("migrate").addEventListener("click", () => {
    try { mergeDocuments(readLocal()); } catch { notice("无法读取本机文档。"); }
  });
  get("sync-retry").addEventListener("click", cloud.flush);
  get("sync-latest").addEventListener("click", () => {
    if (!confirm("载入账号版本会清除这个浏览器里的未同步草稿。要继续吗？")) return;
    cloud.discardPending();
    location.reload();
  });
  get("copy-extension").addEventListener("click", async () => {
    const address = "edge://extensions/";
    try {
      await navigator.clipboard.writeText(address);
      notice("已复制 Edge 扩展页地址。");
    } catch {
      notice("请在 Edge 地址栏输入 " + address);
    }
  });
  window.addEventListener("hashchange", showPage);
  function updateScrollProgress() {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const progress = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
    get("scroll-progress").style.transform = "scaleX(" + progress + ")";
  }
  window.addEventListener("scroll", updateScrollProgress, { passive: true });
  window.addEventListener("resize", updateScrollProgress);
  window.addEventListener("hashchange", () => requestAnimationFrame(updateScrollProgress));
  new ResizeObserver(updateScrollProgress).observe(document.body);
  updateScrollProgress();
  if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const reveal = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) {
          if (entry.target.classList.contains("feature-card")) entry.target.classList.remove("is-visible");
          continue;
        }
        entry.target.classList.add("is-visible");
        if (entry.target.classList.contains("feature-card")) continue;
        reveal.unobserve(entry.target);
      }
    }, { threshold: 0.12 });
    for (const element of document.querySelectorAll(".feature-card, .home-extension-card")) {
      element.classList.add("reveal-ready");
      reveal.observe(element);
    }
  }
  get("motion-toggle").addEventListener("click", (event) => {
    const paused = get("concerns-marquee").classList.toggle("paused");
    event.currentTarget.setAttribute("aria-pressed", String(paused));
    event.currentTarget.textContent = paused ? "继续滚动" : "暂停滚动";
  });
  window.addEventListener("storage", (event) => {
    if (![localKey, legacyKey].includes(event.key) || state.mode !== "local") return;
    try { state.docs = readLocal(); } catch { return; }
    window.dispatchEvent(new Event("workspacechange"));
    if (!Object.hasOwn(pages, state.page)) return;
    renderList();
    if (!get("editor").contains(document.activeElement)) renderEditor();
  });
  window.zhiyouniWorkspace = { documents: () => state.docs, mode: () => state.mode, commit, notice };
  start();
})();
