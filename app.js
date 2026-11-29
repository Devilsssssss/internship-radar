const state = {
  jobs: [],
  companies: [],
  companyChecks: {},
  companyPrefs: JSON.parse(localStorage.getItem("intern-radar-company-prefs") || "{}"),
  saved: new Set(JSON.parse(localStorage.getItem("intern-radar-saved") || "[]")),
  onlySaved: false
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
  if (city === "其他") return !["上海", "北京", "杭州"].some((name) => job.city?.includes(name));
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
  const tags = [job.city || "地点未注明", job.direction, job.platform].filter(Boolean);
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
  return { status: saved.status || company.myStatus || "待投递", entryType: saved.entryType || defaultEntry };
}

function companyCard(company) {
  const prefs = getCompanyPrefs(company);
  const applicationUrl = state.companyPrefs[company.id]?.applicationUrl || company.url;
  const savedAudit = state.companyChecks[company.id];
  const audit = applicationUrl === company.url && savedAudit?.url === company.url ? savedAudit : null;
  let auditText = "未巡检";
  let auditClass = "";
  if (audit) {
    if (audit.status === "invalid") {
      auditText = `链接失效 · ${audit.httpStatus || audit.error || "访问失败"}`;
      auditClass = "invalid";
    } else if (audit.status === "ok") {
      const matches = audit.matchedKeywords || [];
      auditText = matches.length ? `命中 ${matches.slice(0, 3).join("、")}` : "页面可访问 · 未命中关键词";
      if (audit.contentChanged) {
        auditText += audit.newKeywords?.length ? ` · 新增 ${audit.newKeywords.slice(0, 2).join("、")}` : " · 内容有变化";
        auditClass = "changed";
      }
    } else if (audit.status === "blocked") {
      auditText = `访问受限 · ${audit.httpStatus || "招聘页跳转/反爬"}`;
    } else if (audit.status === "error") {
      auditText = "巡检网络或证书异常";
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
      <label class="company-url-field">投递链接<input type="url" value="${escapeHtml(applicationUrl)}" data-company-field="applicationUrl" data-company-id="${escapeHtml(company.id)}" aria-label="${escapeHtml(company.name)}投递链接"></label>
    </div>
    <div class="company-bottom"><a class="company-apply" href="${safeUrl(applicationUrl)}" target="_blank" rel="noopener noreferrer">打开投递入口</a><span class="company-audit ${auditClass}">${escapeHtml(auditText)}</span></div>
    ${company.email ? `<div class="company-audit email">直投邮箱 <a href="mailto:${encodeURIComponent(company.email)}">${escapeHtml(company.email)}</a></div>` : ""}`;
  return card;
}

function renderCompanies() {
  const query = document.querySelector("#company-search").value.trim().toLowerCase();
  const category = document.querySelector("#company-category").value;
  const city = document.querySelector("#company-city").value;
  const status = document.querySelector("#company-status").value;
  const filtered = state.companies.filter((company) => {
    const searchable = `${company.name} ${company.category} ${company.city} ${company.focus} ${company.entryType}`.toLowerCase();
    const cityMatches = city === "all" || (city === "其他" ? !["上海", "北京", "杭州", "深圳"].some((name) => company.city?.includes(name)) : company.city?.includes(city));
    return (!query || searchable.includes(query)) && (category === "all" || company.category === category) && cityMatches && (status === "all" || getCompanyPrefs(company).status === status);
  });
  companyList.replaceChildren(...filtered.map(companyCard));
  document.querySelector("#company-count").textContent = `${filtered.length} 家公司`;
  document.querySelector("#company-empty").hidden = filtered.length !== 0;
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

companyList.addEventListener("change", (event) => {
  const field = event.target.closest("[data-company-field]");
  if (!field) return;
  const { companyId, companyField } = field.dataset;
  state.companyPrefs[companyId] ||= {};
  state.companyPrefs[companyId][companyField] = field.value.trim();
  localStorage.setItem("intern-radar-company-prefs", JSON.stringify(state.companyPrefs));
  renderCompanies();
});

for (const control of ["#company-search", "#company-category", "#company-city", "#company-status"]) {
  document.querySelector(control).addEventListener("input", renderCompanies);
  document.querySelector(control).addEventListener("change", renderCompanies);
}

for (const control of [searchInput, citySelect, directionSelect]) control.addEventListener("input", render);
citySelect.addEventListener("change", render);
directionSelect.addEventListener("change", render);

fetch("data/jobs.json")
  .then((response) => {
    if (!response.ok) throw new Error("无法读取岗位数据");
    return response.json();
  })
  .then((jobs) => {
    state.jobs = jobs;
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
    state.companies = companies;
    state.companyChecks = Object.fromEntries(checks.map((check) => [check.id, check]));
    const categories = [...new Set(companies.map((company) => company.category))];
    const categorySelect = document.querySelector("#company-category");
    categorySelect.insertAdjacentHTML("beforeend", categories.map((name) => `<option>${escapeHtml(name)}</option>`).join(""));
    const latestAudit = checks.reduce((latest, check) => check.checkedAt > latest ? check.checkedAt : latest, "");
    const invalidCount = checks.filter((check) => check.status === "invalid").length;
    const keywordCount = checks.filter((check) => check.matchedKeywords?.length).length;
    const blockedCount = checks.filter((check) => ["blocked", "error"].includes(check.status)).length;
    document.querySelector("#audit-status").textContent = latestAudit ? `最近巡检 ${formatDate(latestAudit)} · ${keywordCount} 处命中词 · ${invalidCount} 个返回 404 · ${blockedCount} 个访问受限` : "官网巡检等待首次运行";
    document.querySelector("#company-heading").textContent = `${companies.length} 家垂直目标公司`;
    renderCompanies();
  })
  .catch(() => {
    document.querySelector("#audit-status").textContent = "公司清单暂时无法载入";
  });
