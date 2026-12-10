const newsPanel = document.getElementById("frontier");
const newsList = document.getElementById("news-list");
const newsStatus = document.getElementById("news-status");
const newsSearch = document.getElementById("news-search");
const newsCategoryButtons = [...document.querySelectorAll("[data-news-category]")];
const newsState = { items: [], generatedAt: "", sourceErrors: [], category: "all", status: "loading" };

function escapeNewsText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function safeNewsUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function formatNewsDate(value, includeTime = false) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "日期未显示";
  const options = includeTime
    ? { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Shanghai" }
    : { year: "numeric", month: "numeric", day: "numeric", timeZone: "Asia/Shanghai" };
  return new Intl.DateTimeFormat("zh-CN", options).format(date);
}

function visibleNewsItems() {
  const query = newsSearch.value.trim().toLocaleLowerCase();
  return newsState.items.filter((item) => {
    const matchesCategory = newsState.category === "all" || item.category === newsState.category;
    const searchable = `${item.title} ${item.summary} ${item.source} ${item.category}`.toLocaleLowerCase();
    return matchesCategory && (!query || searchable.includes(query));
  });
}

function renderNews() {
  const filtered = visibleNewsItems();
  const dateLabel = newsState.generatedAt ? `更新于 ${formatNewsDate(newsState.generatedAt, true)}` : "更新时间暂不可用";
  const sourceNote = newsState.sourceErrors.length ? "部分来源暂时不可用" : "来源正常";
  const resultNote = newsState.status === "loading"
    ? "正在载入资讯…"
    : newsState.status === "unavailable"
      ? "资讯暂时载入失败，请稍后刷新。"
      : `${filtered.length} 条 · ${dateLabel} · ${sourceNote}`;
  newsStatus.textContent = resultNote;

  if (newsState.status !== "ready" || filtered.length === 0) {
    const message = newsState.status === "unavailable"
      ? "暂时无法载入资讯。稍后刷新页面重试。"
      : newsState.status === "loading"
        ? "正在从研究论文与开源项目源整理动态…"
        : "没有匹配的动态。试试其他主题或搜索词。";
    newsList.innerHTML = `<div class="frontier-empty">${escapeNewsText(message)}</div>`;
    return;
  }

  newsList.innerHTML = filtered.map((item) => {
    const href = safeNewsUrl(item.url);
    const title = href
      ? `<a href="${escapeNewsText(href)}" target="_blank" rel="noopener noreferrer">${escapeNewsText(item.title)}</a>`
      : escapeNewsText(item.title);
    return `<article class="news-item">
      <div class="news-item-meta"><time datetime="${escapeNewsText(item.publishedAt)}">${escapeNewsText(formatNewsDate(item.publishedAt))}</time><span class="news-kind">${escapeNewsText(item.kind)}</span></div>
      <div class="news-copy"><h2>${title}</h2><p>${escapeNewsText(item.summary || "该来源未提供摘要，请打开原文查看。")}</p><div class="news-source">${escapeNewsText(item.category)} · ${escapeNewsText(item.source)}</div></div>
    </article>`;
  }).join("");
}

newsCategoryButtons.forEach((button) => button.addEventListener("click", () => {
  newsState.category = button.dataset.newsCategory;
  newsCategoryButtons.forEach((candidate) => candidate.setAttribute("aria-pressed", String(candidate === button)));
  renderNews();
}));
newsSearch.addEventListener("input", renderNews);

fetch("data/ai_news.json?v=2")
  .then((response) => {
    if (!response.ok) throw new Error("AI news snapshot unavailable");
    return response.json();
  })
  .then((snapshot) => {
    newsState.items = Array.isArray(snapshot.items) ? snapshot.items : [];
    newsState.generatedAt = snapshot.generatedAt || "";
    newsState.sourceErrors = Array.isArray(snapshot.sourceErrors) ? snapshot.sourceErrors : [];
    newsState.status = "ready";
  })
  .catch(() => { newsState.status = "unavailable"; })
  .finally(renderNews);
