const state = {
  jobs: [],
  companies: [],
  baseCompanies: [],
  customCompanies: JSON.parse(localStorage.getItem("intern-radar-custom-companies") || "[]"),
  companyChecks: {},
  companyPrefs: JSON.parse(localStorage.getItem("intern-radar-company-prefs") || "{}"),
  saved: new Set(JSON.parse(localStorage.getItem("intern-radar-saved") || "[]")),
  onlySaved: false,
  activeCategory: "all"
};

const jobList = document.querySelector("#job-list");
const searchInput = document.querySelector("#search");
const citySelect = document.querySelector("#city");
const directionSelect = document.querySelector("#direction");
const companyList = document.querySelector("#company-list");

const applicationStatuses = ["待投递", "已投", "约面", "挂", "练手优先"];
const entryTypes = ["官网", "飞书招聘页", "邮箱直投", "建议内推"];

function formatDate(date) {
  if (!date) return "发布时间未显示";
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? "发布时间未显示" : parsed.toLocaleDateString("zh-CN");
}

function matchesCity(job, city) {
  if (city === "all") return true;
  if (city === "其他") return !["上海", "北京", "杭州", "深圳"].some((name) => job.city?.includes(name));
  return job.city?.includes(city);
}

function matchesDirection(job, direction) {
  if (direction === "all") return true;
  const text = `${job.title} ${job.direction} ${job.summary} ${job.requirements}`.toLowerCase();
  const terms = {
    "大模型": ["大模型", "llm", "语言模型", "post-training"],
    Agent: ["agent", "智能体", "工具调用"],
    "后训练": ["后训练", "post-training", "强化学习", "rl", "sft", "grpo"],
    "具身": ["具身", "机器人", "embodied"]
  }[direction] || [direction.toLowerCase()];
  return terms.some((term) => text.includes(term));
}

function jobCard(job) {
  const isSaved = state.saved.has(job.id);
  const tags = [job.city || "地点未注明", job.direction].filter(Boolean);
  const card = document.createElement("article");
  card.className = "job-card";
  card.innerHTML = `
    <div class="job-top">
      <div><p class="job-company">${escapeHtml(job.company || "公司未注明")}</p><h2 class="job-title">${escapeHtml(job.title || "岗位名称未注明")}</h2></div>
      <button class="save-button" type="button" aria-label="${isSaved ? "取消收藏" : "收藏岗位"}" aria-pressed="${isSaved}" data-save="${escapeHtml(job.id)}">${isSaved ? "★" : "☆"}</button>
    </div>
    <p class="job-summary">${escapeHtml(job.summary || "岗位详情请查看招聘页面。")}</p>
    <div class="job-tags">${tags.map((tag, index) => `<span class="tag ${index === 0 ? "city" : ""}">${escapeHtml(tag)}</span>`).join("")}</div>
    <div class="job-bottom"><span>${escapeHtml(job.platform || "公开招聘信息")} · ${job.postedAt ? `发布 ${formatDate(job.postedAt)}` : `核验 ${formatDate(job.checkedAt)}`}</span><a class="job-link" href="${safeUrl(job.url)}" target="_blank" rel="noopener noreferrer">查看原始岗位</a></div>`;
  return card;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:", "mailto:"].includes(url.protocol) ? escapeHtml(url.href) : "#";
  } catch {
    return "#";
  }
}

function render() {
  const query = searchInput.value.trim().toLowerCase();
  const city = citySelect.value;
  const direction = directionSelect.value;
  const filtered = state.jobs.filter((job) => {
    const searchable = `${job.title} ${job.company} ${job.city} ${job.direction} ${job.summary} ${job.requirements} ${job.platform}`.toLowerCase();
    return (!query || searchable.includes(query)) && matchesCity(job, city) && matchesDirection(job, direction) && (!state.onlySaved || state.saved.has(job.id));
  });

  filtered.sort((left, right) => Number(right.city?.includes("上海")) - Number(left.city?.includes("上海")) || String(right.checkedAt || "").localeCompare(String(left.checkedAt || "")));
  jobList.replaceChildren(...filtered.map(jobCard));
  document.querySelector("#result-count").textContent = `${filtered.length} 个岗位`;
  document.querySelector("#saved-count").textContent = state.saved.size;
  document.querySelector("#empty-state").hidden = filtered.length !== 0;
}

