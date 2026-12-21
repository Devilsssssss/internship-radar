const storageKey = "intern-radar-workbench";
const applicationStatuses = ["待投递", "练手优先", "已投", "约面", "挂"];
const entryTypes = ["官网", "飞书招聘页", "邮箱直投", "建议内推"];
const categoryLabels = {
  "一线大厂 & 核心 AI 实验室": "一线大厂",
  "大模型 & Agent 明星初创": "明星初创",
  "外企 & 新型研发机构": "外企与研究院",
  "练手中厂 & 垂直赛道": "练手中厂",
  "早期小厂 / 种子团队": "早期初创"
};
const previousCompanyLinks = {
  sii: ["https://sii-czxy.jobs.feishu.cn/campus", "https://sii-czxy.jobs.feishu.cn/campus/", "https://sii-czxy.jobs.feishu.cn/campus/position/7684555606623275310/detail"],
  xpeng: ["https://xiaopeng.jobs.feishu.cn/campus", "https://xiaopeng.jobs.feishu.cn/campus/position/7680157290796173618/detail"],
  tars: ["https://tarsrobot.jobs.feishu.cn/", "https://tarsrobot.jobs.feishu.cn/021343/position/7694148132846340398/detail"],
  xiaohongshu: ["https://job.xiaohongshu.com/campus/intern/position/19280?referer_code=1F1JQE0ZIJ60"]
};
const legacyData = {
  companyPrefs: readStorage("intern-radar-company-prefs", {}),
  customCompanies: readStorage("intern-radar-custom-companies", [])
};
const state = {
  personal: {
    interviews: [], customQuestions: [], questionPrefs: {}, newsPrefs: {}, trailNotes: {}, trailArchives: {}, jobPrefs: {}, customJobs: [], libraryItems: [],
    ...readStorage(storageKey, legacyData)
  },
  companies: [],
  baseCompanies: [],
  companyChecks: {},
  activeCategory: "all"
};

const companyList = document.querySelector("#company-list");
const companyTabs = document.querySelector("#company-tabs");
const companySearch = document.querySelector("#company-search");
const onlyUnapplied = document.querySelector("#only-unapplied");
const hideRejected = document.querySelector("#hide-rejected");
const boardFeedback = document.querySelector("#board-feedback");
const dateFormatter = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai" });
let feedbackTimer;

function readStorage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function formatDate(date) {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? "" : dateFormatter.format(parsed);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function interviewCompanyKey(name) {
  return name.trim().normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

function interviewMatchesCompany(record, company) {
  if (record.companyId && state.companies.some(({ id }) => id === record.companyId)) return record.companyId === company.id;
  return interviewCompanyKey(record.companyName) === interviewCompanyKey(company.name);
}

function getCompanyPrefs(company) {
  const saved = state.personal.companyPrefs[company.id] || {};
  const defaultEntry = company.entryType?.includes("飞书") ? "飞书招聘页" : company.entryType?.includes("邮箱") ? "邮箱直投" : company.entryType?.includes("内推") ? "建议内推" : "官网";
  const usesOldDefault = Object.hasOwn(previousCompanyLinks, company.id) && previousCompanyLinks[company.id].includes(saved.applicationUrl);
  return {
    status: saved.status || company.myStatus || "待投递",
    entryType: saved.entryType || defaultEntry,
    applicationUrl: usesOldDefault ? company.url : saved.applicationUrl ?? company.url ?? "",
    note: saved.note ?? company.note ?? "",
    statusHistory: saved.statusHistory ?? []
  };
}

function validateApplicationUrl(value) {
  const input = String(value || "").trim();
  try {
    const url = new URL(input);
    if (url.protocol === "http:" || url.protocol === "https:") return { valid: Boolean(url.hostname), value: url.href };
    if (url.protocol === "mailto:") return { valid: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(decodeURIComponent(url.pathname)), value: url.href };
  } catch {
    return { valid: false, value: input };
  }
  return { valid: false, value: input };
}

function showFeedback(message, isError = false) {
  clearTimeout(feedbackTimer);
  boardFeedback.textContent = message;
  boardFeedback.classList.toggle("error", isError);
  boardFeedback.hidden = false;
  if (!isError) feedbackTimer = setTimeout(() => { boardFeedback.hidden = true; }, 4500);
}

function savePersonalData(personal) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(personal));
    state.personal = personal;
    return true;
  } catch {
    showFeedback("浏览器无法保存数据，请检查存储空间或浏览器设置。", true);
    return false;
  }
}

