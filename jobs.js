(() => {
  const list = document.querySelector("#job-list");
  const statusLine = document.querySelector("#job-feed-status");
  const search = document.querySelector("#job-search");
  const cityFilter = document.querySelector("#job-city");
  const directionFilter = document.querySelector("#job-direction");
  const unappliedFilter = document.querySelector("#job-unapplied");
  const panel = document.querySelector("#job-list-panel");
  const companyPanel = document.querySelector("#company-board");
  const jobTab = document.querySelector("#job-list-tab");
  const companyTab = document.querySelector("#company-list-tab");
  const tabs = [jobTab, companyTab];
  const dialog = document.querySelector("#job-dialog");
  const form = document.querySelector("#job-form");
  const formError = document.querySelector("#job-form-error");
  const jobState = { items: [], generatedAt: "", sourceErrors: [] };
  const statuses = ["待投递", "已投", "约面", "挂", "收藏"];

  function setDirectory(view) {
    const showCompanies = view === "companies";
    panel.hidden = showCompanies;
    companyPanel.hidden = !showCompanies;
    tabs.forEach((tab) => {
      const selected = tab === (showCompanies ? companyTab : jobTab);
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    if (!showCompanies) search.focus({ preventScroll: true });
  }

  tabs.forEach((tab) => tab.addEventListener("click", () => setDirectory(tab === companyTab ? "companies" : "jobs")));

  document.querySelector(".job-radar-tabs").addEventListener("keydown", (event) => {
    const index = tabs.indexOf(event.target);
    const offset = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (index < 0 || (offset === undefined && !["Home", "End"].includes(event.key))) return;
    event.preventDefault();
    const next = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs[1] : tabs[(index + offset + tabs.length) % tabs.length];
    next.focus();
    next.click();
  });

  function allJobs() {
    const customJobs = state.personal.customJobs.map((job) => ({ ...job, source: "手动收录", status: "来源状态未核实", publishedAt: "", lastCheckedAt: "" }));
    return [...customJobs, ...jobState.items];
  }

  function displayDate(value) {
    if (!value) return "页面未显示日期";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "numeric", day: "numeric" }).format(date);
  }

  function card(job) {
    const prefs = state.personal.jobPrefs[job.id] || {};
    const city = job.city || "城市未注明";
    const tags = [city, job.direction || "AI 实习", job.status || "状态未核实"];
    const sourceUrl = job.sourceUrl || "";
    const applyUrl = job.applyUrl || sourceUrl;
    return `<article class="job-card" data-job-id="${escapeHtml(job.id)}">
      <div class="job-card-main"><div class="job-card-top"><span class="job-company">${escapeHtml(job.company)}</span><span class="job-status ${job.status === "招聘中" ? "verified" : "unverified"}">${escapeHtml(job.status || "状态未核实")}</span></div>
        <h3>${applyUrl ? `<a href="${escapeHtml(httpSource(applyUrl))}" target="_blank" rel="noopener noreferrer">${escapeHtml(job.title)} <span aria-hidden="true">↗</span></a>` : escapeHtml(job.title)}</h3>
        <div class="job-tags">${tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</div>
        ${job.requirements ? `<p class="job-requirements">${escapeHtml(job.requirements)}</p>` : ""}
        <div class="job-evidence"><span>${escapeHtml(job.source || "手动收录")}</span><span>页面日期：${escapeHtml(displayDate(job.publishedAt))}</span><span>最近核验：${escapeHtml(displayDate(job.lastCheckedAt || job.checkedAt))}</span>${prefs.statusChangedAt ? `<span>我的状态更新：${escapeHtml(displayDate(prefs.statusChangedAt))}</span>` : ""}</div>
        <div class="job-card-followup"><label>我的进度<select data-job-field="status" data-job-id="${escapeHtml(job.id)}">${statuses.map((status) => `<option${status === (prefs.status || "待投递") ? " selected" : ""}>${status}</option>`).join("")}</select></label>
          <label class="job-note">备注<input data-job-field="note" data-job-id="${escapeHtml(job.id)}" maxlength="1000" value="${escapeHtml(prefs.note || "")}" placeholder="投递时间、内推人或跟进计划"></label>
          ${sourceUrl ? `<a class="job-source-link" href="${escapeHtml(httpSource(sourceUrl))}" target="_blank" rel="noopener noreferrer">来源页面</a>` : ""}
          <button type="button" class="text-button" data-save-job="${escapeHtml(job.id)}">存入资料库</button></div>
      </div>
    </article>`;
  }

  function render() {
    const query = search.value.trim().toLocaleLowerCase();
    const city = cityFilter.value;
    const direction = directionFilter.value;
    const items = allJobs().filter((job) => {
      const prefs = state.personal.jobPrefs[job.id] || {};
      const text = [job.company, job.title, job.city, job.locations, job.direction, job.requirements, job.source].join(" ").toLocaleLowerCase();
      const cityMatches = !city || (city === "其他" ? !["上海", "北京", "杭州", "深圳"].some((name) => (job.locations || job.city || "").includes(name)) : (job.locations || job.city || "").includes(city));
      const directionMatches = !direction || (job.direction || "").includes(direction.replace(" / RL", "")) || (direction === "后训练 / RL" && /后训练|RL|强化学习|GRPO|PPO|SFT/i.test(text));
      const unapplied = !unappliedFilter.checked || !prefs.status || prefs.status === "待投递";
      return (!query || text.includes(query)) && cityMatches && directionMatches && unapplied;
    }).sort((a, b) => Number(a.city !== "上海") - Number(b.city !== "上海") || (b.publishedAt || "").localeCompare(a.publishedAt || ""));
    list.innerHTML = items.map(card).join("");
    if (!items.length) list.innerHTML = '<div class="job-empty"><strong>暂时没有匹配岗位</strong><span>可以调整筛选，或手动收录看到的 BOSS 直聘、小红书岗位。</span></div>';
    const checkedAt = jobState.generatedAt ? new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(jobState.generatedAt)) : "暂无更新时间";
    statusLine.textContent = `显示 ${items.length} 条岗位 · 数据更新于 ${checkedAt}${jobState.sourceErrors.length ? " · 部分来源暂不可用" : ""}`;
  }

  list.addEventListener("change", (event) => {
    const field = event.target.closest("[data-job-field]");
    if (!field) return;
    const { jobId, jobField } = field.dataset;
    const previous = state.personal.jobPrefs[jobId] || {};
    const updated = { ...previous, [jobField]: field.value };
    if (jobField === "status") updated.statusChangedAt = new Date().toISOString();
    const jobPrefs = { ...state.personal.jobPrefs, [jobId]: updated };
    if (!savePersonalData({ ...state.personal, jobPrefs })) return;
    if (jobField === "status") {
      render();
      const next = list.querySelector(`[data-job-id="${CSS.escape(jobId)}"] [data-job-field="status"]`);
      (next || list).focus({ preventScroll: true });
    }
  });
  list.addEventListener("click", event => {
    const button = event.target.closest("[data-save-job]");
    if (!button) return;
    const job = allJobs().find(item => item.id === button.dataset.saveJob);
    if (!job) return;
    document.dispatchEvent(new CustomEvent("save-item-to-library", { detail: {
      title: `${job.company} · ${job.title}`, kind: "岗位 JD",
      direction: job.direction?.includes("具身") ? "具身智能" : job.direction?.includes("多模态") ? "多模态" : job.direction?.includes("Agent") ? "Agent" : job.direction?.includes("RL") ? "后训练 / RL" : "大模型",
      company: job.company, url: job.applyUrl || job.sourceUrl || "",
      content: job.requirements || "", note: [job.source ? `来源：${job.source}` : "", job.publishedAt ? `页面日期：${job.publishedAt}` : "发布时间未显示"].filter(Boolean).join("\n")
    }}));
  });
  list.addEventListener("input", (event) => {
    const field = event.target.closest('[data-job-field="note"]');
    if (!field) return;
    const previous = state.personal.jobPrefs[field.dataset.jobId] || {};
    const jobPrefs = { ...state.personal.jobPrefs, [field.dataset.jobId]: { ...previous, note: field.value } };
    savePersonalData({ ...state.personal, jobPrefs });
  });
  for (const control of [search, cityFilter, directionFilter, unappliedFilter]) control.addEventListener(control === search ? "input" : "change", render);
  document.addEventListener("backup-imported", render);

  function openDialog() { form.reset(); formError.textContent = ""; dialog.showModal(); }
  document.querySelector("#add-job-button").addEventListener("click", openDialog);
  dialog.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
  document.querySelector("#cancel-job").addEventListener("click", () => dialog.close());
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    const sourceUrl = httpSource(values.sourceUrl);
    if (!sourceUrl || !values.company.trim() || !values.title.trim() || !values.city.trim()) {
      formError.textContent = "请填写公司、岗位、城市和有效的岗位原文链接。";
      return;
    }
    const id = `custom-job-${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;
    const customJobs = [...state.personal.customJobs, {
      id, company: values.company.trim(), title: values.title.trim(), city: values.city.trim(), locations: values.city.trim(),
      direction: values.direction.trim() || "AI 实习", sourceUrl, applyUrl: sourceUrl,
      requirements: values.requirements.trim(), source: "手动收录", status: "来源状态未核实", publishedAt: "", checkedAt: ""
    }];
    if (!savePersonalData({ ...state.personal, customJobs })) return;
    dialog.close();
    render();
  });

  fetch("data/internships.json?v=1", { cache: "no-cache" })
    .then((response) => { if (!response.ok) throw new Error("Internship feed unavailable"); return response.json(); })
    .then((snapshot) => {
      jobState.items = Array.isArray(snapshot.items) ? snapshot.items : [];
      jobState.generatedAt = snapshot.generatedAt || "";
      jobState.sourceErrors = snapshot.sourceErrors || [];
      render();
    })
    .catch(() => {
      jobState.sourceErrors.push("unavailable");
      render();
      statusLine.textContent = "岗位数据暂时无法载入。你仍可手动收录岗位或查看目标公司。";
    });
  render();
})();