function getCompanyPrefs(company) {
  const saved = state.companyPrefs[company.id] || {};
  const defaultEntry = company.entryType?.includes("飞书") ? "飞书招聘页" : company.entryType?.includes("邮箱") ? "邮箱直投" : company.entryType?.includes("内推") ? "建议内推" : "官网";
  return {
    status: saved.status || company.myStatus || "待投递",
    entryType: saved.entryType || defaultEntry,
    applicationUrl: saved.applicationUrl || company.url || "",
    note: saved.note || company.note || ""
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

function persistCompanyPrefs() {
  localStorage.setItem("intern-radar-company-prefs", JSON.stringify(state.companyPrefs));
}

function companyCard(company) {
  const prefs = getCompanyPrefs(company);
  const applicationUrl = prefs.applicationUrl;
  const validation = validateApplicationUrl(applicationUrl);
  const savedAudit = state.companyChecks[company.id];
  const audit = applicationUrl === company.url && savedAudit?.url === company.url ? savedAudit : null;
  let auditText = "未巡检";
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
      auditText = "自动巡检疑似误报 · 浏览器确认";
    }
  } else if (applicationUrl !== company.url) {
    auditText = "自定义入口 · 等待巡检";
  }

  const card = document.createElement("article");
  card.className = "company-card";
  card.innerHTML = `
    <div class="company-card-top"><div><p class="company-category">${escapeHtml(company.category)}</p><h3>${escapeHtml(company.name)}</h3></div></div>
    <p class="company-focus">${escapeHtml(company.focus || "AI 算法与工程实习")}</p>
    <div class="company-meta"><span class="tag city">${escapeHtml(company.city || "城市未注明")}</span><span class="tag">${escapeHtml(prefs.entryType)}</span></div>
    <div class="company-controls">
      <label>投递入口类型<select data-company-field="entryType" data-company-id="${escapeHtml(company.id)}">${entryTypes.map((type) => `<option ${type === prefs.entryType ? "selected" : ""}>${type}</option>`).join("")}</select></label>
      <label>我的状态<select data-company-field="status" data-company-id="${escapeHtml(company.id)}">${applicationStatuses.map((status) => `<option ${status === prefs.status ? "selected" : ""}>${status}</option>`).join("")}</select></label>
      <label class="company-url-field ${validation.valid ? "" : "invalid"}">投递链接<input type="text" value="${escapeHtml(applicationUrl)}" data-company-field="applicationUrl" data-company-id="${escapeHtml(company.id)}" aria-label="${escapeHtml(company.name)}投递链接"><span class="url-error" ${validation.valid ? "hidden" : ""}>请输入有效的 http、https 或 mailto 链接</span></label>
      <label class="company-note-field">备注<textarea data-company-field="note" data-company-id="${escapeHtml(company.id)}" maxlength="500" placeholder="投递日期、内推人、面试反馈…">${escapeHtml(prefs.note)}</textarea></label>
    </div>
    <div class="company-bottom"><a class="company-apply" ${validation.valid ? `href="${safeUrl(applicationUrl)}"` : "aria-disabled=\"true\" tabindex=\"-1\""} target="_blank" rel="noopener noreferrer">打开投递入口</a><span class="company-audit ${auditClass}">${escapeHtml(auditText)}</span></div>
    ${company.email ? `<div class="company-audit email">直投邮箱 <a href="mailto:${encodeURIComponent(company.email)}">${escapeHtml(company.email)}</a></div>` : ""}`;
  return card;
}

function renderCompanies() {
  const query = document.querySelector("#company-search").value.trim().toLowerCase();
  const city = document.querySelector("#company-city").value;
  const status = document.querySelector("#company-status").value;
  const filtered = state.companies.filter((company) => {
    const searchable = `${company.name} ${company.category} ${company.city} ${company.focus} ${company.entryType}`.toLowerCase();
    const cityMatches = city === "all" || (city === "其他" ? !["上海", "北京", "杭州", "深圳"].some((name) => company.city?.includes(name)) : company.city?.includes(city));
    return (!query || searchable.includes(query)) && (state.activeCategory === "all" || company.category === state.activeCategory) && cityMatches && (status === "all" || getCompanyPrefs(company).status === status);
  });
  companyList.replaceChildren(...filtered.map(companyCard));
  document.querySelector("#company-heading").textContent = `${state.companies.length} 家垂直目标公司`;
  document.querySelector("#company-count").textContent = `${filtered.length} 家公司`;
  document.querySelector("#company-empty").hidden = filtered.length !== 0;
  renderProgress();
}

function renderProgress() {
  const progress = document.querySelector("#company-progress");
  const counts = applicationStatuses.map((status) => [status, state.companies.filter((company) => getCompanyPrefs(company).status === status).length]);
  progress.replaceChildren(...counts.map(([status, count]) => {
    const item = document.createElement("div");
    item.className = `progress-item ${count ? "active" : ""}`;
    item.innerHTML = `<span>${status}</span><strong>${count}</strong>`;
    return item;
  }));
}

