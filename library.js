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
  const readerBody = document.querySelector("#library-reader-document-body");
  const documentControls = document.querySelector("#library-document-controls");
  const documentPageLabel = document.querySelector("#library-document-page");
  const pdfCanvas = document.createElement("canvas");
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
  let selectedFile = null;
  const maxFileBytes = 25 * 1024 * 1024;
  const maxTextLength = 40000;
  let parserPromises = {};
  let fileDatabasePromise = null;
  let activePdf = null;
  let currentPdfPage = 1;
  let pdfZoom = 1;
  let pdfRenderTask = null;
  let pptSlides = [];
  let currentPptSlide = 0;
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

  function openFileDatabase() {
    if (!window.indexedDB) return Promise.reject(new Error("此浏览器未开放本地文件存储。文字仍可保存，原文件无法保留。"));
    if (!fileDatabasePromise) fileDatabasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open("intern-radar-library-files", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("files");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("本地文件存储打开失败"));
      request.onblocked = () => reject(new Error("本地文件存储正被另一个标签页占用，请关闭重复页面后重试。"));
    });
    return fileDatabasePromise;
  }

  async function storeOriginalFile(id, file) {
    const db = await openFileDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction("files", "readwrite");
      transaction.objectStore("files").put({ blob: file, name: file.name, type: file.type }, id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error("原文件保存失败"));
      transaction.onabort = () => reject(transaction.error || new Error("原文件保存已取消"));
    });
  }

  async function loadOriginalFile(id) {
    const db = await openFileDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction("files", "readonly").objectStore("files").get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error("本地原文件读取失败"));
    });
  }

  async function removeOriginalFile(id) {
    const db = await openFileDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction("files", "readwrite");
      transaction.objectStore("files").delete(id);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error("本地原文件删除失败"));
    });
  }

  async function extractFile(file) {
    const ext = file.name.split(".").pop().toLowerCase();
    if (["md", "markdown", "txt"].includes(ext)) return { text: await file.text(), kind: "个人笔记" };
    if (ext === "pdf") {
      const pdfjsLib = await loadScript("pdf", "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", "pdfjsLib");
      pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
      const pages = [];
      let hasText = false;
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        const pageText = content.items.map(item => item.str || "").join(" ");
        if (pageText.trim()) hasText = true;
        pages.push(`—— 第 ${pageNumber} 页 ——\n${pageText}`);
      }
      await pdf.destroy();
      return { text: pages.join("\n\n"), kind: "个人笔记", hasText };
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
    const headings = [...readerBody.querySelectorAll("h1,h2,h3,h4")];
    headings.forEach((heading, index) => {
      heading.id = makeHeadingId(heading.textContent, index);
    });
    readerToc.innerHTML = headings.length ? headings.map((heading, index) =>
      `<a class="library-toc-level-${heading.tagName.slice(1)}" href="#${heading.id}" data-reader-heading="${index}">${escapeHtml(heading.textContent)}</a>`
    ).join("") : '<p class="library-toc-empty">这份资料没有可识别的标题</p>';
  }

  function setSafeReaderHtml(html, purifier) {
    readerBody.innerHTML = purifier.sanitize(html, { USE_PROFILES: { html: true }, ADD_ATTR: ["target", "rel"] });
    readerBody.querySelectorAll("a[href]").forEach(link => {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    });
  }

  function setPlainReaderText(text) {
    const plain = document.createElement("pre");
    plain.className = "library-reader-plain";
    plain.textContent = text || "";
    readerBody.replaceChildren(plain);
  }

  async function renderPdfPage() {
    if (!activePdf) return;
    pdfRenderTask?.cancel();
    const page = await activePdf.getPage(currentPdfPage);
    const availableWidth = Math.max(320, readerContent.clientWidth - 58);
    const fitScale = Math.min(1.5, availableWidth / page.getViewport({ scale: 1 }).width);
    const cssScale = fitScale * pdfZoom;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const cssViewport = page.getViewport({ scale: cssScale });
    const viewport = page.getViewport({ scale: cssScale * ratio });
    pdfCanvas.width = Math.ceil(viewport.width);
    pdfCanvas.height = Math.ceil(viewport.height);
    pdfCanvas.style.width = `${cssViewport.width}px`;
    pdfCanvas.style.height = `${cssViewport.height}px`;
    const container = document.createElement("div");
    container.className = "library-pdf-sheet";
    container.append(pdfCanvas);
    readerBody.replaceChildren(container);
    pdfRenderTask = page.render({ canvasContext: pdfCanvas.getContext("2d"), viewport });
    try { await pdfRenderTask.promise; } catch (cause) { if (cause?.name !== "RenderingCancelledException") throw cause; }
    documentPageLabel.textContent = `${currentPdfPage} / ${activePdf.numPages}`;
    document.querySelector("#library-document-prev").disabled = currentPdfPage <= 1;
    document.querySelector("#library-document-next").disabled = currentPdfPage >= activePdf.numPages;
    document.querySelector("#library-document-zoom").textContent = `${Math.round(pdfZoom * 100)}%`;
    readerContent.scrollTop = 0;
    updateReaderProgress();
  }

  function renderPptSlide() {
    const text = pptSlides[currentPptSlide] || "";
    readerBody.innerHTML = `<section class="library-ppt-slide"><div class="library-ppt-slide-number">幻灯片 ${currentPptSlide + 1}</div><h1>${escapeHtml(text.split("\n").find(Boolean) || `第 ${currentPptSlide + 1} 页`)}</h1><pre>${escapeHtml(text.replace(/^.*\n/, ""))}</pre></section>`;
    readerToc.innerHTML = pptSlides.map((slide, index) => `<a href="#" data-reader-slide="${index}"${index === currentPptSlide ? ' aria-current="page"' : ""}>${escapeHtml((slide.split("\n").find(Boolean) || `第 ${index + 1} 页`).slice(0, 80))}</a>`).join("");
    documentPageLabel.textContent = `${currentPptSlide + 1} / ${pptSlides.length}`;
    document.querySelector("#library-document-prev").disabled = currentPptSlide <= 0;
    document.querySelector("#library-document-next").disabled = currentPptSlide >= pptSlides.length - 1;
    document.querySelector("#library-document-zoom-out").hidden = true;
    document.querySelector("#library-document-zoom-in").hidden = true;
    document.querySelector("#library-document-fit").hidden = true;
    document.querySelector("#library-document-zoom").hidden = true;
    readerContent.scrollTop = 0;
    updateReaderProgress();
  }

  async function renderReaderContent(item, original = null) {
    if (activePdf) {
      pdfRenderTask?.cancel();
      await activePdf.destroy();
    }
    activePdf = null;
    pdfRenderTask?.cancel();
    pdfRenderTask = null;
    pptSlides = [];
    documentControls.hidden = true;
    readerContent.classList.remove("has-pdf");
    readerBody.replaceChildren();
    const ext = (item.fileName || "").split(".").pop().toLowerCase();
    if (ext === "pdf" && original?.blob) {
      const pdfjsLib = await loadScript("pdf", "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", "pdfjsLib");
      pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      activePdf = await pdfjsLib.getDocument({ data: new Uint8Array(await original.blob.arrayBuffer()) }).promise;
      currentPdfPage = Math.min(activePdf.numPages, Math.max(1, Math.round((item.readingProgress || 0) * Math.max(0, activePdf.numPages - 1)) + 1));
      pdfZoom = 1;
      readerContent.classList.add("has-pdf");
      documentControls.hidden = false;
      readerToc.innerHTML = '<p class="library-toc-empty">使用上方翻页控件阅读 PDF 原页</p>';
      document.querySelector("#library-document-zoom-out").hidden = false;
      document.querySelector("#library-document-zoom-in").hidden = false;
      document.querySelector("#library-document-fit").hidden = false;
      document.querySelector("#library-document-zoom").hidden = false;
      await renderPdfPage();
      return;
    }
    if (ext === "docx" && original?.blob) {
      const mammoth = await loadScript("docx", "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js", "mammoth");
      const purifier = await loadScript("purifier", "https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.2.4/purify.min.js", "DOMPurify");
      const result = await mammoth.convertToHtml({ arrayBuffer: await original.blob.arrayBuffer() });
      setSafeReaderHtml(result.value, purifier);
    } else if (ext === "pdf") {
      const pages = (item.content || "").split(/—— 第 \d+ 页 ——\s*/).filter(Boolean);
      readerBody.innerHTML = pages.length ? pages.map((text, index) => `<section class="library-text-page"><h2>第 ${index + 1} 页</h2><pre>${escapeHtml(text)}</pre></section>`).join("") : `<p>${escapeHtml(item.content || "这份备份没有可显示的文字内容。")}</p>`;
    } else if (ext === "pptx") {
      pptSlides = (item.content || "").split(/—— 第 \d+ 页 ——\s*/).filter(Boolean);
      if (!pptSlides.length) pptSlides = [item.content || ""];
      currentPptSlide = Math.min(pptSlides.length - 1, Math.round((item.readingProgress || 0) * Math.max(0, pptSlides.length - 1)));
      documentControls.hidden = false;
      renderPptSlide();
      buildReaderToc();
      return;
    } else if (/\.(md|markdown)$/i.test(item.fileName || "")) {
      const marked = await loadScript("marked", "https://cdnjs.cloudflare.com/ajax/libs/marked/12.0.2/marked.min.js", "marked");
      const purifier = await loadScript("purifier", "https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.2.4/purify.min.js", "DOMPurify");
      const markdown = typeof marked.parse === "function" ? marked.parse(item.content, { gfm: true, breaks: false }) : marked(item.content);
      setSafeReaderHtml(markdown, purifier);
      if (/\$\$?|\\\[|\\\(/.test(item.content)) {
        try {
          addStylesheet("https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.11/katex.min.css");
          await loadScript("katex", "https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.11/katex.min.js", "katex");
          await loadScript("katex-auto", "https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.11/contrib/auto-render.min.js", "renderMathInElement");
          window.renderMathInElement(readerBody, { delimiters: [{ left: "$$", right: "$$", display: true }, { left: "$", right: "$", display: false }, { left: "\\[", right: "\\]", display: true }, { left: "\\(", right: "\\)", display: false }], throwOnError: false });
        } catch { /* The Markdown remains readable if math assets are unavailable. */ }
      }
    } else {
      setPlainReaderText(item.content || "");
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
    const progress = activePdf ? (activePdf.numPages > 1 ? (currentPdfPage - 1) / (activePdf.numPages - 1) : 0)
      : pptSlides.length > 1 ? currentPptSlide / (pptSlides.length - 1)
        : range > 0 ? Math.min(1, Math.max(0, readerContent.scrollTop / range)) : 0;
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
    const topbarHeight = document.querySelector(".topbar").getBoundingClientRect().height;
    document.body.style.setProperty("--reader-topbar-height", `${topbarHeight}px`);
    document.body.classList.add("library-reading-mode");
    root.classList.add("is-reading");
    reader.hidden = false;
    readerBody.innerHTML = '<p class="library-reader-loading">正在打开资料…</p>';
    let original = null;
    if (item.originalStored) {
      try { original = await loadOriginalFile(item.id); } catch { original = null; }
      if (!original?.blob) {
        const fallbackItem = { ...item, originalStored: false };
        savePersonalData({ ...state.personal, libraryItems: items().map(row => row.id === item.id ? fallbackItem : row) });
        item = fallbackItem;
      }
    }
    readerMeta.textContent = [item.fileName || item.kind, item.direction, original?.blob ? "原件保存在本机" : item.fileName ? "文字阅读" : ""].filter(Boolean).join("  /  ");
    document.querySelector("#library-reader-download").hidden = !original?.blob;
    readerSource.hidden = !item.url;
    if (item.url) readerSource.href = item.url;
    readerContent.hidden = false;
    reviewPane.hidden = true;
    document.querySelector(".library-reader-sidebar").hidden = false;
    document.querySelector("#library-reader-review-mode").textContent = `复习卡片 ${item.reviewCards?.length || 0}`;
    document.querySelector("#library-reader-add-card").disabled = false;
    try {
      await renderReaderContent(item, original);
    } catch {
      pdfRenderTask?.cancel();
      if (activePdf) void activePdf.destroy();
      activePdf = null;
      documentControls.hidden = true;
      setPlainReaderText(item.content || "");
      buildReaderToc();
    }
    if (startReview) showReviewMode(true);
  }

  function exitReader() {
    clearTimeout(progressSaveTimer);
    const range = readerContent.scrollHeight - readerContent.clientHeight;
    const progress = activePdf ? (activePdf.numPages > 1 ? (currentPdfPage - 1) / (activePdf.numPages - 1) : 0)
      : pptSlides.length > 1 ? currentPptSlide / (pptSlides.length - 1)
        : range > 0 ? Math.min(1, Math.max(0, readerContent.scrollTop / range)) : 0;
    if (!readerContent.hidden && currentReaderItem() && Math.abs((currentReaderItem().readingProgress || 0) - progress) >= 0.01) {
      savePersonalData({ ...state.personal, libraryItems: items().map(item => item.id === activeReaderItemId ? { ...item, readingProgress: progress } : item) });
    }
    reader.hidden = true;
    pdfRenderTask?.cancel();
    if (activePdf) void activePdf.destroy();
    activePdf = null;
    pptSlides = [];
    root.classList.remove("is-reading");
    document.body.classList.remove("library-reading-mode");
    document.body.style.removeProperty("--reader-topbar-height");
    render();
  }

  function items() {
    return Array.isArray(state.personal.libraryItems) ? state.personal.libraryItems : [];
  }

  function contentPreview(content, fileName) {
    let text = content || "";
    if (/\.(md|markdown)$/i.test(fileName || "")) {
      text = text.replace(/^\s{0,3}#{1,6}\s+/gm, "")
        .replace(/^\s*[-*_]{3,}\s*$/gm, "")
        .replace(/^\s*[-+*]\s+/gm, "• ")
        .replace(/^\s*>\s?/gm, "")
        .replace(/```[^\n]*\n[\s\S]*?```/g, "[代码片段]")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/__([^_]+)__/g, "$1")
        .replace(/\*([^*]+)\*/g, "$1")
        .replace(/~~([^~]+)~~/g, "$1")
        .replace(/^\s*\|[-: |]+\|\s*$/gm, "")
        .replace(/\n{3,}/g, "\n\n");
    }
    return text.trim();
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
    list.innerHTML = filtered.length ? filtered.map(item => {
      const preview = contentPreview(item.content, item.fileName);
      return `<article class="library-card">
      <div class="library-card-top"><div class="library-tags"><span>${escapeHtml(item.kind)}</span><span>${escapeHtml(item.direction)}</span>${item.company ? `<span>${escapeHtml(item.company)}</span>` : ""}${item.fileName ? `<span>进度 ${Math.round((item.readingProgress || 0) * 100)}%</span>` : ""}${item.reviewCards?.length ? `<span>复习卡 ${item.reviewCards.length}</span>` : ""}${(item.tags || []).map(tag => `<span>${escapeHtml(tag)}</span>`).join("")}</div>
      <label class="select-wrap library-status"><span class="sr-only">资料状态</span><select data-library-status="${escapeHtml(item.id)}">${statuses.map(value => `<option${value === item.status ? " selected" : ""}>${value}</option>`).join("")}</select></label></div>
      <h2>${item.url ? `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)} <span aria-hidden="true">↗</span></a>` : escapeHtml(item.title)}</h2>
      ${item.fileName ? `<p class="library-note"><strong>${item.originalStored ? "本机原件" : "本地资料"}</strong> ${escapeHtml(item.fileName)}</p>` : ""}
      ${item.content ? `<p class="library-content-preview">${escapeHtml(preview.slice(0, 360))}${preview.length > 360 ? "…" : ""}</p>` : ""}
      ${item.note ? `<p class="library-note"><strong>我的笔记</strong> ${escapeHtml(item.note)}</p>` : ""}
      <div class="library-card-actions"><span>更新于 ${escapeHtml(formatDate(item.updatedAt || item.createdAt) || "—")}</span>${item.content ? `<button class="text-button" type="button" data-library-read="${escapeHtml(item.id)}">阅读</button>` : ""}${item.reviewCards?.length ? `<button class="text-button" type="button" data-library-review="${escapeHtml(item.id)}">复习 ${item.reviewCards.length}</button>` : ""}<button class="text-button" type="button" data-library-favorite="${escapeHtml(item.id)}" aria-pressed="${Boolean(item.favorite)}">${item.favorite ? "★ 已收藏" : "☆ 收藏"}</button><button class="text-button" type="button" data-library-edit="${escapeHtml(item.id)}">编辑</button><button class="text-button library-delete" type="button" data-library-delete="${escapeHtml(item.id)}">删除</button></div>
    </article>`;
    }).join("") : `<div class="library-empty"><h2>${items().length ? "没有符合筛选条件的资料" : "资料库还是空的"}</h2><p>${items().length ? "试试清除关键词或放宽筛选。" : "把论文、文章、视频、岗位 JD 或自己的学习笔记收进来，之后可以按方向和状态找回。"}</p>${items().length ? "" : '<button class="action-button primary" type="button" data-library-empty-add>收录第一条资料</button>'}</div>`;
  }

  function openEditor(item = null) {
    editingId = item?.id || "";
    selectedFileName = item?.fileName || "";
    selectedFile = null;
    form.reset();
    fileInput.value = "";
    dropzone.classList.remove("is-loading", "is-ready", "has-error");
    fileStatus.textContent = item?.originalStored ? `${item.fileName} · 原件已保存在本机，可再次选择替换` : "单个文件最大 25 MB · 原件保存在本机 · 内容不会上传";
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
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const submitButton = form.querySelector('[type="submit"]');
    if (submitButton.disabled) return;
    submitButton.disabled = true;
    const data = Object.fromEntries(new FormData(form));
    const url = data.url.trim();
    if (url && !httpSource(url)) {
      error.textContent = "链接需使用有效的 http 或 https 地址。";
      submitButton.disabled = false;
      return;
    }
    const now = new Date().toISOString();
    const previous = items().find(item => item.id === editingId);
    const item = {
      id: previous?.id || `library-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`,
      title: data.title.trim(), kind: data.kind, status: data.status, direction: data.direction,
      company: data.company.trim(), url, content: data.content.trim(), note: data.note.trim(),
      fileName: selectedFileName,
      originalStored: Boolean(previous?.originalStored),
      readingProgress: previous?.readingProgress || 0,
      reviewCards: previous?.reviewCards || [],
      tags: [...new Set(data.tags.split(/[，、,]/).map(tag => tag.trim()).filter(Boolean))].slice(0, 20),
      favorite: Boolean(previous?.favorite),
      createdAt: previous?.createdAt || now, updatedAt: now
    };
    let originalSaveError = null;
    if (selectedFile) {
      try {
        await storeOriginalFile(item.id, selectedFile);
        item.originalStored = true;
      } catch (cause) {
        originalSaveError = cause;
        item.originalStored = false;
        fileStatus.textContent = `文字已解析，但原件保存失败：${cause.message}`;
        dropzone.classList.remove("is-ready", "is-loading");
        dropzone.classList.add("has-error");
      }
    }
    const libraryItems = previous ? items().map(row => row.id === editingId ? item : row) : [...items(), item];
    if (!savePersonalData({ ...state.personal, libraryItems })) { submitButton.disabled = false; return; }
    selectedFile = null;
    dialog.close();
    render();
    if (originalSaveError) showFeedback(`资料文字已保存，原文件没有保留。${originalSaveError.message}`, true);
    submitButton.disabled = false;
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
      const ext = file.name.split(".").pop().toLowerCase();
      if (!content && !["pdf", "docx", "pptx"].includes(ext)) throw new Error("没有提取到可阅读文字。旧版 .doc/.ppt 请另存为 .docx/.pptx。");
      const readableContent = content || `[${file.name} 没有可提取的文字内容。原文件会保存在本机，可在阅读器中查看 PDF 原页或 DOCX 原始排版。]`;
      const truncated = readableContent.length > maxTextLength;
      const truncationNote = "\n\n[内容较长，已截取前 40,000 字符]";
      form.elements.content.value = truncated ? `${readableContent.slice(0, maxTextLength - truncationNote.length)}${truncationNote}` : readableContent;
      form.elements.kind.value = parsed.kind;
      if (!form.elements.title.value.trim()) form.elements.title.value = file.name.replace(/\.[^.]+$/, "");
      selectedFileName = file.name;
      selectedFile = file;
      fileStatus.textContent = [".pdf", ".docx"].some(ext => file.name.toLowerCase().endsWith(ext)) && !parsed.hasText && !content
        ? `${file.name} · 没有可检索文字，原件会保留供分页阅读（扫描件需 OCR 才能搜索）`
        : truncated ? `${file.name} · 已提取 ${content.length.toLocaleString()} 字，当前单条最多保存 40,000 字符` : `${file.name} · 已提取 ${content.length.toLocaleString()} 字，保存后原件会留在本机`;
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
  document.querySelector("#main-tabs").addEventListener("click", event => {
    const tab = event.target.closest('[role="tab"]');
    if (tab?.getAttribute("aria-controls") !== "library" && !reader.hidden) exitReader();
  });
  document.querySelector("#library-reader-download").addEventListener("click", async () => {
    const item = currentReaderItem();
    if (!item?.originalStored) return;
    try {
      const record = await loadOriginalFile(item.id);
      if (!record?.blob) throw new Error("没有找到本机原件");
      const url = URL.createObjectURL(record.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = record.name || item.fileName || "资料文件";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { showFeedback(`无法读取原文件。${cause.message}`, true); }
  });
  document.addEventListener("keydown", event => {
    if (reader.hidden || reviewEditor.open) return;
    if (event.key === "Escape") exitReader();
    if (event.altKey && event.key === "ArrowLeft" && (activePdf || pptSlides.length)) void moveDocumentPage(-1);
    if (event.altKey && event.key === "ArrowRight" && (activePdf || pptSlides.length)) void moveDocumentPage(1);
  });
  readerContent.addEventListener("scroll", updateReaderProgress, { passive: true });
  readerToc.addEventListener("click", event => {
    const slide = event.target.closest("[data-reader-slide]");
    if (slide) {
      event.preventDefault();
      currentPptSlide = Number(slide.dataset.readerSlide);
      renderPptSlide();
      return;
    }
    const link = event.target.closest("[data-reader-heading]");
    if (!link) return;
    event.preventDefault();
    readerBody.querySelectorAll("h1,h2,h3,h4")[Number(link.dataset.readerHeading)]?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  async function moveDocumentPage(delta) {
    try {
      if (activePdf) {
        currentPdfPage = Math.max(1, Math.min(activePdf.numPages, currentPdfPage + delta));
        await renderPdfPage();
      } else if (pptSlides.length) {
        currentPptSlide = Math.max(0, Math.min(pptSlides.length - 1, currentPptSlide + delta));
        renderPptSlide();
      }
    } catch (cause) {
      showFeedback(`页面显示失败：${cause.message}`, true);
    }
  }
  document.querySelector("#library-document-prev").addEventListener("click", () => void moveDocumentPage(-1));
  document.querySelector("#library-document-next").addEventListener("click", () => void moveDocumentPage(1));
  document.querySelector("#library-document-zoom-out").addEventListener("click", () => {
    if (!activePdf) return;
    pdfZoom = Math.max(0.5, Math.round((pdfZoom - 0.15) * 100) / 100);
    void renderPdfPage();
  });
  document.querySelector("#library-document-zoom-in").addEventListener("click", () => {
    if (!activePdf) return;
    pdfZoom = Math.min(2.5, Math.round((pdfZoom + 0.15) * 100) / 100);
    void renderPdfPage();
  });
  document.querySelector("#library-document-fit").addEventListener("click", () => {
    pdfZoom = 1;
    void renderPdfPage();
  });
  window.addEventListener("resize", () => {
    if (!activePdf || reader.hidden) return;
    clearTimeout(progressSaveTimer);
    progressSaveTimer = setTimeout(() => void renderPdfPage(), 150);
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
    const removed = items().find(item => item.id === remove.dataset.libraryDelete);
    if (savePersonalData({ ...state.personal, libraryItems })) {
      if (removed?.originalStored) void removeOriginalFile(removed.id).catch(cause => showFeedback(cause.message, true));
      render();
    }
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
