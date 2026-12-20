(() => {
  const root = document.querySelector("#library");
  const list = document.querySelector("#library-list");
  const dialog = document.querySelector("#library-dialog");
  const form = document.querySelector("#library-form");
  const error = document.querySelector("#library-error");
  const search = document.querySelector("#library-search");
  const kind = document.querySelector("#library-kind");
  const status = document.querySelector("#library-status");
  const direction = document.querySelector("#library-direction");
  const favorites = document.querySelector("#library-favorites");
  const count = document.querySelector("#library-count");
  const statuses = ["待读", "在看", "已整理"];
  let editingId = "";

  function items() {
    return Array.isArray(state.personal.libraryItems) ? state.personal.libraryItems : [];
  }

  function render() {
    if (!root) return;
    const query = search.value.trim().toLocaleLowerCase();
    const filtered = items().filter(item =>
      (!kind.value || item.kind === kind.value) &&
      (!status.value || item.status === status.value) &&
      (!direction.value || item.direction === direction.value) &&
      (!favorites.checked || item.favorite) &&
      (!query || [item.title, item.company, item.direction, item.kind, ...(item.tags || []), item.content, item.note].join(" ").toLocaleLowerCase().includes(query))
    ).sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
    count.textContent = filtered.length === items().length ? `共 ${filtered.length} 条资料` : `显示 ${filtered.length} / ${items().length} 条`;
    list.innerHTML = filtered.length ? filtered.map(item => `<article class="library-card">
      <div class="library-card-top"><div class="library-tags"><span>${escapeHtml(item.kind)}</span><span>${escapeHtml(item.direction)}</span>${item.company ? `<span>${escapeHtml(item.company)}</span>` : ""}${(item.tags || []).map(tag => `<span>${escapeHtml(tag)}</span>`).join("")}</div>
      <label class="select-wrap library-status"><span class="sr-only">资料状态</span><select data-library-status="${escapeHtml(item.id)}">${statuses.map(value => `<option${value === item.status ? " selected" : ""}>${value}</option>`).join("")}</select></label></div>
      <h2>${item.url ? `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)} <span aria-hidden="true">↗</span></a>` : escapeHtml(item.title)}</h2>
      ${item.content ? `<p class="library-content">${escapeHtml(item.content)}</p>` : ""}
      ${item.note ? `<p class="library-note"><strong>我的笔记</strong> ${escapeHtml(item.note)}</p>` : ""}
      <div class="library-card-actions"><span>更新于 ${escapeHtml(formatDate(item.updatedAt || item.createdAt) || "—")}</span><button class="text-button" type="button" data-library-favorite="${escapeHtml(item.id)}" aria-pressed="${Boolean(item.favorite)}">${item.favorite ? "★ 已收藏" : "☆ 收藏"}</button><button class="text-button" type="button" data-library-edit="${escapeHtml(item.id)}">编辑</button><button class="text-button library-delete" type="button" data-library-delete="${escapeHtml(item.id)}">删除</button></div>
    </article>`).join("") : `<div class="library-empty"><h2>${items().length ? "没有符合筛选条件的资料" : "资料库还是空的"}</h2><p>${items().length ? "试试清除关键词或放宽筛选。" : "把论文、文章、视频、岗位 JD 或自己的学习笔记收进来，之后可以按方向和状态找回。"}</p>${items().length ? "" : '<button class="action-button primary" type="button" data-library-empty-add>收录第一条资料</button>'}</div>`;
  }

  function openEditor(item = null) {
    editingId = item?.id || "";
    form.reset();
    error.textContent = "";
    document.querySelector("#library-dialog-title").textContent = item ? "编辑资料" : "收录资料";
    if (item) for (const key of ["title", "kind", "status", "direction", "company", "url", "content", "note"]) form.elements[key].value = item[key] || "";
    form.elements.tags.value = (item?.tags || []).join("、");
    dialog.showModal();
    form.elements.title.focus();
  }

  document.querySelector("#add-library-item").addEventListener("click", () => openEditor());
  dialog.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
  document.querySelector("#cancel-library").addEventListener("click", () => dialog.close());
  form.addEventListener("submit", event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const url = data.url.trim();
    if (url && !httpSource(url)) {
      error.textContent = "链接需使用有效的 http 或 https 地址。";
      return;
    }
    const now = new Date().toISOString();
    const previous = items().find(item => item.id === editingId);
    const item = {
      id: previous?.id || `library-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`,
      title: data.title.trim(), kind: data.kind, status: data.status, direction: data.direction,
      company: data.company.trim(), url, content: data.content.trim(), note: data.note.trim(),
      tags: [...new Set(data.tags.split(/[，、,]/).map(tag => tag.trim()).filter(Boolean))].slice(0, 20),
      favorite: Boolean(previous?.favorite),
      createdAt: previous?.createdAt || now, updatedAt: now
    };
    const libraryItems = previous ? items().map(row => row.id === editingId ? item : row) : [...items(), item];
    if (!savePersonalData({ ...state.personal, libraryItems })) return;
    dialog.close();
    render();
  });
  search.addEventListener("input", render);
  for (const select of [kind, status, direction, favorites]) select.addEventListener("change", render);
  list.addEventListener("change", event => {
    const select = event.target.closest("[data-library-status]");
    if (!select) return;
    const libraryItems = items().map(item => item.id === select.dataset.libraryStatus ? { ...item, status: select.value, updatedAt: new Date().toISOString() } : item);
    if (savePersonalData({ ...state.personal, libraryItems })) render();
  });
  list.addEventListener("click", event => {
    if (event.target.closest("[data-library-empty-add]")) return openEditor();
    const edit = event.target.closest("[data-library-edit]");
    if (edit) return openEditor(items().find(item => item.id === edit.dataset.libraryEdit));
    const favorite = event.target.closest("[data-library-favorite]");
    if (favorite) {
      const libraryItems = items().map(item => item.id === favorite.dataset.libraryFavorite ? { ...item, favorite: !item.favorite, updatedAt: new Date().toISOString() } : item);
      if (savePersonalData({ ...state.personal, libraryItems })) render();
      return;
    }
    const remove = event.target.closest("[data-library-delete]");
    if (!remove) return;
    const libraryItems = items().filter(item => item.id !== remove.dataset.libraryDelete);
    if (savePersonalData({ ...state.personal, libraryItems })) render();
  });
  document.addEventListener("backup-imported", render);
  document.addEventListener("save-brief-to-library", event => {
    const source = event.detail.item;
    const exists = items().find(item => item.url === source.url);
    if (exists) return openEditor(exists);
    openEditor({
      title: source.title, kind: source.kind === "研究论文" ? "论文" : source.kind === "开源发布" ? "代码仓库" : "文章",
      direction: source.category.includes("后训练") || source.category === "RSI" ? "后训练 / RL" : source.category.includes("Agent") ? "Agent" : source.category.includes("多模态") ? "多模态" : "大模型",
      status: "待读", url: source.url, content: [source.tldr, source.summary].filter(Boolean).join("\n\n"),
      company: "", note: ""
    });
    selectMainTab("library");
  });
  document.addEventListener("save-item-to-library", event => {
    const source = event.detail;
    const existing = source.url && items().find(item => item.url === source.url);
    if (existing) return openEditor(existing);
    selectMainTab("library");
    openEditor({ ...source, status: "待读", tags: source.tags || [], favorite: false });
  });
  render();
})();