function companyCard(company) {
  const prefs = getCompanyPrefs(company);
  const applicationUrl = prefs.applicationUrl;
  const validation = validateApplicationUrl(applicationUrl);
  const savedAudit = state.companyChecks[company.id];
  const audit = applicationUrl === company.url && savedAudit?.url === company.url ? savedAudit : null;
  let auditText = company.custom ? "本地新增" : "未巡检";
  let auditClass = "";
  if (audit) {
    if (audit.status === "invalid") {
      auditText = `链接失效 · ${audit.httpStatus || audit.error || "访问失败"}`;
      auditClass = "invalid";
    } else if (audit.status === "ok") {
      if (audit.renderMode === "client") {
        auditText = "可访问 · 前端动态页，正文未扫";
      } else {
        const matches = audit.matchedKeywords || [];
        auditText = matches.length ? `命中 ${matches.slice(0, 3).join("、")}` : "页面可访问 · 未命中关键词";
        if (audit.contentChanged) {
          auditText += audit.newKeywords?.length ? ` · 新增 ${audit.newKeywords.slice(0, 2).join("、")}` : " · 内容有变化";
          auditClass = "changed";
        }
      }
    } else if (audit.status === "blocked") {
      auditText = `访问受限 · ${audit.httpStatus || "招聘页跳转/反爬"}`;
    } else if (audit.status === "error") {
      auditText = "巡检网络或证书异常";
    } else if (audit.status === "redirect_loop") {
      auditText = "重定向循环 · 请人工确认";
    } else if (audit.status === "manual_check") {
      auditText = "自动巡检未确认 · 请打开网页";
    }
  } else if (applicationUrl !== company.url) {
    auditText = "自定义入口";
  }

  const card = document.createElement("article");
  card.className = "company-card";
  const interviewCount = state.personal.interviews.filter((record) => interviewMatchesCompany(record, company)).length;
  const latestChange = prefs.status === "待投递" ? null : prefs.statusHistory.at(-1);
  const invalidLink = Boolean(applicationUrl.trim()) && !validation.valid;
  card.innerHTML = `
    <div class="company-card-top"><div><p class="company-category">${escapeHtml(company.category)}</p><h3>${escapeHtml(company.name)}</h3></div><button type="button" class="interview-badge" data-open-interviews="${escapeHtml(company.id)}" aria-label="${escapeHtml(company.name)}的面经，共 ${interviewCount} 条">面经 ${interviewCount}</button></div>
    <p class="company-focus">${escapeHtml(company.focus || "AI 算法与工程实习")}</p>
    <div class="company-meta"><span class="tag city">${escapeHtml(company.city || "城市未注明")}</span><span class="tag">${escapeHtml(prefs.entryType)}</span></div>
    <div class="company-controls">
      <label>投递入口类型<select data-company-field="entryType" data-company-id="${escapeHtml(company.id)}">${entryTypes.map((type) => `<option ${type === prefs.entryType ? "selected" : ""}>${type}</option>`).join("")}</select></label>
      <label>我的状态<select data-company-field="status" data-company-id="${escapeHtml(company.id)}">${applicationStatuses.map((status) => `<option ${status === prefs.status ? "selected" : ""}>${status}</option>`).join("")}</select></label>
      <label class="company-note-field">备注<textarea data-company-field="note" data-company-id="${escapeHtml(company.id)}" maxlength="500" placeholder="投递日期、内推人、面试反馈…">${escapeHtml(prefs.note)}</textarea></label>
    </div>
    ${latestChange ? `<details class="status-history"><summary>状态更新 <time datetime="${escapeHtml(latestChange.at)}">${formatDate(latestChange.at)}</time></summary><ol>${prefs.statusHistory.slice().reverse().map(({status, at}) => `<li>${escapeHtml(status)} <time datetime="${escapeHtml(at)}">${formatDate(at)}</time></li>`).join("")}</ol></details>` : ""}
    <div class="company-bottom"><div class="company-entry-actions"><a class="company-apply" ${validation.valid ? `href="${escapeHtml(validation.value)}"` : 'aria-disabled="true" tabindex="-1"'} target="_blank" rel="noopener noreferrer">打开投递入口</a><button class="edit-company-url" type="button" aria-expanded="false" aria-label="编辑${escapeHtml(company.name)}的投递链接" title="编辑投递链接"><span aria-hidden="true">✎</span></button></div><span class="company-audit ${auditClass}">${escapeHtml(invalidLink ? "链接格式不正确" : auditText)}</span></div>
    <label class="company-url-field ${invalidLink ? "invalid" : ""}" hidden>投递链接<input type="text" value="${escapeHtml(applicationUrl)}" data-company-field="applicationUrl" data-company-id="${escapeHtml(company.id)}" aria-label="${escapeHtml(company.name)}投递链接" aria-invalid="${invalidLink}"><span class="url-error" ${invalidLink ? "" : "hidden"}>请输入有效的 http、https 或 mailto 链接</span></label>
    ${company.email ? `<div class="company-audit email">直投邮箱 <a href="mailto:${encodeURIComponent(company.email)}">${escapeHtml(company.email)}</a></div>` : ""}`;
  return card;
}

