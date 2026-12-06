const STORAGE_KEY_SRS = "stoic_flashcards_srs_v1";
const STORAGE_KEY_THEME = "stoic_flashcards_theme_v1";

const state = {
  config: null,
  lexicon: [],
  filtered: [],
  mode: "flashcards",
  selectedTags: new Set(),
  logicMode: "AND",
  minFreq: 1,
  sortMode: "total_desc",
  sessionLimit: 0,
  dueOnly: false,
  searchQuery: "",
  fcIndex: 0,
  fcPromptSide: "form_to_gloss",
  srs: {},
  mcIndex: 0,
  mcCorrect: 0,
  mcAnswered: 0,
  morphIndex: 0,
};

function loadSRS() {
  try {
    state.srs = JSON.parse(localStorage.getItem(STORAGE_KEY_SRS) || "{}");
  } catch {
    state.srs = {};
  }
}

function saveSRS() {
  localStorage.setItem(STORAGE_KEY_SRS, JSON.stringify(state.srs));
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add("hidden"), 2400);
}

function formatParseSummary(item) {
  if (item.entry_type === "phrase") {
    return item.morphology || "Stoic phrase / collocation";
  }
  const parts = [];
  if (item.lemma && item.lemma !== item.headword) {
    parts.push(`Lemma: ${item.lemma}`);
  }
  if (item.pos) parts.push(item.pos);
  if (item.morphology) parts.push(item.morphology);
  const morphBits = [item.case, item.number, item.gender].filter(Boolean);
  if (morphBits.length) parts.push(morphBits.join(" "));
  if (item.declension) parts.push(`(${item.declension})`);
  return parts.join(" · ");
}

