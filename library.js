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
  const dropzone = document.querySelector("#library-dropzone");
  const fileStatus = document.querySelector("#library-file-status");
  const reader = document.querySelector("#library-reader-view");
  const readerTitle = document.querySelector("#library-reader-title");
  const readerMeta = document.querySelector("#library-reader-meta");
  const readerContent = document.querySelector("#library-reader-content");
  const readerSource = document.querySelector("#library-reader-source");
  const readerToc = document.querySelector("#library-reader-toc");
  const readerProgress = document.querySelector("#library-reader-progress-fill");
  const reviewPane = document.querySelector("#library-review-pane");
  const reviewCardElement = document.querySelector("#library-review-card");
  const reviewEditor = document.querySelector("#library-review-editor");
  const reviewForm = document.querySelector("#library-review-form");
  const reviewError = document.querySelector("#library-review-error");
  const statuses = ["待读", "在看", "已整理"];
  let editingId = "";
  let selectedFileName = "";
  const maxFileBytes = 25 * 1024 * 1024;
  const maxTextLength = 40000;
  let parserPromises = {};
  let activeReaderItemId = "";
  let activeReviewIndex = 0;
  let reviewAnswerVisible = false;
  let progressSaveTimer = 0;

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

  function addStylesheet(url) {
    if ([...document.styleSheets].some(sheet => sheet.href === url)) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = url;
    document.head.append(link);
  }

  function makeHeadingId(text, index) {
    const slug = text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 55);
    return `library-heading-${index}-${slug || "section"}`;
  }

  function buildReaderToc() {
    const headings = [...readerContent.querySelectorAll("h1,h2,h3,h4")];
    headings.forEach((heading, index) => {
      heading.id = makeHeadingId(heading.textContent, index);
    });
    readerToc.innerHTML = headings.length ? headings.map((heading, index) =>
      `<a class="library-toc-level-${heading.tagName.slice(1)}" href="#${heading.id}" data-reader-heading="${index}">${escapeHtml(heading.textContent)}</a>`
    ).join("") : '<p class="library-toc-empty">这份资料没有可识别的标题</p>';
  }

  async function renderReaderContent(item) {
    const isMarkdown = /\.(md|markdown)$/i.test(item.fileName || "");
    if (isMarkdown) {
      const marked = await loadScript("marked", "https://cdnjs.cloudflare.com/ajax/libs/marked/12.0.2/marked.min.js", "marked");
      const purifier = await loadScript("purifier", "https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.2.4/purify.min.js", "DOMPurify");
      const markdown = typeof marked.parse === "function" ? marked.parse(item.content, { gfm: true, breaks: false }) : marked(item.content);
      readerContent.innerHTML = purifier.sanitize(markdown, { USE_PROFILES: { html: true }, ADD_ATTR: ["target", "rel"] });
      readerContent.querySelectorAll("a[href]").forEach(link => {
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      });
      if (/\$\$?|\\\[|\\\(/.test(item.content)) {
        try {
          addStylesheet("https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.11/katex.min.css");
          await loadScript("katex", "https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.11/katex.min.js", "katex");
          await loadScript("katex-auto", "https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.11/contrib/auto-render.min.js", "renderMathInElement");
          window.renderMathInElement(readerContent, { delimiters: [{ left: "$$", right: "$$", display: true }, { left: "$", right: "$", display: false }, { left: "\\[", right: "\\]", display: true }, { left: "\\(", right: "\\)", display: false }], throwOnError: false });
        } catch { /* The Markdown remains readable if math assets are unavailable. */ }
      }
    } else {
      readerContent.replaceChildren();
      const plain = document.createElement("pre");
      plain.className = "library-reader-plain";
      plain.textContent = item.content || "";
      readerContent.append(plain);
    }
    buildReaderToc();
    readerContent.scrollTop = Math.round((item.readingProgress || 0) * Math.max(0, readerContent.scrollHeight - readerContent.clientHeight));
    updateReaderProgress();
  }

  function currentReaderItem() {
    return items().find(item => item.id === activeReaderItemId);
  }

  function updateReaderProgress() {
    const range = readerContent.scrollHeight - readerContent.clientHeight;
    const progress = range > 0 ? Math.min(1, Math.max(0, readerContent.scrollTop / range)) : 0;
    readerProgress.style.width = `${Math.round(progress * 100)}%`;
    clearTimeout(progressSaveTimer);
    progressSaveTimer = setTimeout(() => {
      const current = currentReaderItem();
      if (!current || Math.abs((current.readingProgress || 0) - progress) < 0.01) return;
      savePersonalData({ ...state.personal, libraryItems: items().map(item => item.id === activeReaderItemId ? { ...item, readingProgress: progress } : item) });
    }, 350);
  }

  function reviewCards() {
    return currentReaderItem()?.reviewCards || [];
  }

  function renderReviewCard() {
    const cards = reviewCards();
    document.querySelector("#library-reader-review-count").textContent = String(cards.length);
    if (!cards.length) {
      reviewCardElement.innerHTML = '<div class="library-review-empty"><h3>还没有复习卡</h3><p>阅读时选中一段重点，点“做复习卡”，把它变成随时可回想的问题。</p><button class="action-button primary" type="button" data-review-first>创建第一张</button></div>';
      document.querySelector("#library-review-position").textContent = "0 张卡片";
      document.querySelector("#library-review-reveal").hidden = true;
      document.querySelector("#library-review-again").hidden = true;
      document.querySelector("#library-review-mastered").hidden = true;
      return;
    }
    activeReviewIndex = Math.max(0, Math.min(activeReviewIndex, cards.length - 1));
    const card = cards[activeReviewIndex];
    reviewCardElement.innerHTML = `<div class="library-review-status">${card.status === "mastered" ? "已掌握" : "待复习"}</div><h2>${escapeHtml(card.question)}</h2>${reviewAnswerVisible ? `<div class="library-review-answer"><strong>答案要点</strong><p>${escapeHtml(card.answer)}</p></div>` : "<p class=\"library-review-prompt\">先在心里组织答案，再翻开对照。</p>"}<div class="library-review-card-actions"><button class="text-button" type="button" data-review-edit="${escapeHtml(card.id)}">编辑</button><button class="text-button library-delete" type="button" data-review-delete="${escapeHtml(card.id)}">删除</button></div>`;
    document.querySelector("#library-review-position").textContent = `${activeReviewIndex + 1} / ${cards.length}`;
    document.querySelector("#library-review-reveal").hidden = reviewAnswerVisible;
    document.querySelector("#library-review-again").hidden = !reviewAnswerVisible;
    document.querySelector("#library-review-mastered").hidden = !reviewAnswerVisible;
  }

  function showReviewMode(show = true) {
    readerContent.hidden = show;
    document.querySelector(".library-reader-sidebar").hidden = show;
    reviewPane.hidden = !show;
    document.querySelector("#library-reader-review-mode").textContent = show ? "回到正文" : `复习卡片 ${reviewCards().length}`;
    if (show) renderReviewCard();
  }

  function openReviewEditor(card = null, selection = "") {
    reviewForm.reset();
    reviewError.textContent = "";
    reviewForm.elements.question.value = card?.question || "";
    reviewForm.elements.answer.value = card?.answer || selection;
    reviewForm.dataset.editingId = card?.id || "";
    document.querySelector("#library-review-editor-title").textContent = card ? "编辑复习卡" : "新增复习卡";
    reviewEditor.showModal();
    reviewForm.elements.question.focus();
  }

  function saveReviewCards(nextCards) {
    const updated = items().map(item => item.id === activeReaderItemId ? { ...item, reviewCards: nextCards, updatedAt: new Date().toISOString() } : item);
    return savePersonalData({ ...state.personal, libraryItems: updated });
  }

  async function openReader(item, startReview = false) {
    activeReaderItemId = item.id;
    activeReviewIndex = 0;
    reviewAnswerVisible = false;
    readerTitle.textContent = item.title;
    readerMeta.textContent = [item.fileName || item.kind, item.direction].filter(Boolean).join("  /  ");
    readerSource.hidden = !item.url;
    if (item.url) readerSource.href = item.url;
    readerContent.hidden = false;
    reviewPane.hidden = true;
    document.querySelector(".library-reader-sidebar").hidden = false;
    document.querySelector("#library-reader-review-mode").textContent = `复习卡片 ${item.reviewCards?.length || 0}`;
    document.querySelector("#library-reader-add-card").disabled = false;
    root.classList.add("is-reading");
    reader.hidden = false;
    try {
      await renderReaderContent(item);
    } catch {
      readerContent.replaceChildren();
      const plain = document.createElement("pre");
      plain.className = "library-reader-plain";
      plain.textContent = item.content || "";
      readerContent.append(plain);
      buildReaderToc();
    }
    if (startReview) showReviewMode(true);
  }

  function exitReader() {
    clearTimeout(progressSaveTimer);
    const range = readerContent.scrollHeight - readerContent.clientHeight;
    const progress = range > 0 ? Math.min(1, Math.max(0, readerContent.scrollTop / range)) : 0;
    if (currentReaderItem() && Math.abs((currentReaderItem().readingProgress || 0) - progress) >= 0.01) {
      savePersonalData({ ...state.personal, libraryItems: items().map(item => item.id === activeReaderItemId ? { ...item, readingProgress: progress } : item) });
    }
    reader.hidden = true;
    root.classList.remove("is-reading");
    render();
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
      <div class="library-card-top"><div class="library-tags"><span>${escapeHtml(item.kind)}</span><span>${escapeHtml(item.direction)}</span>${item.company ? `<span>${escapeHtml(item.company)}</span>` : ""}${item.fileName ? `<span>进度 ${Math.round((item.readingProgress || 0) * 100)}%</span>` : ""}${item.reviewCards?.length ? `<span>复习卡 ${item.reviewCards.length}</span>` : ""}${(item.tags || []).map(tag => `<span>${escapeHtml(tag)}</span>`).join("")}</div>
      <label class="select-wrap library-status"><span class="sr-only">资料状态</span><select data-library-status="${escapeHtml(item.id)}">${statuses.map(value => `<option${value === item.status ? " selected" : ""}>${value}</option>`).join("")}</select></label></div>
      <h2>${item.url ? `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)} <span aria-hidden="true">↗</span></a>` : escapeHtml(item.title)}</h2>
      ${item.fileName ? `<p class="library-note"><strong>本地文件</strong> ${escapeHtml(item.fileName)}</p>` : ""}
      ${item.content ? `<p class="library-content-preview">${escapeHtml(item.content.length > 360 ? `${item.content.slice(0, 360)}…` : item.content)}</p>` : ""}
      ${item.note ? `<p class="library-note"><strong>我的笔记</strong> ${escapeHtml(item.note)}</p>` : ""}
      <div class="library-card-actions"><span>更新于 ${escapeHtml(formatDate(item.updatedAt || item.createdAt) || "—")}</span>${item.content ? `<button class="text-button" type="button" data-library-read="${escapeHtml(item.id)}">阅读</button>` : ""}${item.reviewCards?.length ? `<button class="text-button" type="button" data-library-review="${escapeHtml(item.id)}">复习 ${item.reviewCards.length}</button>` : ""}<button class="text-button" type="button" data-library-favorite="${escapeHtml(item.id)}" aria-pressed="${Boolean(item.favorite)}">${item.favorite ? "★ 已收藏" : "☆ 收藏"}</button><button class="text-button" type="button" data-library-edit="${escapeHtml(item.id)}">编辑</button><button class="text-button library-delete" type="button" data-library-delete="${escapeHtml(item.id)}">删除</button></div>
    </article>`).join("") : `<div class="library-empty"><h2>${items().length ? "没有符合筛选条件的资料" : "资料库还是空的"}</h2><p>${items().length ? "试试清除关键词或放宽筛选。" : "把论文、文章、视频、岗位 JD 或自己的学习笔记收进来，之后可以按方向和状态找回。"}</p>${items().length ? "" : '<button class="action-button primary" type="button" data-library-empty-add>收录第一条资料</button>'}</div>`;
  }

  function openEditor(item = null) {
    editingId = item?.id || "";
    selectedFileName = item?.fileName || "";
    form.reset();
    fileInput.value = "";
    dropzone.classList.remove("is-loading", "is-ready", "has-error");
    fileStatus.textContent = "单个文件最大 25 MB · 仅提取文字 · 文件留在本机";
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
      readingProgress: previous?.readingProgress || 0,
      reviewCards: previous?.reviewCards || [],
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
    const previousFileName = selectedFileName;
    if (file.size > maxFileBytes) {
      fileStatus.textContent = `${file.name} 超过 25 MB，请压缩或拆分后再导入。`;
      dropzone.classList.remove("is-loading", "is-ready");
      dropzone.classList.add("has-error");
      return;
    }
    error.textContent = "";
    fileStatus.textContent = `正在本机读取 ${file.name}…`;
    dropzone.classList.remove("is-ready", "has-error");
    dropzone.classList.add("is-loading");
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
      fileStatus.textContent = truncated ? `${file.name} · 已提取 ${content.length.toLocaleString()} 字，当前单条最多保存 40,000 字符` : `${file.name} · 已提取 ${content.length.toLocaleString()} 字，可以保存并开始阅读`;
      dropzone.classList.remove("is-loading", "has-error");
      dropzone.classList.add("is-ready");
    } catch (cause) {
      fileStatus.textContent = cause?.message || "读取失败，请尝试转换为 PDF、DOCX、PPTX 或 Markdown。";
      dropzone.classList.remove("is-loading", "is-ready");
      dropzone.classList.add("has-error");
      selectedFileName = previousFileName;
    } finally {
      form.querySelector('[type="submit"]').disabled = false;
    }
  });
  document.querySelector("#library-file-browse").addEventListener("click", () => fileInput.click());
  for (const eventName of ["dragenter", "dragover"]) dropzone.addEventListener(eventName, event => {
    event.preventDefault();
    dropzone.classList.add("is-dragging");
  });
  for (const eventName of ["dragleave", "dragend"]) dropzone.addEventListener(eventName, () => dropzone.classList.remove("is-dragging"));
  dropzone.addEventListener("drop", event => {
    event.preventDefault();
    dropzone.classList.remove("is-dragging");
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    fileInput.files = transfer.files;
    fileInput.dispatchEvent(new Event("change", { bubbles: true }));
  });
  document.querySelector("#library-reader-back").addEventListener("click", exitReader);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !reader.hidden && !reviewEditor.open) exitReader();
  });
  readerContent.addEventListener("scroll", updateReaderProgress, { passive: true });
  readerToc.addEventListener("click", event => {
    const link = event.target.closest("[data-reader-heading]");
    if (!link) return;
    event.preventDefault();
    readerContent.querySelectorAll("h1,h2,h3,h4")[Number(link.dataset.readerHeading)]?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  document.querySelector("#library-reader-add-card").addEventListener("click", () => {
    const selected = window.getSelection();
    const selection = selected?.anchorNode && readerContent.contains(selected.anchorNode) ? selected.toString().trim() : "";
    openReviewEditor(null, selection);
  });
  document.querySelector("#library-reader-review-mode").addEventListener("click", () => showReviewMode(readerContent.hidden ? false : true));
  document.querySelector("#library-review-reveal").addEventListener("click", () => { reviewAnswerVisible = true; renderReviewCard(); });
  document.querySelector("#library-review-prev").addEventListener("click", () => { activeReviewIndex = (activeReviewIndex - 1 + reviewCards().length) % reviewCards().length; reviewAnswerVisible = false; renderReviewCard(); });
  document.querySelector("#library-review-next").addEventListener("click", () => { activeReviewIndex = (activeReviewIndex + 1) % reviewCards().length; reviewAnswerVisible = false; renderReviewCard(); });
  reviewCardElement.addEventListener("click", event => {
    if (event.target.closest("[data-review-first]")) return openReviewEditor();
    const edit = event.target.closest("[data-review-edit]");
    if (edit) return openReviewEditor(reviewCards().find(card => card.id === edit.dataset.reviewEdit));
    const remove = event.target.closest("[data-review-delete]");
    if (remove && saveReviewCards(reviewCards().filter(card => card.id !== remove.dataset.reviewDelete))) renderReviewCard();
  });
  for (const [buttonId, nextStatus] of [["library-review-again", "review"], ["library-review-mastered", "mastered"]]) {
    document.querySelector(`#${buttonId}`).addEventListener("click", () => {
      const cards = reviewCards().map((card, index) => index === activeReviewIndex ? { ...card, status: nextStatus, reviewedAt: new Date().toISOString() } : card);
      if (saveReviewCards(cards)) { activeReviewIndex = cards.length > 1 ? (activeReviewIndex + 1) % cards.length : 0; reviewAnswerVisible = false; renderReviewCard(); }
    });
  }
  reviewEditor.querySelector(".dialog-close").addEventListener("click", () => reviewEditor.close());
  document.querySelector("#library-review-cancel").addEventListener("click", () => reviewEditor.close());
  reviewForm.addEventListener("submit", event => {
    event.preventDefault();
    const question = reviewForm.elements.question.value.trim();
    const answer = reviewForm.elements.answer.value.trim();
    if (!question || !answer) { reviewError.textContent = "问题和答案都需要填写。"; return; }
    const editingId = reviewForm.dataset.editingId;
    const cards = reviewCards();
    const existing = cards.find(card => card.id === editingId);
    const card = { id: existing?.id || `review-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`, question, answer, status: existing?.status || "review", createdAt: existing?.createdAt || new Date().toISOString() };
    const nextCards = existing ? cards.map(row => row.id === editingId ? card : row) : [...cards, card];
    if (saveReviewCards(nextCards)) {
      reviewEditor.close();
      renderReviewCard();
      showReviewMode(true);
    }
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
    const read = event.target.closest("[data-library-read]");
    if (read) {
      const item = items().find(row => row.id === read.dataset.libraryRead);
      if (item) void openReader(item);
      return;
    }
    const review = event.target.closest("[data-library-review]");
    if (review) {
      const item = items().find(row => row.id === review.dataset.libraryReview);
      if (item) void openReader(item, true);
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