function renderCompanies() {
  const query = companySearch.value.trim().toLowerCase();
  const city = document.querySelector("#company-city").value;
  const status = document.querySelector("#company-status").value;
  const filtered = state.companies.filter((company) => {
    const companyStatus = getCompanyPrefs(company).status;
    if (onlyUnapplied.checked && !["待投递", "练手优先"].includes(companyStatus)) return false;
    if (hideRejected.checked && companyStatus === "挂") return false;
    const searchable = `${company.name} ${company.category} ${company.city} ${company.focus} ${company.entryType}`.toLowerCase();
    const cityMatches = city === "all" || (city === "其他" ? !["上海", "北京", "杭州", "深圳"].some((name) => company.city?.includes(name)) : company.city?.includes(city));
    return (!query || searchable.includes(query)) && (state.activeCategory === "all" || company.category === state.activeCategory) && cityMatches && (status === "all" || companyStatus === status);
  });
  companyList.replaceChildren(...filtered.map(companyCard));
  document.querySelector("#company-count").textContent = `显示 ${filtered.length} / ${state.companies.length} 家公司`;
  document.querySelector("#company-empty").hidden = filtered.length !== 0;
}

function renderProgress() {
  const progress = document.querySelector("#company-progress");
  const counts = applicationStatuses.map((status) => [status, state.companies.filter((company) => getCompanyPrefs(company).status === status).length]);
  progress.replaceChildren(...counts.map(([status, count]) => {
    const item = document.createElement("div");
    item.className = `progress-item ${count ? "active" : ""}`;
    item.style.setProperty("--share", `${state.companies.length ? count / state.companies.length * 100 : 0}%`);
    item.innerHTML = `<span>${status}</span><strong>${count}</strong>`;
    return item;
  }));
}

function renderCompanyTabs() {
  const tabs = [["all", "全部"], ...Object.entries(categoryLabels)];
  const selected = tabs.findIndex(([value]) => value === state.activeCategory);
  document.querySelector("#company-panel").setAttribute("aria-labelledby", `company-tab-${selected}`);
  companyTabs.replaceChildren(...tabs.map(([value, label], index) => {
    const count = value === "all" ? state.companies.length : state.companies.filter((company) => company.category === value).length;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "company-tab";
    button.id = `company-tab-${index}`;
    button.tabIndex = index === selected ? 0 : -1;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", "company-panel");
    button.setAttribute("aria-selected", String(index === selected));
    button.dataset.category = value;
    button.innerHTML = `${escapeHtml(label)} <span class="company-tab-count">${count}</span>`;
    return button;
  }));
}

function saveCompanyField(field) {
  const { companyId, companyField } = field.dataset;
  const company = state.companies.find(({ id }) => id === companyId);
  const current = getCompanyPrefs(company);
  const value = companyField === "note" ? field.value : field.value.trim();
  if (current[companyField] === value) return false;
  const updated = { ...state.personal.companyPrefs[companyId], [companyField]: value };
  if (companyField === "status" && value !== "待投递") {
    updated.statusHistory = [...current.statusHistory, { status: value, at: new Date().toISOString() }];
  }
  return savePersonalData({
    ...state.personal,
    companyPrefs: { ...state.personal.companyPrefs, [companyId]: updated }
  });
}