function applyFilters() {
  const q = state.searchQuery.trim().toLowerCase();
  const activeTags = Array.from(state.selectedTags);

  let results = state.lexicon.filter((item) => {
    if (item.total_count < state.minFreq) return false;
    if (state.dueOnly && state.srs[item.id] === "easy") return false;

    if (activeTags.length > 0) {
      const itemTags = new Set(item.tags || []);
      if (state.logicMode === "AND") {
        if (!activeTags.every((t) => itemTags.has(t))) return false;
      } else {
        if (!activeTags.some((t) => itemTags.has(t))) return false;
      }
    }

    if (q) {
      const hay = [
        item.headword,
        item.lemma || "",
        item.translation || "",
        item.notes || "",
        item.morphology || "",
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  results.sort((a, b) => {
    if (state.sortMode === "med_desc") {
      return b.meditations_count - a.meditations_count || b.total_count - a.total_count;
    }
    if (state.sortMode === "ench_desc") {
      return b.enchiridion_count - a.enchiridion_count || b.total_count - a.total_count;
    }
    if (state.sortMode === "alpha") {
      return a.headword.localeCompare(b.headword, "el");
    }
    return b.total_count - a.total_count || a.headword.localeCompare(b.headword, "el");
  });

  if (state.sessionLimit > 0) {
    results = results.slice(0, state.sessionLimit);
  }

  state.filtered = results;
  state.fcIndex = 0;
  state.mcIndex = 0;
  state.mcCorrect = 0;
  state.mcAnswered = 0;
  state.morphIndex = 0;
  renderAll();
}

function renderTagGroups() {
  const container = document.getElementById("tag-groups-container");
  container.innerHTML = "";
  for (const group of state.config.tag_groups) {
    const wrap = document.createElement("div");
    wrap.className = "tag-group";

    const title = document.createElement("div");
    title.className = "tag-group-title";
    title.textContent = group.label;
    wrap.appendChild(title);

    const pills = document.createElement("div");
    pills.className = "tag-pills";

    for (const tag of group.tags) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tag-pill" + (state.selectedTags.has(tag.id) ? " active" : "");
      btn.textContent = tag.label;
      btn.addEventListener("click", () => {
        if (state.selectedTags.has(tag.id)) {
          state.selectedTags.delete(tag.id);
        } else {
          state.selectedTags.add(tag.id);
        }
        renderTagGroups();
        applyFilters();
      });
      pills.appendChild(btn);
    }

    wrap.appendChild(pills);
    container.appendChild(wrap);
  }
}

function renderModeTabs() {
  const nav = document.getElementById("mode-tabs");
  nav.innerHTML = "";
  for (const m of state.config.modes) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mode-tab" + (state.mode === m.id ? " active" : "");
    btn.textContent = m.label;
    btn.addEventListener("click", () => {
      state.mode = m.id;
      renderModeTabs();
      renderViews();
    });
    nav.appendChild(btn);
  }
}

function renderViews() {
  for (const m of state.config.modes) {
    const view = document.getElementById(`view-${m.id}`);
    if (view) {
      view.classList.toggle("hidden", state.mode !== m.id || state.filtered.length === 0);
    }
  }
  document.getElementById("empty-state").classList.toggle("hidden", state.filtered.length > 0);
}

function renderFlashcard() {
  if (!state.filtered.length) return;
  const item = state.filtered[state.fcIndex];
  const cardEl = document.getElementById("fc-card");
  cardEl.classList.remove("flipped");

  document.getElementById("fc-progress-text").textContent = `Card ${state.fcIndex + 1} of ${state.filtered.length}`;
  document.getElementById("fc-freq-badge").textContent =
    `Total: ${item.total_count} (Med: ${item.meditations_count} · Ench: ${item.enchiridion_count})`;

  const srsStatus = state.srs[item.id] || "new";
  const srsLabels = { new: "New", again: "Review", good: "Learning", easy: "Mastered" };
  document.getElementById("fc-srs-badge").textContent = srsLabels[srsStatus] || "New";

  const frontMain = document.getElementById("fc-front-main");
  const frontSub = document.getElementById("fc-front-sub");

  if (state.fcPromptSide === "gloss_to_form") {
    frontMain.style.fontFamily = "var(--ui-font)";
    frontMain.style.fontSize = "1.55rem";
    frontMain.textContent = item.translation;
    frontSub.textContent = formatParseSummary(item);
  } else if (state.fcPromptSide === "form_to_parse") {
    frontMain.style.fontFamily = "var(--greek-font)";
    frontMain.style.fontSize = "2.35rem";
    frontMain.textContent = item.headword;
    frontSub.textContent = "Recall lemma, POS, and inflection";
  } else {
    frontMain.style.fontFamily = "var(--greek-font)";
    frontMain.style.fontSize = "2.35rem";
    frontMain.textContent = item.headword;
    frontSub.textContent = item.entry_type === "phrase" ? "Stoic Phrase / Collocation" : "";
  }

  document.getElementById("fc-back-headword").textContent =
    item.lemma && item.lemma !== item.headword ? `${item.headword}  →  ${item.lemma}` : item.headword;
  document.getElementById("fc-back-parse").textContent = formatParseSummary(item);
  document.getElementById("fc-back-counts").textContent =
    `Med: ${item.meditations_count} | Ench: ${item.enchiridion_count}`;
  document.getElementById("fc-back-gloss").textContent = item.translation;

  const notesEl = document.getElementById("fc-back-notes");
  if (item.notes) {
    notesEl.textContent = item.notes;
    notesEl.classList.remove("hidden");
  } else {
    notesEl.classList.add("hidden");
  }

  const tagsEl = document.getElementById("fc-back-tags");
  tagsEl.innerHTML = "";
  for (const t of item.tags || []) {
    const span = document.createElement("span");
    span.className = "badge badge-neutral";
    span.textContent = t;
    tagsEl.appendChild(span);
  }
}

function renderMultipleChoice() {
  if (!state.filtered.length) return;
  const item = state.filtered[state.mcIndex];
  document.getElementById("mc-counter").textContent = `Question ${state.mcIndex + 1} of ${state.filtered.length}`;
  document.getElementById("mc-score").textContent = `Score: ${state.mcCorrect} / ${state.mcAnswered}`;
  document.getElementById("mc-prompt-term").textContent = item.headword;
  document.getElementById("mc-prompt-sub").textContent = formatParseSummary(item);

  const feedback = document.getElementById("mc-feedback");
  feedback.classList.add("hidden");
  const nextBtn = document.getElementById("mc-next-btn");
  nextBtn.disabled = true;

  const pool = state.lexicon.filter((x) => x.id !== item.id && x.translation && x.pos === item.pos);
  const distractors = [];
  const used = new Set([item.translation]);
  while (distractors.length < 3 && pool.length > 0) {
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (!used.has(pick.translation)) {
      used.add(pick.translation);
      distractors.push(pick.translation);
    }
  }

  const choices = [item.translation, ...distractors].sort(() => Math.random() - 0.5);
  const optBox = document.getElementById("mc-options");
  optBox.innerHTML = "";

  for (const choice of choices) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mc-option";
    btn.textContent = choice;
    btn.addEventListener("click", () => {
      if (!nextBtn.disabled) return;
      state.mcAnswered += 1;
      const isRight = choice === item.translation;
      if (isRight) {
        state.mcCorrect += 1;
        btn.classList.add("correct");
      } else {
        btn.classList.add("wrong");
        for (const sibling of optBox.children) {
          if (sibling.textContent === item.translation) sibling.classList.add("correct");
        }
      }
      document.getElementById("mc-score").textContent = `Score: ${state.mcCorrect} / ${state.mcAnswered}`;
      feedback.textContent = item.notes || `${item.headword} (${formatParseSummary(item)})`;
      feedback.classList.remove("hidden");
      nextBtn.disabled = false;
    });
    optBox.appendChild(btn);
  }
}

function renderMorphDrill() {
  if (!state.filtered.length) return;
  const item = state.filtered[state.morphIndex];
  document.getElementById("morph-counter").textContent = `Item ${state.morphIndex + 1} of ${state.filtered.length}`;
  document.getElementById("morph-pos-badge").textContent = item.pos || "form";
  document.getElementById("morph-lemma").textContent = item.headword;
  document.getElementById("morph-gloss-hint").textContent =
    `Uses: ${item.total_count} (Med: ${item.meditations_count}, Ench: ${item.enchiridion_count})`;

  document.getElementById("morph-dict").textContent = item.lemma || item.headword;
  document.getElementById("morph-grammar").textContent = formatParseSummary(item);
  document.getElementById("morph-etym").textContent =
    item.notes ? `${item.translation} — ${item.notes}` : item.translation;

  document.getElementById("morph-reveal-box").classList.add("hidden");
  document.getElementById("morph-reveal-btn").classList.remove("hidden");
  document.getElementById("morph-next-btn").classList.add("hidden");
}

function renderBrowseTable() {
  const tbody = document.getElementById("lexicon-table-body");
  tbody.innerHTML = "";
  const slice = state.filtered.slice(0, 300);
  for (const item of slice) {
    const tr = document.createElement("tr");
    const lemmaPart = item.lemma && item.lemma !== item.headword ? `<div class="muted-text">→ ${item.lemma}</div>` : "";
    const notesPart = item.notes ? `<div class="muted-text">${item.notes}</div>` : "";
    tr.innerHTML = `
      <td><div class="greek-cell">${item.headword}</div>${lemmaPart}</td>
      <td>${formatParseSummary(item)}</td>
      <td><strong>${item.translation}</strong>${notesPart}</td>
      <td>${item.meditations_count} / ${item.enchiridion_count} / <strong>${item.total_count}</strong></td>
    `;
    tbody.appendChild(tr);
  }
}

function renderAll() {
  const masteredCount = state.filtered.filter((x) => state.srs[x.id] === "easy").length;
  document.getElementById("active-count-badge").textContent = `${state.filtered.length} items in deck`;
  document.getElementById("mastery-summary-badge").textContent = `${masteredCount} mastered`;
  renderViews();
  renderFlashcard();
  renderMultipleChoice();
  renderMorphDrill();
  renderBrowseTable();
}

function wireEvents() {
  document.getElementById("search-input").addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    applyFilters();
  });

  document.getElementById("min-freq-input").addEventListener("input", (e) => {
    state.minFreq = Math.max(1, parseInt(e.target.value || "1", 10));
    applyFilters();
  });

  document.getElementById("sort-mode").addEventListener("change", (e) => {
    state.sortMode = e.target.value;
    applyFilters();
  });

  document.getElementById("logic-mode").addEventListener("change", (e) => {
    state.logicMode = e.target.value;
    applyFilters();
  });

  document.getElementById("session-limit").addEventListener("change", (e) => {
    state.sessionLimit = parseInt(e.target.value || "0", 10);
    applyFilters();
  });

  document.getElementById("due-only-toggle").addEventListener("change", (e) => {
    state.dueOnly = e.target.checked;
    applyFilters();
  });

  const resetAll = () => {
    state.selectedTags.clear();
    state.searchQuery = "";
    state.minFreq = 1;
    state.logicMode = "AND";
    state.sessionLimit = 0;
    state.dueOnly = false;
    document.getElementById("search-input").value = "";
    document.getElementById("min-freq-input").value = "1";
    document.getElementById("logic-mode").value = "AND";
    document.getElementById("session-limit").value = "0";
    document.getElementById("due-only-toggle").checked = false;
    renderTagGroups();
    applyFilters();
  };

  document.getElementById("clear-filters-btn").addEventListener("click", resetAll);
  document.getElementById("empty-reset-btn").addEventListener("click", resetAll);

  document.getElementById("shuffle-deck-btn").addEventListener("click", () => {
    state.filtered.sort(() => Math.random() - 0.5);
    state.fcIndex = 0;
    state.mcIndex = 0;
    state.morphIndex = 0;
    renderAll();
    showToast("Deck shuffled");
  });

  document.getElementById("fc-prompt-side").addEventListener("change", (e) => {
    state.fcPromptSide = e.target.value;
    renderFlashcard();
  });

  const cardEl = document.getElementById("fc-card");
  let touchStartX = 0;
  let touchStartY = 0;
  let touchMoved = false;
  let suppressNextClick = false;

  cardEl.addEventListener("click", () => {
    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }
    cardEl.classList.toggle("flipped");
  });

  cardEl.addEventListener(
    "touchstart",
    (e) => {
      if (!e.touches || e.touches.length !== 1) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchMoved = false;
    },
    { passive: true }
  );

  cardEl.addEventListener(
    "touchmove",
    (e) => {
      if (!e.touches || e.touches.length !== 1) return;
      const dx = Math.abs(e.touches[0].clientX - touchStartX);
      const dy = Math.abs(e.touches[0].clientY - touchStartY);
      if (dx > 10 || dy > 10) {
        touchMoved = true;
      }
    },
    { passive: true }
  );

  cardEl.addEventListener(
    "touchend",
    (e) => {
      if (!touchMoved || !e.changedTouches || e.changedTouches.length === 0) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;

      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        if (e.cancelable) e.preventDefault();
        suppressNextClick = true;
        if (dx < 0) {
          document.getElementById("fc-next-btn").click();
        } else {
          document.getElementById("fc-prev-btn").click();
        }
      }
    },
    { passive: false }
  );

  cardEl.addEventListener(
    "touchcancel",
    () => {
      touchMoved = false;
    },
    { passive: true }
  );

  document.getElementById("fc-prev-btn").addEventListener("click", () => {
    if (!state.filtered.length) return;
    state.fcIndex = (state.fcIndex - 1 + state.filtered.length) % state.filtered.length;
    renderFlashcard();
  });

  document.getElementById("fc-next-btn").addEventListener("click", () => {
    if (!state.filtered.length) return;
    state.fcIndex = (state.fcIndex + 1) % state.filtered.length;
    renderFlashcard();
  });

  document.querySelectorAll(".srs-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!state.filtered.length) return;
      const item = state.filtered[state.fcIndex];
      state.srs[item.id] = btn.dataset.srs;
      saveSRS();
      state.fcIndex = (state.fcIndex + 1) % state.filtered.length;
      renderAll();
    });
  });

  document.getElementById("compact-card-btn").addEventListener("click", (e) => {
    document.body.classList.toggle("compact-card");
    e.target.classList.toggle("btn-primary");
  });

  document.getElementById("focus-mode-btn").addEventListener("click", (e) => {
    document.body.classList.toggle("focus-mode");
    e.target.textContent = document.body.classList.contains("focus-mode") ? "Show Filters" : "Card Only";
  });

  document.getElementById("mc-next-btn").addEventListener("click", () => {
    state.mcIndex = (state.mcIndex + 1) % state.filtered.length;
    renderMultipleChoice();
  });

  document.getElementById("morph-reveal-btn").addEventListener("click", () => {
    document.getElementById("morph-reveal-box").classList.remove("hidden");
    document.getElementById("morph-reveal-btn").classList.add("hidden");
    document.getElementById("morph-next-btn").classList.remove("hidden");
  });

  document.getElementById("morph-next-btn").addEventListener("click", () => {
    state.morphIndex = (state.morphIndex + 1) % state.filtered.length;
    renderMorphDrill();
  });

  const themeBtn = document.getElementById("theme-toggle-btn");
  if (localStorage.getItem(STORAGE_KEY_THEME) === "dark") {
    document.body.classList.add("dark");
    themeBtn.textContent = "Light Mode";
  }
  themeBtn.addEventListener("click", () => {
    document.body.classList.toggle("dark");
    const isDark = document.body.classList.contains("dark");
    localStorage.setItem(STORAGE_KEY_THEME, isDark ? "dark" : "light");
    themeBtn.textContent = isDark ? "Light Mode" : "Dark Mode";
  });

  document.getElementById("share-deck-btn").addEventListener("click", async () => {
    const params = new URLSearchParams();
    if (state.selectedTags.size) params.set("tags", Array.from(state.selectedTags).join(","));
    if (state.minFreq > 1) params.set("minFreq", String(state.minFreq));
    if (state.searchQuery) params.set("q", state.searchQuery);
    const url = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
    await navigator.clipboard?.writeText(url);
    showToast("Filtered deck link copied");
  });

  const modal = document.getElementById("install-modal");
  document.getElementById("install-help-btn").addEventListener("click", () => modal.showModal());
  document.getElementById("install-close-btn").addEventListener("click", () => modal.close());

  document.addEventListener("keydown", (e) => {
    if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
    if (state.mode !== "flashcards") return;
    if (e.code === "Space") {
      e.preventDefault();
      cardEl.classList.toggle("flipped");
    } else if (e.key === "ArrowRight") {
      document.getElementById("fc-next-btn").click();
    } else if (e.key === "ArrowLeft") {
      document.getElementById("fc-prev-btn").click();
    } else if (e.key === "1") {
      document.querySelector('.srs-btn[data-srs="again"]')?.click();
    } else if (e.key === "2") {
      document.querySelector('.srs-btn[data-srs="good"]')?.click();
    } else if (e.key === "3") {
      document.querySelector('.srs-btn[data-srs="easy"]')?.click();
    }
  });
}

async function init() {
  loadSRS();
  const [configRes, lexRes] = await Promise.all([
    fetch("data/config.json"),
    fetch("data/stoic_lexicon.json"),
  ]);
  state.config = await configRes.json();
  state.lexicon = await lexRes.json();

  const params = new URLSearchParams(window.location.search);
  if (params.get("tags")) {
    params.get("tags").split(",").forEach((t) => t && state.selectedTags.add(t));
  }
  if (params.get("minFreq")) {
    state.minFreq = Math.max(1, parseInt(params.get("minFreq"), 10));
    document.getElementById("min-freq-input").value = String(state.minFreq);
  }
  if (params.get("q")) {
    state.searchQuery = params.get("q");
    document.getElementById("search-input").value = state.searchQuery;
  }

  renderTagGroups();
  renderModeTabs();
  wireEvents();
  applyFilters();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

init();
