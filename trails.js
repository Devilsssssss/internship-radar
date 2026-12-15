(() => {
  const tabs = [...document.querySelectorAll("#frontier-views [role='tab']")];
  const briefPanel = document.querySelector("#brief-view");
  const trailsPanel = document.querySelector("#trails-view");
  const trackRoot = document.querySelector("#trail-pills");
  const timelineRoot = document.querySelector("#trail-timeline");
  const archiveDialog = document.querySelector("#trail-archive-dialog");
  const archiveForm = document.querySelector("#trail-archive-form");
  const trackSelect = archiveForm.elements.trackId;
  const nodeSelect = archiveForm.elements.nodeId;
  const archiveError = document.querySelector("#trail-archive-error");
  const tracksUrl = "data/knowledge_trails.json?v=3";
  const trailState = { tracks: [], categoryTracks: {}, selectedTrack: "rl", items: [], pendingArticle: null };
  const keyFor = (trackId, nodeId) => `${trackId}:${nodeId}`;

  function setView(view, shouldRender = true) {
    const showTrails = view === "trails";
    briefPanel.hidden = showTrails;
    trailsPanel.hidden = !showTrails;
    tabs.forEach((tab) => {
      const selected = tab.id === (showTrails ? "trails-view-tab" : "brief-view-tab");
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    if (showTrails && shouldRender) renderTrails();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => setView(tab.id === "trails-view-tab" ? "trails" : "brief"));
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
      tabs[nextIndex].focus();
      tabs[nextIndex].click();
    });
  });

  function selectedTrack() {
    return trailState.tracks.find((track) => track.id === trailState.selectedTrack) || trailState.tracks[0];
  }

  function latestNode(track) {
    return track.nodes.slice().reverse().find((node) => /2025|至今|present/i.test(node.year)) || track.nodes.at(-1);
  }

  function yearFromDate(value) {
    const year = Number(String(value || "").slice(0, 4));
    return Number.isInteger(year) && year > 1900 ? year : new Date().getFullYear();
  }

  function nodeForArticle(article) {
    const trackId = trailState.categoryTracks[article.category];
    const track = trailState.tracks.find((item) => item.id === trackId);
    if (!track) return null;
    const year = yearFromDate(article.publishedAt);
    if (year >= 2025) return { track, node: latestNode(track) };
    const candidates = track.nodes.filter((node) => Number((node.year.match(/\d{4}/) || [])[0]) <= year);
    return { track, node: candidates.at(-1) || track.nodes[0] };
  }

  function articlesForNode(track, node) {
    return trailState.items
      .filter((article) => {
        const assigned = nodeForArticle(article);
        return assigned?.track.id === track.id && assigned.node.id === node.id;
      })
      .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
      .slice(0, 3);
  }

  function renderRelated(track, node, nodeKey) {
    const liveMatches = articlesForNode(track, node);
    const archived = state.personal.trailArchives[nodeKey] || [];
    const archiveById = new Map(archived.map((entry) => [entry.article.id, entry]));
    const combined = new Map(liveMatches.map((article) => [article.id, { article, archived: archiveById.has(article.id) }]));
    archived.forEach((entry) => {
      if (!combined.has(entry.article.id)) combined.set(entry.article.id, { article: entry.article, archived: true });
    });
    const entries = [...combined.values()];
    if (!entries.length) return "";
    return `<div class="trail-related"><h4>关联动态 <span>${liveMatches.length ? `最新 ${liveMatches.length} 条` : "个人归档"}</span></h4>
      <ul>${entries.map(({ article, archived: isArchived }) => `<li><a href="${escapeHtml(httpSource(article.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(article.title)} <span aria-hidden="true">↗</span></a><span class="trail-related-meta">${escapeHtml(article.source)} · ${isArchived ? "已归档" : formatDate(article.publishedAt)}</span>${isArchived ? `<button type="button" class="text-button trail-remove-archive" data-remove-archive="${escapeHtml(nodeKey)}" data-article-id="${escapeHtml(article.id)}" aria-label="从此阶段移除 ${escapeHtml(article.title)}">移除</button>` : ""}</li>`).join("")}</ul></div>`;
  }

  function renderNode(track, node) {
    const nodeKey = keyFor(track.id, node.id);
    const previous = timelineRoot.querySelector(`[data-node-key="${CSS.escape(nodeKey)}"]`);
    const open = previous?.open || trailState.openNode === nodeKey ? " open" : "";
    const note = state.personal.trailNotes[nodeKey] || "";
    const relatedIds = new Set(articlesForNode(track, node).map((article) => article.id));
    (state.personal.trailArchives[nodeKey] || []).forEach((entry) => relatedIds.add(entry.article.id));
    const relatedCount = relatedIds.size;
    const learning = node.learning || {};
    return `<article class="trail-node"><span class="trail-node-marker" aria-hidden="true"></span>
      <details data-node-key="${escapeHtml(nodeKey)}"${open}>
        <summary>
          <span class="trail-summary-copy"><strong><span class="trail-year">${escapeHtml(node.year)}</span> ${escapeHtml(node.stage)}</strong>${escapeHtml(node.evolution || node.breakthrough)}</span>
          <span class="trail-node-counts"><span>${node.milestones.length} 篇里程碑</span><span>${relatedCount} 条关联动态</span></span>
          <span class="trail-chevron" aria-hidden="true">⌄</span>
        </summary>
        <div class="trail-node-body">
          <div class="trail-facts"><section><h3>解决的核心痛点</h3><p>${escapeHtml(node.pain)}</p></section>
            <section><h3>关键破局思路</h3><p>${escapeHtml(node.breakthrough)}</p></section>
            <section><h3>遗留瓶颈 / 面试关联点</h3><p>${escapeHtml(node.bottleneck)}</p></section></div>
          <section class="trail-learning">
            <h3>用例子理解原理</h3><p>${escapeHtml(learning.concepts)}</p>
            <div class="trail-learning-columns">
              <div><h4>关键知识点</h4><ul>${learning.mechanics.map((point) => `<li>${escapeHtml(point)}</li>`).join("")}</ul></div>
              <div><h4>动手验证</h4><ul>${learning.practice.map((point) => `<li>${escapeHtml(point)}</li>`).join("")}</ul></div>
            </div>
          </section>
          <section class="trail-reading"><h3>里程碑导读</h3>
            <ul>${node.milestones.map((item) => `<li>
              <a href="${escapeHtml(httpSource(item.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)} <span aria-hidden="true">↗</span></a>
              <span>${escapeHtml(item.focus)}</span>
            </li>`).join("")}</ul>
          </section>
          <section class="trail-quiz"><h3>随堂自测</h3><p>${escapeHtml(learning.question)}</p>
            <details${previous?.querySelector(".trail-quiz details")?.open ? " open" : ""}>
              <summary><span>查看参考答案</span><span>收起参考答案</span></summary>
              <p>${escapeHtml(learning.answer)}</p>
            </details>
          </section>
          ${renderRelated(track, node, nodeKey)}
          <details class="trail-note"${previous?.querySelector(".trail-note")?.open ? " open" : ""}><summary>${note ? "查看 / 编辑本阶段笔记" : "添加本阶段笔记"}</summary><label><span class="sr-only">${escapeHtml(node.stage)}个人笔记</span><textarea data-trail-note="${escapeHtml(nodeKey)}" maxlength="6000" rows="3" placeholder="记录理解、疑问或想继续追踪的方向">${escapeHtml(note)}</textarea></label></details>
        </div>
      </details></article>`;
  }

  function renderTrails() {
    if (!trailState.tracks.length) return;
    trackRoot.innerHTML = trailState.tracks.map((track) => `<button type="button" class="trail-pill${track.id === trailState.selectedTrack ? " active" : ""}" data-track-id="${escapeHtml(track.id)}" aria-pressed="${track.id === trailState.selectedTrack}">${escapeHtml(track.title)}</button>`).join("");
    const track = selectedTrack();
    const guide = track.guide;
    timelineRoot.innerHTML = `<header class="trail-track-heading"><h2>${escapeHtml(track.title)}</h2><p>${track.nodes.length} 个阶段 · ${track.nodes.flatMap(node => node.milestones).length} 篇导读 · ${track.nodes.length} 道自测</p></header>
      <section class="trail-track-guide"><p>${escapeHtml(guide.overview)}</p>
        <div><strong>建议学习顺序</strong><span>${escapeHtml(guide.studyOrder)}</span></div>
        <nav aria-label="综述与实现"><strong>综述与实现</strong>${guide.resources.map((resource) => `<a href="${escapeHtml(httpSource(resource.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(resource.label)} ↗</a>`).join("")}</nav>
      </section>
      <div class="trail-track-timeline">${track.nodes.map((node) => renderNode(track, node)).join("")}</div>`;
    trailState.openNode = "";
  }

  trackRoot.addEventListener("click", (event) => {
    const button = event.target.closest("[data-track-id]");
    if (!button) return;
    trailState.selectedTrack = button.dataset.trackId;
    renderTrails();
    trackRoot.querySelector(".active").focus({ preventScroll: true });
  });

  timelineRoot.addEventListener("input", (event) => {
    const field = event.target.closest("[data-trail-note]");
    if (!field) return;
    const trailNotes = { ...state.personal.trailNotes, [field.dataset.trailNote]: field.value };
    field.closest("details").querySelector("summary").textContent = field.value ? "查看 / 编辑本阶段笔记" : "添加本阶段笔记";
    savePersonalData({ ...state.personal, trailNotes });
  });

  function updateNodeOptions(trackId, selectedNodeId = "") {
    const track = trailState.tracks.find((item) => item.id === trackId);
    nodeSelect.replaceChildren(...(track?.nodes || []).map((node) => new Option(`${node.year} · ${node.stage}`, node.id)));
    if (selectedNodeId) nodeSelect.value = selectedNodeId;
  }

  function recommendDestination(article) {
    const destination = nodeForArticle(article);
    return destination ? { trackId: destination.track.id, nodeId: destination.node.id } : null;
  }

  function openArchive(article) {
    if (!trailState.tracks.length) return;
    trailState.pendingArticle = article;
    archiveError.textContent = "";
    const recommendation = recommendDestination(article);
    trackSelect.replaceChildren(...trailState.tracks.map((track) => new Option(track.title, track.id)));
    trackSelect.value = recommendation?.trackId || trailState.selectedTrack;
    updateNodeOptions(trackSelect.value, recommendation?.nodeId);
    archiveDialog.showModal();
  }

  trackSelect.addEventListener("change", () => updateNodeOptions(trackSelect.value));
  archiveDialog.querySelector(".dialog-close").addEventListener("click", () => archiveDialog.close());
  document.querySelector("#cancel-trail-archive").addEventListener("click", () => archiveDialog.close());
  archiveForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!trailState.pendingArticle || !trackSelect.value || !nodeSelect.value) {
      archiveError.textContent = "请选择主线和阶段。";
      return;
    }
    const key = keyFor(trackSelect.value, nodeSelect.value);
    const existing = state.personal.trailArchives[key] || [];
    const record = { article: trailState.pendingArticle, archivedAt: new Date().toISOString() };
    const trailArchives = Object.fromEntries(Object.entries(state.personal.trailArchives).map(([archiveKey, entries]) => [
      archiveKey, entries.filter((entry) => entry.article.id !== record.article.id)
    ]));
    trailArchives[key] = [...existing.filter((entry) => entry.article.id !== record.article.id), record];
    if (!savePersonalData({ ...state.personal, trailArchives })) return;
    trailState.selectedTrack = trackSelect.value;
    trailState.openNode = key;
    trailArchiveSaved();
  });

  function trailArchiveSaved() {
    archiveDialog.close();
    setView("trails", false);
    const nodeKey = trailState.openNode;
    renderTrails();
    timelineRoot.querySelector(`[data-node-key="${CSS.escape(nodeKey)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  document.addEventListener("archive-brief-to-trail", (event) => openArchive(event.detail.item));
  timelineRoot.addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-archive]");
    if (!button) return;
    const { removeArchive: key, articleId } = button.dataset;
    const trailArchives = {
      ...state.personal.trailArchives,
      [key]: (state.personal.trailArchives[key] || []).filter((entry) => entry.article.id !== articleId)
    };
    savePersonalData({ ...state.personal, trailArchives });
    renderTrails();
  });
  document.addEventListener("frontier-brief-updated", (event) => {
    trailState.items = event.detail.items || [];
    if (!trailsPanel.hidden) renderTrails();
  });
  document.addEventListener("backup-imported", renderTrails);

  function openTrailLink() {
    const [view, trackId, nodeId] = location.hash.split("/");
    if (view !== "#trails") return false;
    selectMainTab("frontier");
    setView("trails", false);
    const track = trailState.tracks.find(item => item.id === trackId) || trailState.tracks[0];
    if (!track) return false;
    trailState.selectedTrack = track.id;
    const node = track.nodes.find(item => item.id === nodeId);
    if (node) trailState.openNode = keyFor(track.id, node.id);
    renderTrails();
    trackRoot.querySelector(".active").scrollIntoView({ block: "nearest", inline: "nearest" });
    if (node) timelineRoot.querySelector(`[data-node-key="${CSS.escape(keyFor(track.id, node.id))}"]`)?.scrollIntoView();
    return true;
  }

  window.addEventListener("hashchange", openTrailLink);
  fetch(tracksUrl, { cache: "no-cache" })
    .then(response => {
      if (!response.ok) throw new Error("Learning trails unavailable");
      return response.json();
    })
    .then(snapshot => {
      trailState.tracks = Array.isArray(snapshot.tracks) ? snapshot.tracks : [];
      trailState.categoryTracks = snapshot.categoryTracks || {};
      if (!openTrailLink()) renderTrails();
    })
    .catch(() => {
      timelineRoot.innerHTML = '<p class="frontier-empty">方向脉络暂时无法载入，请刷新页面重试。</p>';
    });
})();