function updateApplicationLink(input) {
  const card = input.closest(".company-card");
  const label = input.closest(".company-url-field");
  const link = card.querySelector(".company-apply");
  const error = label.querySelector(".url-error");
  const validation = validateApplicationUrl(input.value);
  const invalid = Boolean(input.value.trim()) && !validation.valid;
  label.classList.toggle("invalid", invalid);
  error.hidden = !invalid;
  input.setAttribute("aria-invalid", String(invalid));
  saveCompanyField(input);
  if (validation.valid) {
    link.href = validation.value;
    link.removeAttribute("aria-disabled");
    link.removeAttribute("tabindex");
  } else {
    link.removeAttribute("href");
    link.setAttribute("aria-disabled", "true");
    link.tabIndex = -1;
  }
  const audit = card.querySelector(".company-audit");
  audit.className = "company-audit";
  audit.textContent = invalid ? "链接格式不正确" : validation.valid ? "自定义入口" : "未填写入口";
}

companyList.addEventListener("input", (event) => {
  const field = event.target.closest("[data-company-field]");
  if (!field) return;
  if (field.dataset.companyField === "applicationUrl") updateApplicationLink(field);
  else if (field.dataset.companyField === "note") saveCompanyField(field);
});

companyList.addEventListener("click", (event) => {
  const button = event.target.closest(".edit-company-url");
  if (!button) return;
  const editor = button.closest(".company-card").querySelector(".company-url-field");
  const opening = editor.hidden;
  editor.hidden = !opening;
  button.setAttribute("aria-expanded", String(opening));
  if (opening) editor.querySelector("input").focus();
});

companyList.addEventListener("keydown", (event) => {
  const editor = event.target.closest(".company-url-field");
  if (event.key !== "Escape" || !editor) return;
  event.preventDefault();
  const button = editor.closest(".company-card").querySelector(".edit-company-url");
  button.click();
  button.focus();
});

companyList.addEventListener("change", (event) => {
  const field = event.target.closest("[data-company-field]");
  if (!field) return;
  if (!["entryType", "status"].includes(field.dataset.companyField)) return;
  const { companyId, companyField } = field.dataset;
  saveCompanyField(field);
  renderProgress();
  renderCompanies();
  const nextField = companyList.querySelector(`[data-company-id="${CSS.escape(companyId)}"][data-company-field="${companyField}"]`);
  (nextField || document.querySelector("#company-panel")).focus({ preventScroll: true });
});

companyTabs.addEventListener("click", (event) => {
  const tab = event.target.closest("[data-category]");
  if (!tab) return;
  state.activeCategory = tab.dataset.category;
  renderCompanyTabs();
  renderCompanies();
  document.getElementById(tab.id).focus();
});

companyTabs.addEventListener("keydown", (event) => {
  const tabs = [...companyTabs.querySelectorAll("[role=tab]")];
  const index = tabs.indexOf(event.target);
  const next = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
  if (!Number.isInteger(next) || index < 0) return;
  event.preventDefault();
  tabs[next].click();
});

companySearch.addEventListener("input", renderCompanies);
for (const control of ["#company-city", "#company-status", "#only-unapplied", "#hide-rejected"]) {
  document.querySelector(control).addEventListener("change", renderCompanies);
}

function refreshBoard() {
  state.companies = [...state.baseCompanies, ...state.personal.customCompanies];
  renderProgress();
  renderCompanyTabs();
  renderCompanies();
  document.dispatchEvent(new Event("companies-updated"));
}

const addCompanyDialog = document.querySelector("#add-company-dialog");

function openAddCompanyDialog() {
  const form = document.querySelector("#add-company-form");
  const categorySelect = form.elements.category;
  categorySelect.replaceChildren(...Object.entries(categoryLabels).map(([category, label]) => new Option(label, category)));
  categorySelect.value = state.activeCategory === "all" ? Object.keys(categoryLabels)[0] : state.activeCategory;
  document.querySelector("#add-company-error").textContent = "";
  addCompanyDialog.showModal();
}

document.querySelector("#add-company-button").addEventListener("click", openAddCompanyDialog);
addCompanyDialog.querySelector(".dialog-close").addEventListener("click", () => addCompanyDialog.close());
document.querySelector("#cancel-add-company").addEventListener("click", () => addCompanyDialog.close());

