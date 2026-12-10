const masteryLevels = ["未看", "模糊", "已掌握"];
const interviewDirections = ["Agent", "后训练", "RL", "大模型工程", "多模态", "具身智能", "手撕"];
const interviewRounds = ["一面", "二面", "三面", "HR面"];
const interviewResults = ["待定", "通过", "挂"];
const questionCategories = ["LLM 基础", "后训练 SFT·LoRA", "RL·GRPO", "Agent·Tool Use", "RAG 与搜索", "多模态与具身", "高频手撕", "工程与统计"];
const studyFields = {
  review: {
    coding: "手撕算法题", theory: "八股与理论问题", projects: "项目追问与卡壳点", reflection: "复盘与标准回答"
  },
  collected: { questions: "核心题目列表", notes: "个人笔记" },
  question: { answer: "参考答案要点", followups: "常见深挖追问" }
};
const study = {
  view: "review", category: "", seeds: [], filteredQuestions: [], seedStatus: "loading",
  questionId: null, selfTest: false, editor: null
};
const get = (id) => document.getElementById(id);
const mainTabs = [...get("main-tabs").querySelectorAll("[role=tab]")];

function selectMainTab(panelId, focus = false) {
  for (const tab of mainTabs) {
    const active = tab.getAttribute("aria-controls") === panelId;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    get(tab.getAttribute("aria-controls")).hidden = !active;
    if (active && focus) tab.focus();
  }
}

for (const tab of mainTabs) tab.addEventListener("click", () => selectMainTab(tab.getAttribute("aria-controls")));
if (location.hash === "#questions") selectMainTab("questions");
get("main-tabs").addEventListener("keydown", (event) => {
  const index = mainTabs.indexOf(event.target);
  const offset = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (index < 0 || (offset === undefined && !["Home", "End"].includes(event.key))) return;
  const next = event.key === "Home" ? 0 : event.key === "End" ? mainTabs.length - 1 : (index + offset + mainTabs.length) % mainTabs.length;
  event.preventDefault();
  selectMainTab(mainTabs[next].getAttribute("aria-controls"), true);
});

function optionMarkup(values, selected) {
  return values.map((value) => `<option ${value === selected ? "selected" : ""}>${escapeHtml(value)}</option>`).join("");
}

function selectedCompany(record) {
  return state.companies.find((company) => interviewMatchesCompany(record, company));
}

function companyGroup(record) {
  const company = selectedCompany(record);
  return company ? [`id:${company.id}`, company.name] : [`name:${interviewCompanyKey(record.companyName)}`, record.companyName];
}

function populateCompanyFilter(selected = get("interview-company").value) {
  const companies = new Map(state.companies.map(({ id, name }) => [`id:${id}`, name]));
  for (const record of state.personal.interviews) {
    const [key, name] = companyGroup(record);
    if (!companies.has(key)) companies.set(key, name);
  }
  const ordered = [...companies].sort((left, right) => left[1].localeCompare(right[1], "zh-CN"));
  get("interview-company").replaceChildren(new Option("全部公司", ""), ...ordered.map(([key, label]) => new Option(label, key)));
  get("interview-company").value = companies.has(selected) ? selected : "";
}

function searchMatches(query, values) {
  return query.toLowerCase().trim().split(/\s+/).filter(Boolean).every((word) => values.join(" ").toLowerCase().includes(word));
}

function studyContent(title, value) {
  return value ? `<section class="study-content"><h4>${title}</h4><p>${escapeHtml(value)}</p></section>` : "";
}

function interviewCard(record) {
  const review = record.kind === "review";
  const source = record.sourceUrl
    ? `<a href="${escapeHtml(record.sourceUrl)}" target="_blank" rel="noopener noreferrer">打开来源</a>` : "";
  const fields = Object.entries(studyFields[record.kind]).map(([key, label]) => studyContent(label, record[key])).join("");
  return `<article class="interview-card">
    <div class="record-heading">
      <div class="study-tags">
        <span class="tag">${review ? "我的复盘" : "他人面经"}</span>
        ${review ? `<span class="tag">${record.round}</span><span class="tag">${record.result}</span><time datetime="${record.date}">${formatDate(record.date)}</time>` : ""}
        ${record.directions.map((direction) => `<span class="tag city">${direction}</span>`).join("")}
      </div>
      <div class="record-actions">
        <button type="button" class="action-button" data-edit-interview="${record.id}">编辑</button>
        <button type="button" class="action-button danger" data-delete-interview="${record.id}">删除</button>
      </div>
    </div>
    ${fields || '<p class="record-placeholder">暂无复盘正文</p>'}
    <div class="record-footer">
      <label>掌握度 <select data-interview-level="${record.id}">${optionMarkup(masteryLevels, record.mastery)}</select></label>
      ${source}
    </div>
  </article>`;
}

