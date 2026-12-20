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
  const fileInput = document.querySelector("#library-file");
  const reader = document.querySelector("#library-reader-dialog");
  const readerTitle = document.querySelector("#library-reader-title");
  const readerMeta = document.querySelector("#library-reader-meta");
  const readerContent = document.querySelector("#library-reader-content");
  const readerSource = document.querySelector("#library-reader-source");
  const statuses = ["待读", "在看", "已整理"];
  let editingId = "";
  let selectedFileName = "";
  const maxFileBytes = 25 * 1024 * 1024;
  const maxTextLength = 40000;
  let parserPromises = {};

  function loadScript(key, url, globalName) {
    if (window[globalName]) return Promise.resolve(window[globalName]);
    if (!parserPromises[key]) parserPromises[key] = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = url;
      script.async = true;
      script.onload = () => window[globalName] ? resolve(window[globalName]) : reject(new Error("解析组件未能启动"));
      script.onerror = () => reject(new Error("解析组件加载失败，请检查网络后重试"));
      document.head.append(script);
    });
    return parserPromises[key];
  }

  async function extractFile(file) {
    const ext = file.name.split(".").pop().toLowerCase();
    if (["md", "markdown", "txt"].includes(ext)) return { text: await file.text(), kind: "个人笔记" };
    if (ext === "pdf") {
      const pdfjsLib = await loadScript("pdf", "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", "pdfjsLib");
      pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
      const pages = [];
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        pages.push(`—— 第 ${pageNumber} 页 ——\n${content.items.map(item => item.str || "").join(" ")}`);
      }
      return { text: pages.join("\n\n"), kind: "个人笔记" };
    }
    if (ext === "docx") {
      const mammoth = await loadScript("docx", "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js", "mammoth");
      const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      return { text: result.value, kind: "个人笔记" };
    }
    if (ext === "pptx") {
      const JSZip = await loadScript("pptx", "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js", "JSZip");
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const slideNames = Object.keys(zip.files).filter(name => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
        .sort((a, b) => Number(a.match(/slide(\d+)/i)[1]) - Number(b.match(/slide(\d+)/i)[1]));
      const slides = [];
      for (const [index, name] of slideNames.entries()) {
        const xml = new DOMParser().parseFromString(await zip.files[name].async("string"), "application/xml");
        const text = [...xml.getElementsByTagNameNS("http://schemas.openxmlformats.org/drawingml/2006/main", "t")]
          .map(node => node.textContent).filter(Boolean).join("\n");
        slides.push(`—— 第 ${index + 1} 页 ——\n${text}`);
      }
      return { text: slides.join("\n\n"), kind: "个人笔记" };
    }
    throw new Error("暂不支持这种格式。请使用 MD、PDF、DOCX 或 PPTX 文件。");
  }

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
      ${item.fileName ? `<p class="library-note"><strong>本地文件</strong> ${escapeHtml(item.fileName)}</p>` : ""}
      ${item.content ? `<p class="library-content-preview">${escapeHtml(item.content.length > 360 ? `${item.content.slice(0, 360)}…` : item.content)}</p>` : ""}
      ${item.note ? `<p class="library-note"><strong>我的笔记</strong> ${escapeHtml(item.note)}</p>` : ""}
      <div class="library-card-actions"><span>更新于 ${escapeHtml(formatDate(item.updatedAt || item.createdAt) || "—")}</span>${item.content ? `<button class="text-button" type="button" data-library-read="${escapeHtml(item.id)}">阅读</button>` : ""}<button class="text-button" type="button" data-library-favorite="${escapeHtml(item.id)}" aria-pressed="${Boolean(item.favorite)}">${item.favorite ? "★ 已收藏" : "☆ 收藏"}</button><button class="text-button" type="button" data-library-edit="${escapeHtml(item.id)}">编辑</button><button class="text-button library-delete" type="button" data-library-delete="${escapeHtml(item.id)}">删除</button></div>
    </article>`).join("") : `<div class="library-empty"><h2>${items().length ? "没有符合筛选条件的资料" : "资料库还是空的"}</h2><p>${items().length ? "试试清除关键词或放宽筛选。" : "把论文、文章、视频、岗位 JD 或自己的学习笔记收进来，之后可以按方向和状态找回。"}</p>${items().length ? "" : '<button class="action-button primary" type="button" data-library-empty-add>收录第一条资料</button>'}</div>`;
  }

  function openEditor(item = null) {
    editingId = item?.id || "";
    selectedFileName = item?.fileName || "";
    form.reset();
    fileInput.value = "";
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
      fileName: selectedFileName,
      tags: [...new Set(data.tags.split(/[，、,]/).map(tag => tag.trim()).filter(Boolean))].slice(0, 20),
      favorite: Boolean(previous?.favorite),
      createdAt: previous?.createdAt || now, updatedAt: now
    };
    const libraryItems = previous ? items().map(row => row.id === editingId ? item : row) : [...items(), item];
    if (!savePersonalData({ ...state.personal, libraryItems })) return;
    dialog.close();
    render();
  });
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (file.size > maxFileBytes) {
      error.textContent = "文件超过 25 MB，请压缩文件或拆分后再导入。";
      fileInput.value = "";
      return;
    }
    error.textContent = "正在本机解析文件…";
    form.querySelector('[type="submit"]').disabled = true;
    try {
      const parsed = await extractFile(file);
      const content = parsed.text.replace(/\u0000/g, "").trim();
      if (!content) throw new Error("没有提取到可阅读文字。PDF 可能是扫描图片，暂不支持 OCR。旧版 .doc/.ppt 请另存为 .docx/.pptx。");
      const truncated = content.length > maxTextLength;
      const truncationNote = "\n\n[内容较长，已截取前 40,000 字符]";
      form.elements.content.value = truncated ? `${content.slice(0, maxTextLength - truncationNote.length)}${truncationNote}` : content;
      form.elements.kind.value = parsed.kind;
      if (!form.elements.title.value.trim()) form.elements.title.value = file.name.replace(/\.[^.]+$/, "");
      selectedFileName = file.name;
      error.textContent = truncated ? "文件已导入，但资料库最多保存 40,000 字符。超出部分不会保存，建议拆分文件后再导入。" : `已提取 ${content.length.toLocaleString()} 个字符，保存后可在资料卡片中阅读。`;
    } catch (cause) {
      error.textContent = cause?.message || "文件解析失败，请尝试转换为 PDF、DOCX、PPTX 或 Markdown。";
      selectedFileName = "";
    } finally {
      form.querySelector('[type="submit"]').disabled = false;
    }
  });
  reader.querySelector(".dialog-close").addEventListener("click", () => reader.close());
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
    const read = event.target.closest("[data-library-read]");
    if (read) {
      const item = items().find(row => row.id === read.dataset.libraryRead);
      if (!item) return;
      readerTitle.textContent = item.title;
      readerMeta.textContent = [item.fileName, item.kind, item.direction].filter(Boolean).join(" · ");
      readerContent.textContent = item.content || "";
      readerSource.hidden = !item.url;
      if (item.url) readerSource.href = item.url;
      reader.showModal();
      return;
    }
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