document.querySelector("#add-company-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  const url = validateApplicationUrl(values.url);
  const error = document.querySelector("#add-company-error");
  if (!values.name.trim() || !values.city.trim() || (values.url.trim() && !url.valid)) {
    error.textContent = "请填写公司名称与城市。投递链接可留空，填写时须使用 http、https 或 mailto。";
    return;
  }
  const id = `custom-${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;
  const company = {
    id,
    name: values.name.trim(),
    category: values.category,
    city: values.city.trim(),
    entryType: values.entryType,
    url: url.value,
    focus: values.focus.trim(),
    custom: true
  };
  if (!savePersonalData({ ...state.personal, customCompanies: [...state.personal.customCompanies, company] })) {
    error.textContent = boardFeedback.textContent;
    return;
  }
  form.reset();
  addCompanyDialog.close();
  state.activeCategory = company.category;
  companySearch.value = company.name;
  document.querySelector("#company-city").value = "all";
  document.querySelector("#company-status").value = "all";
  refreshBoard();
  showFeedback(`已新增 ${company.name}`);
});

function downloadBackup() {
  const backup = {
    version: 14,
    exportedAt: new Date().toISOString(),
    ...state.personal,
    libraryItems: (state.personal.libraryItems || []).map(item => ({ ...item, originalStored: false }))
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `intern-radar-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateBackup(backup) {
  if (!isRecord(backup) || ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].includes(backup.version) || !isRecord(backup.companyPrefs) || !Array.isArray(backup.customCompanies)) {
    throw new Error("请选择实习雷达导出的 JSON 备份");
  }
  const customIds = new Set();
  const customCompanies = backup.customCompanies.map((company) => {
    if (!isRecord(company) || typeof company.id !== "string" || !/^custom-[\w-]+$/.test(company.id) ||
        customIds.has(company.id) || typeof company.name !== "string" || !company.name.trim() ||
        !Object.hasOwn(categoryLabels, company.category) || typeof company.url !== "string" ||
        (company.url && !validateApplicationUrl(company.url).valid)) {
      throw new Error("备份包含无效或重复的自定义公司");
    }
    customIds.add(company.id);
    return {
      id: company.id, name: company.name, category: company.category, url: company.url,
      city: typeof company.city === "string" ? company.city : "",
      focus: typeof company.focus === "string" ? company.focus : "",
      entryType: entryTypes.includes(company.entryType) ? company.entryType : "官网",
      custom: true
    };
  });
  const companyPrefs = Object.fromEntries(Object.entries(backup.companyPrefs).map(([id, prefs]) => {
    if (!/^[\w-]+$/.test(id) || ["__proto__", "constructor", "prototype"].includes(id) || !isRecord(prefs) ||
        (prefs.status !== undefined && !applicationStatuses.includes(prefs.status)) ||
        (prefs.entryType !== undefined && !entryTypes.includes(prefs.entryType)) ||
        (prefs.note !== undefined && typeof prefs.note !== "string") ||
        (prefs.applicationUrl !== undefined && typeof prefs.applicationUrl !== "string") ||
        (prefs.statusHistory !== undefined && (!Array.isArray(prefs.statusHistory) || !prefs.statusHistory.every((record) =>
          isRecord(record) && applicationStatuses.includes(record.status) && typeof record.at === "string" && formatDate(record.at))))) {
      throw new Error("备份包含无效的投递记录");
    }
    return [id, {
      status: prefs.status, entryType: prefs.entryType, note: prefs.note,
      applicationUrl: prefs.applicationUrl, statusHistory: prefs.statusHistory
    }];
  }));
  const study = backup.version >= 3 ? validateStudyBackup(backup) : {};
  const newsPrefs = backup.version >= 5 ? validateNewsPrefs(backup.newsPrefs) : {};
  const trailData = backup.version >= 6 ? validateTrailData(backup.trailNotes, backup.trailArchives) : { trailNotes: {}, trailArchives: {} };
  const jobData = backup.version >= 7 ? validateJobData(backup.jobPrefs, backup.customJobs) : { jobPrefs: {}, customJobs: [] };
  const libraryItems = backup.version >= 8 ? validateLibraryItems(backup.libraryItems) : [];
  return { companyPrefs, customCompanies, study, newsPrefs, ...trailData, ...jobData, libraryItems };
}