function renderInterviews() {
  const companyFilter = get("interview-company").value;
  if (!companyFilter && study.view === "all") study.view = "review";
  for (const button of get("interview-views").querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.interviewView === study.view));
    if (button.dataset.interviewView === "all") button.hidden = !companyFilter;
  }
  const direction = get("interview-direction").value;
  const mastery = get("interview-mastery").value;
  const query = get("interview-search").value;
  const groups = new Map();
  let count = 0;
  for (const record of state.personal.interviews) {
    const [key, name] = companyGroup(record);
    if (companyFilter && key !== companyFilter) continue;
    if (study.view !== "all" && record.kind !== study.view) continue;
    if (direction && !record.directions.includes(direction)) continue;
    if (mastery && record.mastery !== mastery) continue;
    if (!searchMatches(query, [name, ...record.directions, ...Object.keys(studyFields[record.kind]).map((key) => record[key]), record.round, record.result])) continue;
    if (!groups.has(key)) groups.set(key, { name, records: [] });
    groups.get(key).records.push(record);
    count++;
  }
  get("interview-count").textContent = `${count} 条面经`;
  get("interview-list").innerHTML = count ? [...groups].sort((left, right) => left[1].name.localeCompare(right[1].name, "zh-CN"))
    .map(([key, { name, records }]) => `<section class="interview-group">
      <header><h2>${escapeHtml(name)}</h2>
        ${key.startsWith("id:") ? `<button type="button" class="text-button" data-return-company="${escapeHtml(key.slice(3))}">查看投递卡片</button>` : ""}
      </header>${records.sort((a, b) => (b.date || b.updatedAt).localeCompare(a.date || a.updatedAt)).map(interviewCard).join("")}
    </section>`).join("") : '<div class="empty-state"><strong>当前没有面经</strong><span>可新增复盘、粘贴收录，或调整筛选。</span></div>';
}

function resetInterviewFilters() {
  for (const id of ["interview-search", "interview-direction", "interview-mastery", "interview-company"]) get(id).value = "";
}

companyList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-open-interviews]");
  if (!button) return;
  resetInterviewFilters();
  populateCompanyFilter(`id:${button.dataset.openInterviews}`);
  study.view = "all";
  renderInterviews();
  selectMainTab("interviews", true);
  window.scrollTo(0, 0);
});

get("interview-views").addEventListener("click", (event) => {
  const button = event.target.closest("[data-interview-view]");
  if (!button) return;
  study.view = button.dataset.interviewView;
  renderInterviews();
});
get("interview-search").addEventListener("input", renderInterviews);
for (const id of ["interview-company", "interview-direction", "interview-mastery"]) get(id).addEventListener("change", renderInterviews);

function saveInterviews(interviews) {
  if (!savePersonalData({ ...state.personal, interviews })) return false;
  renderCompanies();
  populateCompanyFilter();
  renderInterviews();
  return true;
}

get("interview-list").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const { editInterview, deleteInterview, returnCompany } = button.dataset;
  if (returnCompany) {
    const company = state.companies.find(({ id }) => id === returnCompany);
    state.activeCategory = "all";
    companySearch.value = company.name;
    get("company-city").value = "all";
    get("company-status").value = "all";
    onlyUnapplied.checked = false;
    hideRejected.checked = false;
    renderCompanyTabs();
    renderCompanies();
    selectMainTab("applications", true);
    [...companyList.querySelectorAll("[data-open-interviews]")].find((item) => item.dataset.openInterviews === returnCompany)?.focus();
  } else if (editInterview) {
    const record = state.personal.interviews.find(({ id }) => id === editInterview);
    openStudyEditor(record.kind, record);
  } else if (deleteInterview && window.confirm("删除这条面经？")) {
    if (saveInterviews(state.personal.interviews.filter(({ id }) => id !== deleteInterview))) {
      get(study.view === "collected" ? "add-collected" : "add-review").focus();
      showFeedback("已删除面经");
    }
  }
});
get("interview-list").addEventListener("change", (event) => {
  const select = event.target.closest("[data-interview-level]");
  if (!select) return;
  const id = select.dataset.interviewLevel;
  const previous = state.personal.interviews.find((record) => record.id === id);
  if (!saveInterviews(state.personal.interviews.map((record) => record.id === id ? { ...record, mastery: select.value } : record))) {
    select.value = previous.mastery;
    return;
  }
  (get("interview-list").querySelector(`[data-interview-level="${id}"]`) || get("interview-mastery")).focus();
});