function renderCompanyTabs() {
  const categoryLabels = {
    "一线大厂 & 核心 AI 实验室": "一线大厂",
    "大模型 & Agent 明星初创": "明星初创",
    "外企 & 新型研发机构": "外企与研究院",
    "练手中厂 & 垂直赛道": "练手中厂",
    "早期小厂 / 种子团队": "早期初创"
  };
  const categories = [...new Set(state.companies.map((company) => company.category))];
  const tabs = [{ value: "all", label: "全部" }, ...categories.map((category) => ({ value: category, label: categoryLabels[category] || category }))];
  const container = document.querySelector("#company-tabs");
  container.replaceChildren(...tabs.map((tab) => {
    const count = tab.value === "all" ? state.companies.length : state.companies.filter((company) => company.category === tab.value).length;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "company-tab";
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", String(state.activeCategory === tab.value));
    button.dataset.category = tab.value;
    button.innerHTML = `${escapeHtml(tab.label)}<span class="company-tab-count">${count}</span>`;
    return button;
  }));
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-save]");
  if (!button) return;
  const id = button.dataset.save;
  if (state.saved.has(id)) state.saved.delete(id);
  else state.saved.add(id);
  localStorage.setItem("intern-radar-saved", JSON.stringify([...state.saved]));
  render();
});

document.querySelector("#saved-toggle").addEventListener("click", (event) => {
  state.onlySaved = !state.onlySaved;
  event.currentTarget.setAttribute("aria-pressed", String(state.onlySaved));
  render();
});

function saveCompanyField(field, rerender) {
  const { companyId, companyField } = field.dataset;
  state.companyPrefs[companyId] ||= {};
  state.companyPrefs[companyId][companyField] = field.value.trim();
  persistCompanyPrefs();
  if (rerender) renderCompanies();
}

function updateApplicationLink(input) {
  const card = input.closest(".company-card");
  const label = input.closest(".company-url-field");
  const link = card.querySelector(".company-apply");
  const error = label.querySelector(".url-error");
  const validation = validateApplicationUrl(input.value);
  label.classList.toggle("invalid", !validation.valid);
  error.hidden = validation.valid;
  saveCompanyField(input, false);
  if (validation.valid) {
    link.href = validation.value;
    link.removeAttribute("aria-disabled");
    link.removeAttribute("tabindex");
  } else {
    link.removeAttribute("href");
    link.setAttribute("aria-disabled", "true");
    link.tabIndex = -1;
  }
  card.querySelector(".company-audit").textContent = validation.valid ? "自定义入口 · 等待巡检" : "链接格式不正确";
}

companyList.addEventListener("input", (event) => {
  const field = event.target.closest("[data-company-field]");
  if (!field) return;
  if (field.dataset.companyField === "applicationUrl") updateApplicationLink(field);
  else if (field.dataset.companyField === "note") saveCompanyField(field, false);
});

companyList.addEventListener("change", (event) => {
  const field = event.target.closest("[data-company-field]");
  if (!field) return;
  if (["entryType", "status"].includes(field.dataset.companyField)) saveCompanyField(field, true);
});

document.querySelector("#company-tabs").addEventListener("click", (event) => {
  const tab = event.target.closest("[data-category]");
  if (!tab) return;
  state.activeCategory = tab.dataset.category;
  renderCompanyTabs();
  renderCompanies();
});

for (const control of ["#company-search", "#company-city", "#company-status"]) {
  document.querySelector(control).addEventListener("input", renderCompanies);
  document.querySelector(control).addEventListener("change", renderCompanies);
}

for (const control of [searchInput, citySelect, directionSelect]) control.addEventListener("input", render);
citySelect.addEventListener("change", render);
directionSelect.addEventListener("change", render);

function populateJobCityFilter() {
  const cities = ["上海", "北京", "杭州", "深圳", "其他"];
  const options = [new Option(`所有城市 (${state.jobs.length})`, "all")];
  for (const city of cities) {
    const count = state.jobs.filter((job) => matchesCity(job, city)).length;
    if (!count) continue;
    const label = city === "上海" ? `上海优先 (${count})` : city === "其他" ? `其他城市 (${count})` : `${city} (${count})`;
    options.push(new Option(label, city));
  }
  citySelect.replaceChildren(...options);
}

function isValidCompanyUrl(value) {
  return validateApplicationUrl(value).valid;
}

function persistCustomCompanies() {
  localStorage.setItem("intern-radar-custom-companies", JSON.stringify(state.customCompanies));
}

function openAddCompanyDialog() {
  const form = document.querySelector("#add-company-form");
  const categorySelect = form.elements.category;
  categorySelect.replaceChildren(...[...new Set(state.baseCompanies.map((company) => company.category))].map((category) => new Option(category, category)));
  document.querySelector("#add-company-error").textContent = "";
  document.querySelector("#add-company-dialog").showModal();
}