function validateLibraryItems(items) {
  const kinds = ["论文", "文章", "视频", "岗位 JD", "代码仓库", "个人笔记", "其他"];
  const statuses = ["待读", "在看", "已整理"];
  const directions = ["大模型", "Agent", "后训练 / RL", "多模态", "具身智能", "工程与推理", "求职与面试", "其他"];
  if (!Array.isArray(items) || items.length > 5000) throw new Error("备份包含无效的资料库记录");
  const ids = new Set();
  return items.map(item => {
    if (!isRecord(item) || typeof item.id !== "string" || !/^library-[\w-]{1,80}$/.test(item.id) || ids.has(item.id) ||
        typeof item.title !== "string" || !item.title.trim() || item.title.length > 180 ||
        !kinds.includes(item.kind) || !statuses.includes(item.status) || !directions.includes(item.direction) ||
        !["company", "url", "content", "note", "createdAt", "updatedAt"].every(key => typeof item[key] === "string") ||
        item.company.length > 100 || item.url.length > 1000 || item.content.length > 1000000 || item.note.length > 6000 ||
        (item.fileName !== undefined && (typeof item.fileName !== "string" || item.fileName.length > 255)) ||
        (item.originalStored !== undefined && typeof item.originalStored !== "boolean") ||
        (item.readingProgress !== undefined && (typeof item.readingProgress !== "number" || !Number.isFinite(item.readingProgress) || item.readingProgress < 0 || item.readingProgress > 1)) ||
        (item.reviewCards !== undefined && (!Array.isArray(item.reviewCards) || item.reviewCards.length > 2000 || !item.reviewCards.every(card =>
          isRecord(card) && typeof card.id === "string" && /^review-[\w-]{1,80}$/.test(card.id) && typeof card.question === "string" && card.question.length > 0 && card.question.length <= 800 &&
          typeof card.answer === "string" && card.answer.length > 0 && card.answer.length <= 4000 && ["review", "mastered"].includes(card.status) && typeof card.createdAt === "string"))) ||
        (item.tags !== undefined && (!Array.isArray(item.tags) || item.tags.length > 20 || !item.tags.every(tag => typeof tag === "string" && tag.length <= 60))) ||
        (item.favorite !== undefined && typeof item.favorite !== "boolean") ||
        (item.url && !httpSource(item.url))) throw new Error("备份包含无效或重复的资料条目");
    ids.add(item.id);
    return { ...item, title: item.title.trim(), tags: item.tags || [], favorite: item.favorite || false, originalStored: false };
  });
}

function isNewsArticle(article) {
  return isRecord(article) && ["id", "title", "url", "source", "publishedAt", "summary", "tldr"].every((key) => typeof article[key] === "string")
    && Boolean(httpSource(article.url)) && Boolean(formatDate(article.publishedAt))
    && ["研究论文", "官方博客", "开源发布"].includes(article.kind)
    && ["RSI", "Agent 与工具", "后训练与强化学习", "多模态与具身", "模型与工程"].includes(article.category)
    && Array.isArray(article.tags) && article.tags.every((tag) => typeof tag === "string");
}

function validateNewsPrefs(prefs) {
  if (!isRecord(prefs)) throw new Error("备份包含无效的资讯阅读状态");
  return Object.fromEntries(Object.entries(prefs).map(([id, record]) => {
    if (!/^(?:paper|blog|release):\S{1,500}$/.test(id) || !isRecord(record) ||
        !["saved", "read"].every((key) => record[key] === undefined || typeof record[key] === "boolean") ||
        (record.article !== undefined && (!isNewsArticle(record.article) || record.article.id !== id))) {
      throw new Error("备份包含无效的资讯阅读状态");
    }
    return [id, Object.fromEntries(["saved", "read", "article"].filter((key) => record[key] !== undefined).map((key) => [key, record[key]]))];
  }));
}

function validateTrailData(notes, archives) {
  if (!isRecord(notes) || !isRecord(archives)) throw new Error("备份包含无效的方向脉络记录");
  const trailNotes = Object.fromEntries(Object.entries(notes).map(([key, note]) => {
    if (!/^[\w-]+:[\w-]+$/.test(key) || typeof note !== "string" || note.length > 6000) {
      throw new Error("备份包含无效的阶段笔记");
    }
    return [key, note];
  }));
  const trailArchives = Object.fromEntries(Object.entries(archives).map(([key, entries]) => {
    if (!/^[\w-]+:[\w-]+$/.test(key) || !Array.isArray(entries) || entries.length > 1000 ||
        !entries.every((entry) => isRecord(entry) && isNewsArticle(entry.article) &&
          typeof entry.archivedAt === "string" && Boolean(formatDate(entry.archivedAt)))) {
      throw new Error("备份包含无效的资讯归档");
    }
    const unique = new Map(entries.map((entry) => [entry.article.id, { article: entry.article, archivedAt: entry.archivedAt }]));
    return [key, [...unique.values()]];
  }));
  return { trailNotes, trailArchives };
}