const questionReader = get("question-reader");
const questionList = get("question-list");

function renderQuestions() {
  const list = [...study.seeds, ...state.personal.customQuestions];
  const query = get("question-search").value;
  const level = get("question-mastery").value;
  const counts = Object.fromEntries(masteryLevels.map((mastery) => [mastery, 0]));
  for (const card of list) counts[state.personal.questionPrefs[card.id]?.mastery || "未看"]++;
  const mastered = list.length ? Math.round(counts["已掌握"] / list.length * 100) : 0;
  get("question-progress").innerHTML = `<div class="question-progress-copy"><strong>${list.length} 道题</strong><span>未看 ${counts["未看"]}</span><span>模糊 ${counts["模糊"]}</span><span>已掌握 ${counts["已掌握"]}</span></div><div class="question-progress-track" role="img" aria-label="${mastered}% 已掌握"><span style="width:${mastered}%"></span></div>`;
  get("question-categories").innerHTML = [["", "全部"], ...questionCategories.map((category) => [category, category])]
    .map(([value, label]) => {
      const count = value ? list.filter((card) => card.category === value).length : list.length;
      return `<button type="button" data-question-category="${escapeHtml(value)}" aria-pressed="${value === study.category}"${count ? "" : " disabled"}>${escapeHtml(label)}<span class="category-count">${count}</span></button>`;
    }).join("");

  const filtered = list.filter((card) => {
    const { mastery = "未看", note = "" } = state.personal.questionPrefs[card.id] || {};
    const matchesLevel = !level || (level === "unmastered" ? mastery !== "已掌握" : mastery === level);
    return matchesLevel && (!study.category || study.category === card.category) &&
      searchMatches(query, [card.title, card.category, card.answer, card.explanation, card.example, card.followups, note]);
  });
  study.filteredQuestions = filtered;
  if (!filtered.some(({ id }) => id === study.questionId)) study.questionId = filtered[0]?.id;
  get("question-count").textContent = `${filtered.length} / ${list.length} 道题`;
  get("random-question").disabled = !filtered.length;
  questionList.innerHTML = filtered.map((card) => {
    const mastery = state.personal.questionPrefs[card.id]?.mastery || "未看";
    return `<button class="question-entry" type="button" data-question-id="${card.id}" aria-controls="question-reader" aria-current="${card.id === study.questionId}">
      <span>${escapeHtml(card.title)}</span><small data-mastery="${mastery}">${mastery}</small>
    </button>`;
  }).join("");
  renderQuestionReader();
}

