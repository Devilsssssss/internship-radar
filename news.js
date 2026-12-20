const newsList = document.getElementById("news-list");
const newsStatus = document.getElementById("news-status");
const newsSearch = document.getElementById("news-search");
const newsKind = document.getElementById("news-kind");
const newsPeriod = document.getElementById("news-period");
const newsSaved = document.getElementById("news-saved");
const newsUnread = document.getElementById("news-unread");
const newsRsiNote = document.getElementById("news-rsi-note");
const newsCategoryButtons = [...document.querySelectorAll("[data-news-category]")];
const newsState = { items: [], generatedAt: "", sourceErrors: [], category: "all", loaded: false };
const newsDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" });
const newsStudyCategories = {
  "RSI": "Agent·Tool Use",
  "Agent 与工具": "Agent·Tool Use",
  "后训练与强化学习": "RL·GRPO",
  "多模态与具身": "多模态与具身",
  "模型与工程": "工程与统计"
};

function newsItems() {
  const articles = new Map(newsState.items.map((item) => [item.id, item]));
  for (const [id, { saved, article }] of Object.entries(state.personal.newsPrefs)) {
    if (saved && article && !articles.has(id)) articles.set(id, article);
  }
  return [...articles.values()].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

function renderNews() {
  newsRsiNote.hidden = newsState.category !== "RSI";
  const query = newsSearch.value.trim().toLowerCase();
  const today = newsDay.format(new Date());
  const days = Number(newsPeriod.value);
  const cutoff = new Date(today + "T00:00:00Z");
  cutoff.setUTCDate(cutoff.getUTCDate() - (days - 1));
  const firstDay = cutoff.toISOString().slice(0, 10);
  const filtered = newsItems().filter((item) => {
    const prefs = state.personal.newsPrefs[item.id] || {};
    const day = newsDay.format(new Date(item.publishedAt));
    return (newsState.category === "all" || item.category === newsState.category)
      && (!newsKind.value || item.kind === newsKind.value)
      && (!days || (day >= firstDay && day <= today))
      && (!newsSaved.checked || prefs.saved)
      && (!newsUnread.checked || !prefs.read)
      && (!query || [item.title, item.tldr, item.summary, item.source, item.category, ...item.tags].join(" ").toLowerCase().includes(query));
  });
  const generated = newsState.generatedAt ? new Date(newsState.generatedAt) : null;
  const stale = generated && Date.now() - generated.getTime() > 36 * 60 * 60 * 1000;
  const updated = generated ? ` · 更新于 ${new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit"
  }).format(generated)}${stale ? " · 数据较旧" : ""}` : "";
  newsStatus.textContent = !newsState.loaded ? "正在载入简报…" : !updated
    ? "简报暂时无法载入，请稍后刷新。"
    : `${filtered.length} 条${updated}${newsState.sourceErrors.length ? " · 部分来源暂不可用" : ""}`;
  const expanded = new Set([...newsList.querySelectorAll("article:has(details[open])")].map((item) => item.dataset.newsId));
  newsList.innerHTML = filtered.map((item) => renderNewsItem(item, expanded.has(item.id))).join("");
  if (newsState.loaded && !filtered.length) {
    newsList.innerHTML = '<p class="frontier-empty">当前筛选没有结果。</p>';
  }
  document.dispatchEvent(new CustomEvent("frontier-brief-updated", { detail: { items: newsItems() } }));
}

function renderNewsItem(item, expanded) {
  const { saved, read } = state.personal.newsPrefs[item.id] || {};
  return `<article class="news-item${read ? " news-read" : ""}" data-news-id="${escapeHtml(item.id)}">
    <div class="news-item-meta"><time datetime="${escapeHtml(item.publishedAt)}">${formatDate(item.publishedAt)}</time>
      <span class="news-kind">${escapeHtml(item.kind)}</span><span>${escapeHtml(item.source)}</span></div>
    <div class="news-copy">
      <h2><a href="${escapeHtml(httpSource(item.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)} <span aria-hidden="true">↗</span></a></h2>
      <p class="news-tldr">${escapeHtml(item.tldr)}</p>
      <div class="news-tags" aria-label="面试关联">${item.tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</div>
      <div class="news-actions">
        <button type="button" class="text-button" data-news-action="saved" aria-pressed="${Boolean(saved)}">${saved ? "★" : "☆"} 收藏</button>
        <button type="button" class="text-button" data-news-action="read" aria-pressed="${Boolean(read)}">${read ? "标为未读" : "标为已读"}</button>
        <details class="news-more-actions"><summary aria-label="更多资讯操作">更多</summary>
          <button type="button" class="text-button" data-news-action="study">转存为八股笔记</button>
          <button type="button" class="text-button" data-news-action="archive">归档到脉络</button>
          <button type="button" class="text-button" data-news-action="library">存入资料库</button>
        </details>
      </div>
      ${item.summary ? `<details class="news-summary"${expanded ? " open" : ""}><summary>${expanded ? "收起原文摘要" : "展开原文摘要"}</summary><p>${escapeHtml(item.summary)}</p></details>` : '<span class="news-summary">来源未提供摘要</span>'}
    </div>
  </article>`;
}

newsCategoryButtons.forEach((button) => button.addEventListener("click", () => {
  newsState.category = button.dataset.newsCategory;
  newsCategoryButtons.forEach((candidate) => candidate.setAttribute("aria-pressed", String(candidate === button)));
  renderNews();
}));
newsSearch.addEventListener("input", renderNews);
for (const filter of [newsKind, newsPeriod, newsSaved, newsUnread]) filter.addEventListener("change", renderNews);
document.addEventListener("backup-imported", renderNews);

newsList.addEventListener("click", (event) => {
  const titleLink = event.target.closest(".news-copy h2 a");
  if (titleLink) {
    const row = titleLink.closest("[data-news-id]");
    const id = row.dataset.newsId;
    const prefs = state.personal.newsPrefs[id] || {};
    if (!prefs.read) {
      savePersonalData({
        ...state.personal,
        newsPrefs: { ...state.personal.newsPrefs, [id]: { ...prefs, read: true } }
      });
      row.classList.add("news-read");
    }
    return;
  }
  const button = event.target.closest("[data-news-action]");
  if (!button) return;
  const id = button.closest("[data-news-id]").dataset.newsId;
  const item = newsItems().find((article) => article.id === id);
  const action = button.dataset.newsAction;
  if (action === "study") {
    const existing = state.personal.customQuestions.find((card) => card.sources?.some(({ url }) => url === item.url));
    openStudyEditor("question", existing || {
      title: item.title, category: newsStudyCategories[item.category],
      answer: [item.tldr, `核心标签：${item.tags.join("、")}`, item.summary ? `完整原文摘要\n${item.summary}` : ""].filter(Boolean).join("\n\n"),
      followups: "", sources: [{ label: "资讯原文", url: item.url }]
    });
    return;
  }
  if (action === "archive") {
    document.dispatchEvent(new CustomEvent("archive-brief-to-trail", { detail: { item } }));
    return;
  }
  if (action === "library") {
    document.dispatchEvent(new CustomEvent("save-brief-to-library", { detail: { item } }));
    return;
  }
  const prefs = { ...state.personal.newsPrefs[id] };
  prefs[action] = !prefs[action];
  if (prefs.saved) prefs.article = item;
  else delete prefs.article;
  if (!savePersonalData({ ...state.personal, newsPrefs: { ...state.personal.newsPrefs, [id]: prefs } })) return;
  renderNews();
  const row = newsList.querySelector(`[data-news-id="${CSS.escape(id)}"]`);
  (row?.querySelector(`[data-news-action="${action}"]`) || (action === "saved" ? newsSaved : newsUnread)).focus({ preventScroll: true });
});

newsList.addEventListener("toggle", (event) => {
  if (!event.target.matches(".news-summary")) return;
  const summary = event.target.querySelector("summary");
  summary.textContent = event.target.open ? "收起原文摘要" : "展开原文摘要";
}, true);

fetch("data/ai_news.json?v=brief-5", { cache: "no-cache" })
  .then((response) => {
    if (!response.ok) throw new Error("AI brief unavailable");
    return response.json();
  })
  .then((snapshot) => {
    newsState.items = snapshot.items.filter(isNewsArticle);
    newsState.generatedAt = snapshot.generatedAt;
    newsState.sourceErrors = snapshot.sourceErrors || [];
  })
  .catch(() => {})
  .finally(() => { newsState.loaded = true; renderNews(); });