function validateJobData(prefs, customJobs) {
  const validUrl = (value) => typeof value === "string" && Boolean(httpSource(value));
  if (!isRecord(prefs) || !Array.isArray(customJobs)) throw new Error("备份包含无效的岗位记录");
  const jobPrefs = Object.fromEntries(Object.entries(prefs).map(([id, record]) => {
    if (!/^[\w-]{1,180}$/.test(id) || ["__proto__", "constructor", "prototype"].includes(id) || !isRecord(record) ||
        (record.status !== undefined && !["待投递", "已投", "约面", "挂", "收藏"].includes(record.status)) ||
        (record.statusChangedAt !== undefined && !formatDate(record.statusChangedAt)) ||
        (record.note !== undefined && (typeof record.note !== "string" || record.note.length > 1000))) {
      throw new Error("备份包含无效的岗位跟进状态");
    }
    return [id, { status: record.status, statusChangedAt: record.statusChangedAt, note: record.note }];
  }));
  const ids = new Set();
  const jobs = customJobs.map((job) => {
    if (!isRecord(job) || typeof job.id !== "string" || !/^custom-job-[\w-]+$/.test(job.id) || ids.has(job.id) ||
        !["company", "title", "city", "direction", "sourceUrl", "requirements"].every((key) => typeof job[key] === "string") ||
        job.company.length > 100 || job.title.length > 160 || job.city.length > 60 || job.direction.length > 60 ||
        job.requirements.length > 900 || !job.company.trim() || !job.title.trim() || !job.city.trim() || !validUrl(job.sourceUrl)) {
      throw new Error("备份包含无效或重复的手动岗位");
    }
    ids.add(job.id);
    return { ...job, source: "手动收录", status: "来源状态未核实", custom: true };
  });
  return { jobPrefs, customJobs: jobs };
}

document.querySelector("#export-data").addEventListener("click", downloadBackup);
document.querySelector("#import-data-button").addEventListener("click", () => document.querySelector("#import-data").click());
document.querySelector("#import-data").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const backup = validateBackup(JSON.parse(await file.text()));
    const customCompanies = new Map(state.personal.customCompanies.map((company) => [company.id, company]));
    for (const company of backup.customCompanies) customCompanies.set(company.id, company);
    const companyPrefs = { ...state.personal.companyPrefs };
    for (const [id, prefs] of Object.entries(backup.companyPrefs)) {
      const existing = companyPrefs[id] || {};
      const imported = Object.fromEntries(Object.entries(prefs).filter(([, value]) => value !== undefined));
      if (prefs.status && existing.status !== prefs.status && !prefs.statusHistory) imported.statusHistory = [];
      companyPrefs[id] = { ...existing, ...imported };
    }
    const newsPrefs = { ...state.personal.newsPrefs };
    for (const [id, prefs] of Object.entries(backup.newsPrefs)) newsPrefs[id] = { ...newsPrefs[id], ...prefs };
    const trailNotes = { ...state.personal.trailNotes, ...backup.trailNotes };
    const trailArchives = { ...state.personal.trailArchives };
    for (const [key, entries] of Object.entries(backup.trailArchives)) {
      const merged = new Map((trailArchives[key] || []).map((entry) => [entry.article.id, entry]));
      for (const entry of entries) merged.set(entry.article.id, entry);
      trailArchives[key] = [...merged.values()];
    }
    const jobPrefs = { ...state.personal.jobPrefs, ...backup.jobPrefs };
    const customJobs = new Map(state.personal.customJobs.map((job) => [job.id, job]));
    backup.customJobs.forEach((job) => customJobs.set(job.id, job));
    const libraryItems = new Map((state.personal.libraryItems || []).map(item => [item.id, item]));
    backup.libraryItems.forEach(item => {
      const localItem = libraryItems.get(item.id);
      const cards = new Map((localItem?.reviewCards || []).map(card => [card.id, card]));
      for (const card of item.reviewCards || []) cards.set(card.id, card);
      if (cards.size > 2000) throw new Error("合并后单份资料的历史复习卡超过 2000 张");
      const keepFile = localItem?.originalStored && localItem.fileName === item.fileName;
      if (localItem?.originalStored && !keepFile) throw new Error("同一资料的原件名称冲突，请先保管好本机原件。");
      libraryItems.set(item.id, { ...item, reviewCards: [...cards.values()], originalStored: Boolean(keepFile) });
    });
    if (!savePersonalData({
      ...state.personal, ...mergeStudyBackup(backup.study),
      companyPrefs, customCompanies: [...customCompanies.values()], newsPrefs, trailNotes, trailArchives,
      jobPrefs, customJobs: [...customJobs.values()], libraryItems: [...libraryItems.values()]
    })) return;
    refreshBoard();
    document.dispatchEvent(new Event("backup-imported"));
    showFeedback("JSON 备份已合并。");
  } catch (error) {
    showFeedback(`无法导入备份。${error.message}`, true);
  } finally {
    event.target.value = "";
  }
});