function renderQuestionReader(resetAnswer = false) {
  const index = study.filteredQuestions.findIndex(({ id }) => id === study.questionId);
  const card = study.filteredQuestions[index];
  if (!card) {
    const empty = { loading: "正在载入题库…", unavailable: "题库载入失败，刷新后可重试。", ready: "没有匹配题目，试试其他关键词或筛选条件。" };
    questionReader.innerHTML = `<div class="empty-state"><strong>${empty[study.seedStatus]}</strong></div>`;
    return;
  }

  const { mastery = "未看", note = "" } = state.personal.questionPrefs[card.id] || {};
  const previousAnswer = questionReader.querySelector("[data-question-answer]");
  const sameQuestion = !resetAnswer && previousAnswer?.dataset.questionAnswer === card.id;
  const reveal = sameQuestion ? previousAnswer.open : !study.selfTest;
  const sources = (card.sources || []).map(({ label, url }) => {
    const href = httpSource(url);
    return href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>` : "";
  }).join("");
  const sections = [
    ["回答要点", card.answer], ["原理与推导", card.explanation], ["例子与验证", card.example], ["面试追问", card.followups]
  ];
  const content = sections.filter(([, value]) => value).map(([label, value]) => {
    const paragraphs = value.split(/\n{2,}/).map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("");
    return `<section class="lesson-section"><h3>${label}</h3>${paragraphs}</section>`;
  }).join("");

  questionReader.innerHTML = `<article class="question-lesson" aria-labelledby="question-title">
    <div class="lesson-top">
      <div class="lesson-meta"><span class="tag city">${escapeHtml(card.category)}</span><span>${index + 1} / ${study.filteredQuestions.length}</span></div>
      <button type="button" class="action-button" id="question-mode" aria-pressed="${study.selfTest}">自测模式</button>
    </div>
    <h2 id="question-title" tabindex="-1">${escapeHtml(card.title)}</h2>
    <details class="lesson-answer" data-question-answer="${card.id}" ${reveal ? "open" : ""}>
      <summary><span class="answer-show">展开答案与追问</span><span class="answer-hide">收起答案</span></summary>
      <div class="lesson-body">
        ${content}
        ${card.code ? `<section class="lesson-section"><h3>参考实现</h3><pre tabindex="0" aria-label="参考实现代码"><code>${escapeHtml(card.code)}</code></pre></section>` : ""}
        ${sources ? `<section class="lesson-section lesson-sources"><h3>参考资料</h3><div>${sources}</div></section>` : ""}
      </div>
    </details>
    <div class="lesson-review">
      <label>掌握度 <select data-question-level="${card.id}">${optionMarkup(masteryLevels, mastery)}</select></label>
      ${card.id.startsWith("question-") ? `<button type="button" class="action-button" data-edit-question="${card.id}">编辑题卡</button>` : ""}
    </div>
    <label class="question-note">个人笔记 <textarea rows="3" data-question-note-input="${card.id}" placeholder="记录自己的解释、代码思路或易错点">${escapeHtml(note)}</textarea></label>
    <nav class="lesson-nav" aria-label="切换题目">
      <button class="action-button" type="button" data-step="-1" ${index === 0 ? "disabled" : ""}>上一题</button>
      <button class="action-button lesson-index-link" id="back-to-questions" type="button">题目目录</button>
      <button class="action-button" type="button" data-step="1" ${index === study.filteredQuestions.length - 1 ? "disabled" : ""}>下一题</button>
    </nav>
  </article>`;
}

function openQuestion(id, selfTest = study.selfTest) {
  study.questionId = id;
  study.selfTest = selfTest;
  const mobile = matchMedia("(max-width: 760px)").matches;
  for (const button of questionList.querySelectorAll("[data-question-id]")) {
    const active = button.dataset.questionId === id;
    button.setAttribute("aria-current", String(active));
    if (active && !mobile) button.scrollIntoView({ block: "nearest" });
  }
  renderQuestionReader(true);
  const title = get("question-title");
  title.focus({ preventScroll: true });
  (mobile ? questionReader : title).scrollIntoView({ block: mobile ? "start" : "nearest" });
}

get("question-categories").addEventListener("click", (event) => {
  const button = event.target.closest("[data-question-category]");
  if (!button) return;
  study.category = button.dataset.questionCategory;
  renderQuestions();
  get("question-categories").querySelector('[aria-pressed="true"]').focus();
});
get("question-search").addEventListener("input", renderQuestions);
get("question-mastery").addEventListener("change", renderQuestions);

questionList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-question-id]");
  if (button) openQuestion(button.dataset.questionId);
});

get("random-question").addEventListener("click", () => {
  const remaining = study.filteredQuestions.filter(({ id }) => id !== study.questionId);
  const choices = remaining.length ? remaining : study.filteredQuestions;
  const card = choices[Math.floor(Math.random() * choices.length)];
  if (card) openQuestion(card.id, true);
});

function saveQuestionPref(id, key, value) {
  const questionPrefs = state.personal.questionPrefs;
  return savePersonalData({ ...state.personal, questionPrefs: { ...questionPrefs, [id]: { ...questionPrefs[id], [key]: value } } });
}

questionReader.addEventListener("input", (event) => {
  const note = event.target.closest("[data-question-note-input]");
  if (note) saveQuestionPref(note.dataset.questionNoteInput, "note", note.value);
});
questionReader.addEventListener("change", (event) => {
  const select = event.target.closest("[data-question-level]");
  if (!select) return;
  const id = select.dataset.questionLevel;
  if (!saveQuestionPref(id, "mastery", select.value)) {
    select.value = state.personal.questionPrefs[id]?.mastery || "未看";
    return;
  }
  renderQuestions();
  (questionReader.querySelector(`[data-question-level="${id}"]`) || get("question-title") || get("question-mastery")).focus();
});
questionReader.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.id === "question-mode") {
    study.selfTest = !study.selfTest;
    button.setAttribute("aria-pressed", String(study.selfTest));
    questionReader.querySelector("[data-question-answer]").open = !study.selfTest;
  }
  if (button.id === "back-to-questions") {
    questionList.querySelector('[aria-current="true"]').focus();
  }
  if (button.dataset.step) {
    const index = study.filteredQuestions.findIndex(({ id }) => id === study.questionId);
    const next = study.filteredQuestions[index + Number(button.dataset.step)];
    if (next) openQuestion(next.id);
  }
  if (button.dataset.editQuestion) {
    openStudyEditor("question", state.personal.customQuestions.find(({ id }) => id === button.dataset.editQuestion));
  }
});

const editorDialog = get("study-dialog");
const editorForm = get("study-form");
const editorFields = get("study-fields");
const editorError = get("study-error");

function editorInput(label, name, value, options = {}) {
  const { type = "text", required = false, wide = false } = options;
  const safeValue = escapeHtml(value ?? "");
  const requiredAttr = required ? "required" : "";
  const control = type === "textarea"
    ? `<textarea name="${name}" rows="4" ${requiredAttr}>\n${safeValue}</textarea>`
    : `<input name="${name}" type="${type}" value="${safeValue}" ${requiredAttr}>`;
  return `<label ${wide ? 'class="wide"' : ""}>${label}${control}</label>`;
}

function editorSelect(label, name, values, selected) {
  return `<label>${label}<select name="${name}">${optionMarkup(values, selected)}</select></label>`;
}

function openStudyEditor(kind, record) {
  study.editor = { kind, record };
  const titles = {
    review: ["新增面经复盘", "编辑面经复盘"],
    collected: ["粘贴收录面经", "编辑收录面经"],
    question: ["新增题卡", "编辑题卡"]
  };
  get("study-dialog-heading").textContent = titles[kind][Number(Boolean(record))];
  editorError.textContent = "";
  const isQuestion = kind === "question";
  const filter = get("interview-company").value;
  const company = isQuestion ? null : record ? selectedCompany(record) : state.companies.find(({ id }) => filter === `id:${id}`);
  const manual = record?.companyName ?? (filter.startsWith("name:") ? get("interview-company").selectedOptions[0]?.textContent : "");
  const companyMarkup = `<label>关联公司<select name="companyId">
    <option value="">手动输入公司</option>
    ${state.companies.map(({ id, name }) => `<option value="${escapeHtml(id)}" ${company?.id === id ? "selected" : ""}>${escapeHtml(name)}</option>`).join("")}
    </select></label>${editorInput("公司名称", "companyName", manual, { required: true })}`;
  const directions = `<fieldset class="wide direction-fields"><legend>方向标签</legend>
    ${interviewDirections.map((direction) => `<label><input type="checkbox" name="directions" value="${direction}" ${record?.directions?.includes(direction) ? "checked" : ""}>${direction}</label>`).join("")}</fieldset>`;
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date());
  const reviewFields = editorSelect("面试轮次", "round", interviewRounds, record?.round)
    + editorInput("日期", "date", record?.date ?? today, { type: "date", required: true })
    + editorSelect("结果", "result", interviewResults, record?.result);
  const templates = {
    review: () => companyMarkup + reviewFields + directions + editorSelect("掌握度", "mastery", masteryLevels, record?.mastery),
    collected: () => companyMarkup + directions + editorSelect("掌握度", "mastery", masteryLevels, record?.mastery)
      + editorInput("来源链接（选填）", "sourceUrl", record?.sourceUrl, { type: "url", wide: true }),
    question: () => editorInput("题目", "title", record?.title, { required: true, wide: true })
      + editorSelect("分类", "category", questionCategories, record?.category || study.category)
  };
  editorFields.innerHTML = templates[kind]() + Object.entries(studyFields[kind]).map(([key, label]) =>
    editorInput(label, key, record?.[key], { type: "textarea", wide: true, required: key === "questions" || key === "answer" })).join("");
  if (!isQuestion) updateManualCompany();
  editorDialog.showModal();
  editorForm.elements[kind === "collected" && !record && company ? "questions" : isQuestion ? "title" : "companyId"].focus();
}

function updateManualCompany() {
  const input = editorForm.elements.companyName;
  const manual = !editorForm.elements.companyId.value;
  input.disabled = !manual;
  input.closest("label").hidden = !manual;
}

editorFields.addEventListener("change", (event) => {
  if (event.target.name === "companyId") updateManualCompany();
});
get("add-review").addEventListener("click", () => openStudyEditor("review"));
get("add-collected").addEventListener("click", () => openStudyEditor("collected"));
get("add-question").addEventListener("click", () => openStudyEditor("question"));
for (const button of [editorDialog.querySelector(".dialog-close"), get("cancel-study")]) {
  button.addEventListener("click", () => editorDialog.close());
}

function replaceStudyRecord(records, record) {
  return records.some(({ id }) => id === record.id) ? records.map((item) => item.id === record.id ? record : item) : [...records, record];
}

function studyId(prefix) {
  return `${prefix}-${crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16)).join("-")}`;
}

editorForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const { kind, record } = study.editor;
  const data = new FormData(editorForm);
  const values = Object.fromEntries([...data].map(([key, value]) => [key, value.trim()]));
  const fields = Object.fromEntries(Object.keys(studyFields[kind]).map((key) => [key, values[key]]));
  let focusTarget;
  if (kind === "question") {
    if (!values.title || !fields.answer) {
      editorError.textContent = "请填写题目和参考答案要点。";
      return;
    }
    const question = { id: record?.id || studyId("question"), title: values.title, category: values.category, ...fields };
    if (!savePersonalData({ ...state.personal, customQuestions: replaceStudyRecord(state.personal.customQuestions, question) })) {
      editorError.textContent = boardFeedback.textContent;
      return;
    }
    study.questionId = question.id;
    if (!record || record.category !== question.category) {
      study.category = question.category;
      get("question-search").value = "";
      get("question-mastery").value = "";
    }
    renderQuestions();
    focusTarget = get("question-title");
  } else {
    const company = state.companies.find(({ id }) => id === values.companyId);
    const companyName = company?.name || values.companyName;
    const sourceUrl = values.sourceUrl ? httpSource(values.sourceUrl) : "";
    if (!companyName || (kind === "collected" && (!fields.questions || (values.sourceUrl && !sourceUrl)))) {
      editorError.textContent = "请填写公司和收录题目。来源链接可留空，填写时须使用 http 或 https。";
      return;
    }
    const interview = {
      id: record?.id || studyId("interview"), kind, companyId: company?.id || "", companyName,
      directions: data.getAll("directions"), mastery: values.mastery, updatedAt: new Date().toISOString(), ...fields,
      ...(kind === "review" ? { round: values.round, date: values.date, result: values.result } : { sourceUrl })
    };
    if (!saveInterviews(replaceStudyRecord(state.personal.interviews, interview))) {
      editorError.textContent = boardFeedback.textContent;
      return;
    }
    const companyKey = companyGroup(interview)[0];
    if (!record) {
      resetInterviewFilters();
      populateCompanyFilter(companyKey);
      study.view = kind;
    } else if (get("interview-company").value && get("interview-company").value !== companyKey) {
      populateCompanyFilter(companyKey);
    }
    renderInterviews();
    focusTarget = get("interview-list").querySelector(`[data-edit-interview="${interview.id}"]`);
  }
  editorDialog.close();
  (focusTarget || get(kind === "question" ? "add-question" : kind === "review" ? "add-review" : "add-collected")).focus();
  showFeedback("已保存");
});

function httpSource(value) {
  const url = validateApplicationUrl(value);
  return url.valid && /^https?:\/\//.test(url.value) ? url.value : "";
}

function validateStudyBackup({ interviews, customQuestions, questionPrefs }) {
  const safeId = (id, prefix) => typeof id === "string" && id.startsWith(prefix) && /^[a-z0-9-]+$/i.test(id);
  const allText = (record, fields) => fields.every((key) => typeof record[key] === "string");
  const validRecords = (records, predicate) => Array.isArray(records) && records.every(predicate) &&
    new Set(records.map(({ id }) => id)).size === records.length;
  const validInterviews = validRecords(interviews, (record) => {
    if (!isRecord(record) || !safeId(record.id, "interview-") || !["review", "collected"].includes(record.kind) ||
        !allText(record, ["companyId", "companyName", "updatedAt", ...Object.keys(studyFields[record.kind])]) ||
        !record.companyName.trim() || !formatDate(record.updatedAt) || !masteryLevels.includes(record.mastery) ||
        !Array.isArray(record.directions) || !record.directions.every((direction) => interviewDirections.includes(direction))) return false;
    if (record.kind === "review") return interviewRounds.includes(record.round) && interviewResults.includes(record.result) &&
      typeof record.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(record.date) && Boolean(formatDate(record.date));
    return record.questions.trim() && typeof record.sourceUrl === "string" && (!record.sourceUrl || httpSource(record.sourceUrl));
  });
  const validQuestions = validRecords(customQuestions, (record) =>
    isRecord(record) && safeId(record.id, "question-") && questionCategories.includes(record.category) &&
    allText(record, ["title", "answer", "followups"]) && record.title.trim() && record.answer.trim());
  const validPrefs = isRecord(questionPrefs) && Object.entries(questionPrefs).every(([id, prefs]) =>
    (safeId(id, "seed-") || safeId(id, "question-")) && isRecord(prefs) &&
    (prefs.mastery === undefined || masteryLevels.includes(prefs.mastery)) && (prefs.note === undefined || typeof prefs.note === "string"));
  if (!validInterviews || !validQuestions || !validPrefs) throw new Error("备份包含无效或重复的面经或题卡记录");
  return {
    interviews: interviews.map((record) => record.kind === "collected" ? { ...record, sourceUrl: httpSource(record.sourceUrl) } : { ...record, sourceUrl: "" }),
    customQuestions,
    questionPrefs: Object.fromEntries(Object.entries(questionPrefs).map(([id, { mastery, note }]) =>
      [id, { ...(mastery === undefined ? {} : { mastery }), ...(note === undefined ? {} : { note }) }]))
  };
}

function mergeStudyBackup(backup) {
  if (!backup.interviews) return {};
  const mergeRecords = (current, incoming) => [...new Map([...current, ...incoming].map((record) => [record.id, record])).values()];
  const questionPrefs = { ...state.personal.questionPrefs };
  for (const [id, prefs] of Object.entries(backup.questionPrefs)) questionPrefs[id] = { ...questionPrefs[id], ...prefs };
  return {
    interviews: mergeRecords(state.personal.interviews, backup.interviews),
    customQuestions: mergeRecords(state.personal.customQuestions, backup.customQuestions),
    questionPrefs
  };
}

get("interview-direction").append(...interviewDirections.map((direction) => new Option(direction)));
get("interview-mastery").append(...masteryLevels.map((mastery) => new Option(mastery)));
function refreshStudy() {
  populateCompanyFilter();
  renderInterviews();
  renderQuestions();
}
document.addEventListener("companies-updated", refreshStudy);
refreshStudy();

fetch("data/questions.json?v=2")
  .then((response) => {
    if (!response.ok) throw new Error("题库未载入");
    return response.json();
  })
  .then((questions) => {
    study.seeds = questions;
    study.seedStatus = "ready";
  })
  .catch(() => { study.seedStatus = "unavailable"; })
  .finally(renderQuestions);

const publicInterviewSeedVersion = 2;
fetch(`data/interviews.json?v=${publicInterviewSeedVersion}`)
  .then((response) => {
    if (!response.ok) throw new Error("公开面经未载入");
    return response.json();
  })
  .then((interviews) => {
    const previousVersion = state.personal.publicInterviewSeedVersion || 0;
    if (previousVersion >= publicInterviewSeedVersion) return;
    const knownIds = new Set(state.personal.interviews.map(({ id }) => id));
    const additions = interviews
      .filter(({ id, firstSeedVersion = 1 }) => firstSeedVersion > previousVersion && !knownIds.has(id))
      .map(({ firstSeedVersion, ...record }) => record);
    if (!savePersonalData({
      ...state.personal,
      interviews: [...state.personal.interviews, ...additions],
      publicInterviewSeedVersion
    })) return;
    populateCompanyFilter();
    renderInterviews();
    renderCompanies();
  })
  .catch(() => {});
