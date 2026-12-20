const masteryLevels = ["未看", "模糊", "已掌握"];
const interviewDirections = ["Agent", "后训练", "RL", "大模型工程", "多模态", "具身智能", "手撕"];
const interviewRounds = ["一面", "二面", "三面", "HR面"];
const interviewResults = ["待定", "通过", "挂"];
const questionCategories = ["LLM 基础", "后训练 SFT·LoRA", "RL·GRPO", "Agent·Tool Use", "RAG 与搜索", "多模态与具身", "高频手撕", "工程与统计"];
const learningPaths = [
  { id: "foundation", title: "LLM 基础", description: "注意力、位置编码、推理与缓存", ids: ["seed-attention", "seed-gqa", "seed-rope", "seed-kv-cache", "seed-rmsnorm", "seed-bpe", "seed-moe", "seed-sampling", "seed-flash-attention", "seed-tokenizer-extension", "seed-rope-scaling", "seed-kv-cache-memory-estimation"] },
  { id: "post-training", title: "后训练", description: "SFT 数据、LoRA、偏好优化", ids: ["seed-sft-mask", "seed-lora", "seed-qlora", "seed-packing", "seed-sft-data-quality", "seed-distillation", "seed-preference-noise", "seed-dpo", "seed-adapter-deploy", "seed-kto-orpo", "seed-sft-catastrophic-forgetting"] },
  { id: "rl-agent", title: "RL 与 Agent", description: "PPO、GRPO 到可靠工具调用", ids: ["seed-gae", "seed-ppo", "seed-grpo", "seed-rlvr", "seed-dapo", "seed-gspo", "seed-rollouts", "seed-reward-diagnostics", "seed-tool-calling", "seed-agent-retry", "seed-react-planning", "seed-agent-state", "seed-agent-budget", "seed-rl-reward-model", "seed-reward-hacking", "seed-process-reward", "seed-grpo-loss-aggregation", "seed-rollout-offpolicy", "seed-async-rollout-staleness", "seed-rollout-drift", "seed-agentic-credit-assignment", "seed-grpo-entropy-collapse", "seed-rlvr-verifier", "seed-tool-injection", "seed-agent-memory", "seed-mcp-boundary", "seed-agent-checkpoint", "seed-agent-metrics"] },
  { id: "retrieval-multimodal", title: "RAG 与多模态", description: "检索、VLM、VLA 与具身评测", ids: ["seed-rag", "seed-rag-chunking", "seed-hybrid-search", "seed-rag-failure", "seed-rag-or-sft", "seed-vlm-architecture", "seed-vla-actions", "seed-act-diffusion", "seed-sim-to-real", "seed-world-model-eval", "seed-rag-reranker", "seed-rag-context-budget", "seed-rag-citation-eval", "seed-vlm-resolution-budget", "seed-video-temporal-sampling", "seed-embodied-covariate-shift", "seed-embodied-action-chunk", "seed-diffusion-policy", "seed-vla-action-representation", "seed-multimodal-alignment"] },
  { id: "coding-systems", title: "手撕与工程", description: "张量实现、统计与在线服务", ids: ["seed-stable-softmax", "seed-gqa-code", "seed-lora-code", "seed-rl-loss-code", "seed-top-k", "seed-lru-cache", "seed-binary-boundary", "seed-online-mean-variance", "seed-paired-bootstrap", "seed-serving", "seed-paged-attention", "seed-zero-parallel", "seed-quantization", "seed-data-splits", "seed-data-contamination", "seed-mixed-precision", "seed-speculative-decoding", "seed-prefix-cache", "seed-llm-serving-queueing", "seed-quantization-calibration", "seed-agent-eval-reproducibility", "seed-judge", "seed-pass-at-k", "seed-llm-eval-bootstrap", "seed-attention-mask-semantics"] }
];
const interviewGuides = {
  "seed-attention": ["先说明独立零均值、单位方差假设，再写 Var(q·k)=dₖ 与 1/√dₖ 缩放。", "若分量方差为 σ²，点积方差约 dₖσ⁴，缩放依据是 logits 方差而非头数。"],
  "seed-gqa": ["先比较 Hq 与 Hkv，再估算每层 KV 字节数 2×B×T×Hkv×d×bytes。", "关注实际 kernel 是否重复加载或展开 KV，峰值吞吐还受带宽、batch 和缓存布局影响。"],
  "seed-kv-cache": ["区分 prefill 的并行计算与 decode 的逐 token 读缓存，给出含 batch、层数、精度的显存公式。", "分页、共享前缀、beam 重排和长上下文带宽都会改变真实显存与延迟。"],
  "seed-sft-mask": ["画出 input token、shift 后 label、ignore_index 三行，对齐 role 边界后再解释 loss。", "检查截断、packing、EOS、全 mask 样本以及 padding 对归约分母的影响。"],
  "seed-lora": ["写 ΔW=(α/r)BA，标明 A∈R^{r×d_in}、B∈R^{d_out×r}，说明初始化为何让初始增量为零。", "rank、alpha、dropout 和 target modules 共同决定效果，合并前核对权重转置与缩放约定。"],
  "seed-dpo": ["从偏好对的策略/参考模型 log-ratio 写出 sigmoid 目标，解释 beta 控制偏离参考策略的尺度。", "注意 chosen/rejected 顺序、token logprob 求和或平均、长度偏置和参考模型冻结。"],
  "seed-ppo": ["定义 ratio、advantage，再写 min(rA, clip(r)A)；解释正负 advantage 两侧的截断效果。", "逐 token 与整序列 ratio、padding mask、KL 项和 batch 归约都可能造成实现差异。"],
  "seed-grpo": ["按 prompt 分组采样，写组内 reward 标准化的 advantage，再说明 clipped policy objective。", "组内奖励方差为零、长度偏置、KL 约束与 token/sequence 归约是常见失效边界。"],
  "seed-tool-calling": ["讲清模型产出结构化动作、参数校验、权限检查、执行、结果回填与停止条件。", "工具输出是不可信输入；为超时、重复调用、幂等性和副作用设置边界。"],
  "seed-rag-failure": ["按 query、召回、排序、上下文组装、生成和引用逐层切分指标定位。", "用固定样本和 oracle 上下文做消融，区分知识缺失、检索错配与生成不忠实。"],
  "seed-vla-actions": ["分别说明视觉/语言编码、动作表示、时序 chunk 和控制频率，并标注张量维度。", "离线动作误差不等于闭环成功率，关注延迟、观测分布漂移和安全约束。"],
  "seed-stable-softmax": ["按行减最大值、指数化、mask、归一化，交代全 mask 行如何定义。", "在 FP16/BF16 中用更高精度累加，验证大 logits、极小温度和 mask 广播形状。"],
  "seed-gqa-code": ["标注 Q[B,Hq,T,D]、K/V[B,Hkv,T,D]，明确 Hq 能被 Hkv 整除及分组映射。", "先做小张量与 MHA 等价性测试，再处理 causal mask、非连续内存和梯度。"],
  "seed-lora-code": ["写出线性层主分支与低秩分支的前向，说明初始化、缩放、dtype 和 merge。", "比较 merge 前后输出，测试 bias、训练/推理模式与权重冻结。"],
  "seed-rl-loss-code": ["逐步构造 old/new logprob、ratio、advantage、clip、mask 与归约。", "单元测试 padding、全 mask、正负 advantage、ratio 边界和梯度有限性。"],
  "seed-paired-bootstrap": ["对同一批样本的成对差值重采样，报告区间、重复次数和随机种子。", "样本必须按配对单位抽取；数据有用户或任务簇时应按簇 bootstrap。"],
  "seed-judge": ["先定义评分维度与 rubric，再测重复性、位置偏差、长度偏差和人工一致性。", "judge 分数是带噪测量，需盲化候选顺序，并对关键结论做人工抽检。"],
  "seed-zero-parallel": ["按参数、梯度、优化器状态逐阶段列出切分对象与通信代价。", "训练状态显存之外还要算激活、临时 buffer、碎片和 checkpoint 重组。"],
  "seed-grpo-loss-aggregation": ["先用符号写出 token-mean 与 sequence-mean 两个分母，再分析长短回答的权重。", "核对 padding mask 是否进入分子与分母，并记录训练框架的真实归约实现。"],
  "seed-async-rollout-staleness": ["把 rollout 版本、入队延迟、ratio 分布和 clip fraction 连成一条诊断链。", "更高生成吞吐若来自超龄轨迹，可能降低有效梯度比例。"],
  "seed-agentic-credit-assignment": ["区分模型动作、工具观测和环境终局，用一次状态变更例子说明奖励落在哪些 token。", "工具返回文本不等于状态成功，优先使用可复现的环境校验。"],
  "seed-grpo-entropy-collapse": ["同时画组内奖励分布、唯一回答率、熵、KL 与成功率，不单看均值奖励。", "恒定奖励可能是全成功、全失败、采样塌缩或 verifier 故障，逐项做独立核验。"],
  "seed-rag-reranker": ["先画 Bi-Encoder 召回 top-k，再画 Cross-Encoder 重排小候选集。", "评估排序指标之外还需报告 p95 延迟和端到端答案质量。"],
  "seed-vlm-resolution-budget": ["从 patch 或视觉 token 数解释分辨率如何影响多模态序列长度。", "对细节敏感任务和粗粒度任务分开测准确率、TTFT 与显存。"],
  "seed-video-temporal-sampling": ["用一个短暂事件说明稀疏均匀采样为何会漏帧，再比较二阶段片段检索。", "同时报告事件召回、时间定位误差、帧数和 token 预算。"],
  "seed-embodied-covariate-shift": ["沿专家状态分布、策略访问状态、误差累积三步解释 covariate shift。", "离线动作误差与闭环任务成功率要分开报告。"],
  "seed-speculative-decoding": ["按 draft 提议、target 验证、拒绝修正的顺序讲清目标分布保持。", "比较接受长度分布和验证开销，不能只报告 draft 命中率。"],
  "seed-prefix-cache": ["明确缓存的是相同模型前缀的逐层 K/V，并区分 prefill 节省与 decode 成本。", "模型版本、适配器、位置配置与租户隔离都属于缓存键或访问边界。"],
  "seed-tool-injection": ["区分不可信工具数据、模型提出的动作和应用层授权。", "Prompt 提醒不是权限边界，写操作要在工具执行层做独立校验。"]
};
const studyFields = {
  review: {
    coding: "手撕算法题", theory: "八股与理论问题", projects: "项目追问与卡壳点", reflection: "复盘与标准回答"
  },
  collected: { questions: "核心题目列表", notes: "个人笔记" },
  question: { answer: "参考答案要点", followups: "常见深挖追问" }
};
const study = {
  view: "review", category: "", seeds: [], filteredQuestions: [], seedStatus: "loading",
  questionId: null, selfTest: false, editor: null, pathId: "", dueOnly: false, todayQueue: [],
  sourceChecks: {}, resources: {}, mockSession: null, mockTimer: null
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
if (location.hash === "#frontier") selectMainTab("frontier");
if (location.hash === "#library") selectMainTab("library");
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
        <button type="button" class="action-button" data-save-interview="${record.id}">存入资料库</button>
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
  if (button.dataset.saveInterview) {
    const record = state.personal.interviews.find(({ id }) => id === button.dataset.saveInterview);
    if (record) document.dispatchEvent(new CustomEvent("save-item-to-library", { detail: {
      title: `${record.companyName} · ${record.round || "面经"}`, kind: "个人笔记",
      direction: record.directions.includes("Agent") ? "Agent" : record.directions.includes("多模态") ? "多模态" : record.directions.includes("具身智能") ? "具身智能" : record.directions.includes("后训练") || record.directions.includes("RL") ? "后训练 / RL" : record.directions.includes("大模型工程") ? "工程与推理" : "求职与面试",
      company: record.companyName, url: record.sourceUrl || "", content: [record.coding, record.theory, record.projects, record.questions].filter(Boolean).join("\n\n"),
      note: [record.reflection, record.notes].filter(Boolean).join("\n\n")
    }}));
  } else if (returnCompany) {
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
  renderLearningPaths(list);
  renderDueReviews(list);
  renderMockSession();
  get("question-progress").innerHTML = `<div class="question-progress-copy"><strong>${list.length} 道题</strong><span>未看 ${counts["未看"]}</span><span>模糊 ${counts["模糊"]}</span><span>已掌握 ${counts["已掌握"]}</span></div><div class="question-progress-track" role="img" aria-label="${mastered}% 已掌握"><span style="width:${mastered}%"></span></div>`;
  get("question-categories").innerHTML = [["", "全部"], ...questionCategories.map((category) => [category, category])]
    .map(([value, label]) => {
      const count = value ? list.filter((card) => card.category === value).length : list.length;
      return `<button type="button" data-question-category="${escapeHtml(value)}" aria-pressed="${value === study.category}"${count ? "" : " disabled"}>${escapeHtml(label)}<span class="category-count">${count}</span></button>`;
    }).join("");

  const filtered = list.filter((card) => {
    const { mastery = "未看", note = "" } = state.personal.questionPrefs[card.id] || {};
    const matchesLevel = !level || (level === "unmastered" ? mastery !== "已掌握" : mastery === level);
    const path = learningPaths.find(({ id }) => id === study.pathId);
    const dueAt = state.personal.questionPrefs[card.id]?.dueAt;
    const isDue = Boolean(dueAt && new Date(dueAt).getTime() <= Date.now());
    return (!study.dueOnly || isDue) && (!study.todayQueue.length || study.todayQueue.includes(card.id)) && (!path || path.ids.includes(card.id)) && matchesLevel && (!study.category || study.category === card.category) &&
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
  renderReviewControls();
}

function renderReviewControls() {
  const review = questionReader.querySelector(".lesson-review");
  if (!review || questionReader.querySelector(".review-grades")) return;
  const group = document.createElement("div");
  group.className = "review-grades";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "复习结果");
  const dueAt = state.personal.questionPrefs[study.questionId]?.dueAt;
  const nextReview = dueAt ? "下次复习 " + formatDate(dueAt) : "首次评分后加入复习计划";
  group.innerHTML = "<span>复习结果</span><button type=\"button\" class=\"action-button\" data-review-grade=\"again\">需要重学 · 10 分钟</button><button type=\"button\" class=\"action-button\" data-review-grade=\"hard\">有点模糊 · 1 天</button><button type=\"button\" class=\"action-button\" data-review-grade=\"good\">已掌握 · 3 天起</button><small class=\"review-next-date\">" + escapeHtml(nextReview) + "</small>";
  review.insertAdjacentElement("afterend", group);
}

function renderLearningPaths(list) {
  const container = get("learning-paths");
  const paths = learningPaths.map((path) => {
    const questions = path.ids.map((id) => list.find((card) => card.id === id)).filter(Boolean);
    const mastered = questions.filter(({ id }) => state.personal.questionPrefs[id]?.mastery === "已掌握").length;
    return "<button type=\"button\" class=\"path-option\" data-learning-path=\"" + path.id + "\" aria-pressed=\"" + (path.id === study.pathId) + "\"><strong>" + path.title + "</strong><span>" + path.description + "</span><small>" + mastered + " / " + questions.length + " 已掌握</small></button>";
  }).join("");
  container.innerHTML = "<button type=\"button\" class=\"path-option\" data-learning-path=\"\" aria-pressed=\"" + (!study.pathId) + "\"><strong>自由浏览</strong><span>全部专题</span></button>" + paths;
}

function renderDueReviews(list) {
  const due = list.filter(({ id }) => {
    const dueAt = state.personal.questionPrefs[id]?.dueAt;
    return dueAt && new Date(dueAt).getTime() <= Date.now();
  });
  get("review-due-count").textContent = "今日复习 " + due.length + " 题";
  get("review-next-due").textContent = study.dueOnly ? "正在查看到期题目" : due.length ? "复习后按掌握情况自动安排下次出现" : "没有到期题目，按路线继续学习";
  const unseen = list.filter(({ id }) => !state.personal.questionPrefs[id]?.mastery || state.personal.questionPrefs[id]?.mastery === "未看").length;
  get("today-study-summary").textContent = due.length
    ? `有 ${due.length} 道到期复习，另有 ${unseen} 道未学习题目。`
    : unseen ? `${unseen} 道题还没学过，先学 5 题并记录掌握度。` : "题库已完成首轮学习，可以抽题复习或按专题查漏补缺。";
  get("start-today-study").textContent = due.length ? `先复习 ${Math.min(5, due.length)} 题` : unseen ? `开始 ${Math.min(5, unseen)} 题` : "复习 5 题";
  const button = get("start-due-review");
  button.textContent = study.dueOnly ? "退出今日复习" : "开始今日复习";
  button.disabled = due.length === 0 && !study.dueOnly;
}

function renderMockSession() {
  const panel = get("mock-session");
  const session = study.mockSession;
  panel.hidden = !session;
  if (!session) return;
  if (session.finished) {
    panel.innerHTML = "<div class=\"mock-session-copy\"><strong>本轮模拟完成</strong><span>共抽到 " + session.ids.length + " 道题。建议回看模糊题，并将掌握度记录到题卡。</span></div><button class=\"action-button\" type=\"button\" data-mock-end>关闭</button>";
    return;
  }
  const seconds = Math.max(0, Math.ceil((session.endsAt - Date.now()) / 1000));
  const current = session.index + 1;
  const clock = String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
  panel.innerHTML = "<div class=\"mock-session-copy\"><strong>模拟面试 · " + current + " / " + session.ids.length + "</strong><span>剩余 <b class=\"mock-clock\">" + clock + "</b> · 先口述思路，再展开参考答案</span></div><button class=\"action-button\" type=\"button\" data-mock-reveal>显示参考答案</button><button class=\"action-button\" type=\"button\" data-mock-next>下一题</button><button class=\"action-button\" type=\"button\" data-mock-end>结束</button>";
}

get("learning-paths").addEventListener("click", (event) => {
  const button = event.target.closest("[data-learning-path]");
  if (!button) return;
  study.pathId = button.dataset.learningPath;
  study.category = "";
  study.dueOnly = false;
  study.todayQueue = [];
  get("question-search").value = "";
  get("question-mastery").value = "";
  renderQuestions();
  get("learning-paths").querySelector("[aria-pressed=\"true\"]").focus();
});

get("start-due-review").addEventListener("click", () => {
  study.dueOnly = !study.dueOnly;
  study.todayQueue = [];
  study.pathId = "";
  study.category = "";
  get("question-search").value = "";
  get("question-mastery").value = "";
  renderQuestions();
  const first = study.filteredQuestions[0];
  if (first) openQuestion(first.id, true);
});

get("start-today-study").addEventListener("click", () => {
  const all = [...study.seeds, ...state.personal.customQuestions];
  const now = Date.now();
  const due = all.filter(({ id }) => {
    const dueAt = state.personal.questionPrefs[id]?.dueAt;
    return dueAt && new Date(dueAt).getTime() <= now;
  });
  const unseen = all.filter(({ id }) => !state.personal.questionPrefs[id]?.mastery || state.personal.questionPrefs[id]?.mastery === "未看");
  const pool = [...due, ...unseen.filter(({ id }) => !due.some((card) => card.id === id))];
  if (!pool.length) pool.push(...all.slice().sort(() => Math.random() - 0.5));
  const queue = pool.slice(0, 5);
  study.todayQueue = queue.map(({ id }) => id);
  study.dueOnly = false;
  study.pathId = "";
  study.category = "";
  study.selfTest = true;
  get("question-search").value = "";
  get("question-mastery").value = "";
  renderQuestions();
  if (queue[0]) openQuestion(queue[0].id, true);
});

get("start-mock-interview").addEventListener("click", () => {
  const all = [...study.seeds, ...state.personal.customQuestions];
  const duration = Number(get("mock-duration").value);
  const count = duration === 10 ? 3 : duration === 20 ? 5 : 8;
  const pool = study.filteredQuestions.length ? study.filteredQuestions : all;
  const ids = [...pool].sort(() => Math.random() - 0.5).slice(0, Math.min(count, pool.length)).map(({ id }) => id);
  if (!ids.length) return;
  clearInterval(study.mockTimer);
  study.mockSession = { ids, index: 0, endsAt: Date.now() + duration * 60_000, finished: false };
  study.selfTest = true;
  renderQuestions();
  openQuestion(ids[0], true);
  study.mockTimer = setInterval(() => {
    if (!study.mockSession || study.mockSession.finished) return;
    if (Date.now() >= study.mockSession.endsAt) finishMockInterview();
    else updateMockClock();
  }, 1000);
});

function updateMockClock() {
  const clock = get("mock-session").querySelector(".mock-clock");
  if (!clock || !study.mockSession) return;
  const seconds = Math.max(0, Math.ceil((study.mockSession.endsAt - Date.now()) / 1000));
  clock.textContent = String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}

function finishMockInterview() {
  clearInterval(study.mockTimer);
  if (!study.mockSession) return;
  study.mockSession.finished = true;
  study.selfTest = false;
  renderQuestions();
}

get("mock-session").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button || !study.mockSession) return;
  if (button.hasAttribute("data-mock-end")) {
    if (study.mockSession.finished) study.mockSession = null;
    else finishMockInterview();
  } else if (button.hasAttribute("data-mock-reveal")) {
    study.selfTest = false;
    const answer = questionReader.querySelector("[data-question-answer]");
    if (answer) answer.open = true;
  } else if (button.hasAttribute("data-mock-next")) {
    const nextIndex = study.mockSession.index + 1;
    if (nextIndex >= study.mockSession.ids.length) finishMockInterview();
    else {
      study.mockSession.index = nextIndex;
      openQuestion(study.mockSession.ids[nextIndex], true);
    }
  }
  renderQuestions();
});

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
  const sourceCheck = study.sourceChecks[card.id];
  const sourceProblems = (sourceCheck?.sources || []).filter((source) => source.status !== "ok");
  const sourceAudit = sourceCheck ? "<div class=\"source-audit\"><span>链接巡检 " + escapeHtml(formatDate(sourceCheck.checkedAt)) + " · " + sourceCheck.ok + " 可访问 · " + sourceCheck.unavailable + " 需复核</span>" + sourceProblems.map((source) => "<a href=\"" + escapeHtml(httpSource(source.url)) + "\" target=\"_blank\" rel=\"noopener noreferrer\">" + escapeHtml(source.label) + " · " + escapeHtml(source.status === "missing" ? "404" : "暂无法核实") + "</a>").join("") + "</div>" : "";
  const guide = interviewGuides[card.id];
  const learningResource = study.resources[card.category];
  const learningGuide = learningResource ? `<section class="learning-guide" aria-labelledby="learning-guide-title">
    <div class="learning-guide-heading"><span class="learning-guide-kicker">本题学习路线</span><h3 id="learning-guide-title">从理解原理到动手验证</h3></div>
    <p class="learning-guide-prereq"><strong>先会</strong>${escapeHtml(learningResource.prerequisites)}</p>
    <p class="learning-guide-plan"><strong>建议顺序</strong>${escapeHtml(learningResource.plan)}</p>
    <p class="learning-guide-explain"><strong>题卡讲解</strong>先读上方的原理与推导，再合上答案，尝试口述并完成例子或代码验证。</p>
    ${(learningResource.videos || []).map(({ label, url, guide: videoGuide }) => {
      const href = httpSource(url);
      return href ? `<a class="learning-video" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"><span class="video-play" aria-hidden="true">▶</span><span class="video-copy"><span class="video-source">B 站视频</span><strong>${escapeHtml(label)}</strong><span>${escapeHtml(videoGuide)}</span></span><span class="video-open" aria-hidden="true">↗</span></a>` : "";
    }).join("")}
    <div class="resource-list">${learningResource.resources.map(({ label, url, kind, guide: resourceGuide }) => {
      const href = httpSource(url);
      return href ? `<a class="resource-card" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"><span class="resource-kind">${escapeHtml(kind)}</span><strong>${escapeHtml(label)}</strong><span>${escapeHtml(resourceGuide)}</span><span class="resource-open">打开学习入口 ↗</span></a>` : "";
    }).join("")}</div>
  </section>` : "";
  const sections = [
    ["回答要点", card.answer], ["原理与推导", card.explanation], ["例子与验证", card.example], ["面试追问", card.followups]
  ];
  if (guide) sections.push(["面试表达与边界", "表达顺序 " + guide[0] + "\n\n边界检查 " + guide[1]]);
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
        ${sources ? `<section class="lesson-section lesson-sources"><h3>参考资料</h3><div>${sources}</div>${sourceAudit}</section>` : ""}
      </div>
    </details>
    ${learningGuide}
    <div class="lesson-review">
      <label>掌握度 <select data-question-level="${card.id}">${optionMarkup(masteryLevels, mastery)}</select></label>
      <button type="button" class="action-button" data-save-question="${card.id}">存入资料库</button>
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
  renderReviewControls();
  const title = get("question-title");
  title.focus({ preventScroll: true });
  (mobile ? questionReader : title).scrollIntoView({ block: mobile ? "start" : "nearest" });
}

get("question-categories").addEventListener("click", (event) => {
  const button = event.target.closest("[data-question-category]");
  if (!button) return;
  study.category = button.dataset.questionCategory;
  study.pathId = "";
  study.dueOnly = false;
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

function saveReviewResult(id, grade) {
  const previous = state.personal.questionPrefs[id] || {};
  const now = new Date();
  const count = grade === "again" ? 0 : (previous.reviewCount || 0) + 1;
  const delayMinutes = grade === "again" ? 10 : grade === "hard" ? 24 * 60 : count === 1 ? 24 * 60 : count === 2 ? 3 * 24 * 60 : 7 * 24 * 60;
  const mastery = grade === "again" ? "未看" : grade === "hard" ? "模糊" : "已掌握";
  const questionPrefs = {
    ...state.personal.questionPrefs,
    [id]: { ...previous, mastery, reviewCount: count, lastReviewedAt: now.toISOString(), dueAt: new Date(now.getTime() + delayMinutes * 60_000).toISOString() }
  };
  return savePersonalData({ ...state.personal, questionPrefs });
}

questionReader.addEventListener("input", (event) => {
  const note = event.target.closest("[data-question-note-input]");
  if (note) saveQuestionPref(note.dataset.questionNoteInput, "note", note.value);
});
questionReader.addEventListener("change", (event) => {
  const select = event.target.closest("[data-question-level]");
  if (!select) return;
  const id = select.dataset.questionLevel;
  const nextDue = new Date(Date.now() + (select.value === "未看" ? 0 : select.value === "模糊" ? 24 * 60 * 60_000 : 3 * 24 * 60 * 60_000)).toISOString();
  const existing = state.personal.questionPrefs[id] || {};
  const saved = savePersonalData({ ...state.personal, questionPrefs: { ...state.personal.questionPrefs, [id]: { ...existing, mastery: select.value, lastReviewedAt: new Date().toISOString(), dueAt: nextDue } } });
  if (!saved) {
    select.value = state.personal.questionPrefs[id]?.mastery || "未看";
    return;
  }
  renderQuestions();
  (questionReader.querySelector(`[data-question-level="${id}"]`) || get("question-title") || get("question-mastery")).focus();
});
questionReader.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.saveQuestion) {
    const card = [...study.seeds, ...state.personal.customQuestions].find(item => item.id === button.dataset.saveQuestion);
    if (card) document.dispatchEvent(new CustomEvent("save-item-to-library", { detail: {
      title: card.title, kind: "个人笔记", direction: card.category.includes("后训练") || card.category.includes("RL") ? "后训练 / RL" : card.category.includes("Agent") ? "Agent" : card.category.includes("多模态") || card.category.includes("具身") ? "多模态" : "大模型",
      url: card.sources?.[0]?.url || "", content: [card.answer, card.explanation, card.example, card.followups, card.code].filter(Boolean).join("\n\n"),
      note: state.personal.questionPrefs[card.id]?.note || "", tags: [card.category]
    }}));
    return;
  }
  const grade = button.dataset.reviewGrade;
  if (grade) {
    if (saveReviewResult(study.questionId, grade)) renderQuestions();
    return;
  }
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
  get("study-dialog-heading").textContent = titles[kind][Number(Boolean(record?.id))];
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
    const question = { ...record, id: record?.id || studyId("question"), title: values.title, category: values.category, ...fields };
    if (!savePersonalData({ ...state.personal, customQuestions: replaceStudyRecord(state.personal.customQuestions, question) })) {
      editorError.textContent = boardFeedback.textContent;
      return;
    }
    study.questionId = question.id;
    if (!record?.id || record.category !== question.category || get("frontier").hidden === false) {
      study.category = question.category;
      get("question-search").value = "";
      get("question-mastery").value = "";
    }
    if (!get("frontier").hidden) {
      study.pathId = "";
      study.dueOnly = false;
      study.selfTest = false;
      selectMainTab("questions");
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
    allText(record, ["title", "answer", "followups"]) && record.title.trim() && record.answer.trim() &&
    (record.sources === undefined || Array.isArray(record.sources) && record.sources.every((source) =>
      isRecord(source) && allText(source, ["label", "url"]) && Boolean(httpSource(source.url)))));
  const validPrefs = isRecord(questionPrefs) && Object.entries(questionPrefs).every(([id, prefs]) =>
    (safeId(id, "seed-") || safeId(id, "question-")) && isRecord(prefs) &&
    (prefs.mastery === undefined || masteryLevels.includes(prefs.mastery)) && (prefs.note === undefined || typeof prefs.note === "string") &&
    (prefs.reviewCount === undefined || Number.isInteger(prefs.reviewCount) && prefs.reviewCount >= 0) &&
    (prefs.lastReviewedAt === undefined || Boolean(formatDate(prefs.lastReviewedAt))) &&
    (prefs.dueAt === undefined || Boolean(formatDate(prefs.dueAt))));
  if (!validInterviews || !validQuestions || !validPrefs) throw new Error("备份包含无效或重复的面经或题卡记录");
  return {
    interviews: interviews.map((record) => record.kind === "collected" ? { ...record, sourceUrl: httpSource(record.sourceUrl) } : { ...record, sourceUrl: "" }),
    customQuestions,
    questionPrefs: Object.fromEntries(Object.entries(questionPrefs).map(([id, prefs]) =>
      [id, Object.fromEntries(["mastery", "note", "reviewCount", "lastReviewedAt", "dueAt"].filter((key) => prefs[key] !== undefined).map((key) => [key, prefs[key]]))]))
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

fetch("data/questions.json?v=4")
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

fetch("data/source_checks.json?v=1")
  .then((response) => response.ok ? response.json() : {})
  .then((checks) => {
    study.sourceChecks = checks || {};
    if (study.questionId) renderQuestionReader();
  })
  .catch(() => {});

fetch("data/study_resources.json?v=2")
  .then((response) => {
    if (!response.ok) throw new Error("学习资源未载入");
    return response.json();
  })
  .then((resources) => {
    study.resources = resources || {};
    if (study.questionId) renderQuestionReader();
  })
  .catch(() => {});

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