const phrases = [
  {
    title: "首次联系招聘方",
    text: "您好，我是【学校／专业】的【姓名】，想申请【团队／岗位】的实习。我近期做过【相关项目】，主要负责【工作与结果】。可于【日期】到岗，每周【天数】天，可实习【时长】。简历和项目见【附件／链接】，请问团队近期还在招实习生吗？"
  },
  {
    title: "请同事或校友内推",
    text: "你好，我是【学校／专业】的【姓名】。我想投递【公司／岗位】，岗位链接是【链接】。我有【相关方向】的项目经验，主要做过【一句话说明】。如果方便的话，想请你帮忙内推。简历在【附件／链接】，谢谢！"
  },
  {
    title: "跟进投递进度",
    text: "您好，我是【姓名】，于【日期】投递了【团队／岗位】。想确认简历是否收到，以及目前是否有后续安排。如需补充项目材料或到岗信息，我可以随时提供。谢谢！"
  },
  {
    title: "确认面试时间",
    text: "您好，感谢面试邀请。我可以参加【日期／时间】的面试。请问面试的形式和预计时长是怎样的，有需要提前准备的材料吗？谢谢！"
  }
];

const phrasesDrawer = document.querySelector("#phrases-drawer");
const phraseList = document.querySelector("#phrase-list");
const copyFeedback = document.querySelector("#copy-feedback");
phraseList.innerHTML = phrases.map(({ title, text }, index) => `
  <section class="phrase-card">
    <div class="phrase-heading"><h3>${title}</h3><button class="action-button" type="button" data-phrase="${index}" aria-label="复制${title}">复制</button></div>
    <p>${text}</p>
  </section>
`).join("");

document.querySelector("#open-phrases").addEventListener("click", () => {
  copyFeedback.textContent = "";
  phrasesDrawer.showModal();
});
phraseList.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-phrase]");
  if (!button) return;
  const phrase = phrases[Number(button.dataset.phrase)];
  try {
    await navigator.clipboard.writeText(phrase.text);
    copyFeedback.textContent = `已复制「${phrase.title}」`;
  } catch {
    const range = document.createRange();
    range.selectNodeContents(button.closest(".phrase-card").querySelector("p"));
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    copyFeedback.textContent = "正文已选中，可按 Ctrl+C 或用系统菜单复制。";
  }
});

Promise.all([
  fetch("data/companies.json", { cache: "no-cache" }).then((response) => {
    if (!response.ok) throw new Error("无法读取公司清单");
    return response.json();
  }),
  fetch("data/company_checks.json", { cache: "no-cache" }).then((response) => response.ok ? response.json() : []).catch(() => [])
])
  .then(([companies, checks]) => {
    state.baseCompanies = companies;
    state.companyChecks = Object.fromEntries(checks.map((check) => [check.id, check]));
    const latestAudit = checks.reduce((latest, check) => check.checkedAt > latest ? check.checkedAt : latest, "");
    document.querySelector("#audit-status").textContent = latestAudit ? `入口最近巡检 ${formatDate(latestAudit)}` : "暂无入口巡检记录";
    refreshBoard();
  })
  .catch(() => {
    refreshBoard();
    showFeedback("公共公司清单暂时无法载入，刷新后可重试。", true);
  });