document.querySelector("#add-company-button").addEventListener("click", openAddCompanyDialog);
document.querySelector(".dialog-close").addEventListener("click", () => document.querySelector("#add-company-dialog").close());
document.querySelector("#cancel-add-company").addEventListener("click", () => document.querySelector("#add-company-dialog").close());

document.querySelector("#add-company-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  const url = validateApplicationUrl(values.url);
  if (!url.valid) {
    document.querySelector("#add-company-error").textContent = "链接需为有效的 http、https 或 mailto 地址。";
    return;
  }
  const id = `custom-${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;
  state.customCompanies.push({
    id,
    name: values.name.trim(),
    category: values.category,
    city: values.city.trim(),
    entryType: values.entryType,
    url: url.value,
    focus: values.focus.trim(),
    custom: true
  });
  state.companies.push(state.customCompanies.at(-1));
  persistCustomCompanies();
  form.reset();
  document.querySelector("#add-company-dialog").close();
  renderCompanyTabs();
  renderCompanies();
});

function downloadBackup() {
  const backup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    companyPrefs: state.companyPrefs,
    customCompanies: state.customCompanies,
    savedJobs: [...state.saved]
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `intern-radar-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

document.querySelector("#export-data").addEventListener("click", downloadBackup);
document.querySelector("#import-data-button").addEventListener("click", () => document.querySelector("#import-data").click());
document.querySelector("#import-data").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const backup = JSON.parse(await file.text());
    const validCustomCompanies = Array.isArray(backup.customCompanies) && backup.customCompanies.every((company) => company.id && company.name && company.category && isValidCompanyUrl(company.url));
    if (backup.version !== 1 || !backup.companyPrefs || !Array.isArray(backup.savedJobs) || !validCustomCompanies) throw new Error("备份格式不正确");
    state.companyPrefs = backup.companyPrefs;
    state.customCompanies = backup.customCompanies;
    state.saved = new Set(backup.savedJobs);
    state.companies = [...state.baseCompanies, ...state.customCompanies];
    persistCompanyPrefs();
    persistCustomCompanies();
    localStorage.setItem("intern-radar-saved", JSON.stringify([...state.saved]));
    render();
    renderCompanyTabs();
    renderCompanies();
    document.querySelector("#audit-status").textContent = "JSON 备份已导入";
  } catch (error) {
    window.alert(`无法导入备份：${error.message}`);
  } finally {
    event.target.value = "";
  }
});

fetch("data/jobs.json")
  .then((response) => {
    if (!response.ok) throw new Error("无法读取岗位数据");
    return response.json();
  })
  .then((jobs) => {
    state.jobs = jobs;
    populateJobCityFilter();
    const latest = jobs.reduce((date, job) => job.checkedAt > date ? job.checkedAt : date, "");
    document.querySelector("#last-updated").textContent = latest ? `最近核验 ${formatDate(latest)}` : "等待首次采集";
    render();
  })
  .catch(() => {
    document.querySelector("#last-updated").textContent = "岗位数据暂时无法载入";
    document.querySelector("#empty-state").hidden = false;
  });

Promise.all([
  fetch("data/companies.json").then((response) => response.json()),
  fetch("data/company_checks.json").then((response) => response.ok ? response.json() : [])
])
  .then(([companies, checks]) => {
    state.baseCompanies = companies;
    state.companies = [...companies, ...state.customCompanies];
    state.companyChecks = Object.fromEntries(checks.map((check) => [check.id, check]));
    const latestAudit = checks.reduce((latest, check) => check.checkedAt > latest ? check.checkedAt : latest, "");
    const invalidCount = checks.filter((check) => check.status === "invalid").length;
    const manualCount = checks.filter((check) => check.status === "manual_check").length;
    const keywordCount = checks.filter((check) => check.matchedKeywords?.length).length;
    const blockedCount = checks.filter((check) => ["blocked", "error", "redirect_loop"].includes(check.status)).length;
    const clientPages = checks.filter((check) => check.renderMode === "client").length;
    document.querySelector("#audit-status").textContent = latestAudit ? `最近巡检 ${formatDate(latestAudit)} · ${keywordCount} 处命中词 · ${clientPages} 个前端动态页 · ${invalidCount} 个返回 404 · ${manualCount + blockedCount} 个待人工确认` : "官网巡检等待首次运行";
    document.querySelector("#company-heading").textContent = `${state.companies.length} 家垂直目标公司`;
    renderCompanyTabs();
    renderCompanies();
  })
  .catch(() => {
    document.querySelector("#audit-status").textContent = "公司清单暂时无法载入";
  });
