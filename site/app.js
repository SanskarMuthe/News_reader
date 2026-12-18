(function () {
  "use strict";

  const state = {
    index: null,
    itemsByDate: {},
    selectedDate: "",
    selectedSource: "",
    selectedDomain: "",
    selectedIds: new Set(),
    savedItems: [],
    savedIds: new Set(),
    savedFilter: { date: "", source: "", domain: "" },
    historyItems: [],
    settings: { rate: 1.0, voiceURI: "", theme: "system" },
  };

  const els = {
    lastUpdated: document.getElementById("last-updated"),
    filterDate: document.getElementById("filter-date"),
    filterSource: document.getElementById("filter-source"),
    filterDomain: document.getElementById("filter-domain"),
    btnResetFilters: document.getElementById("btn-reset-filters"),
    btnListenAll: document.getElementById("btn-listen-all"),
    todayStatus: document.getElementById("today-status"),
    newsList: document.getElementById("news-list"),

    savedFilterDate: document.getElementById("saved-filter-date"),
    savedFilterSource: document.getElementById("saved-filter-source"),
    savedFilterDomain: document.getElementById("saved-filter-domain"),
    btnSavedReset: document.getElementById("btn-saved-reset"),
    savedList: document.getElementById("saved-list"),

    historyList: document.getElementById("history-list"),

    settingVoice: document.getElementById("setting-voice"),
    settingRate: document.getElementById("setting-rate"),
    settingTheme: document.getElementById("setting-theme"),
    btnExportBackup: document.getElementById("btn-export-backup"),
    inputImportBackup: document.getElementById("input-import-backup"),
    settingsStatus: document.getElementById("settings-status"),

    sbUrl: document.getElementById("sb-url"),
    sbAnonKey: document.getElementById("sb-anon-key"),
    btnSbSaveConfig: document.getElementById("btn-sb-save-config"),
    sbEmail: document.getElementById("sb-email"),
    sbPassword: document.getElementById("sb-password"),
    btnSbSignIn: document.getElementById("btn-sb-signin"),
    btnSbSignUp: document.getElementById("btn-sb-signup"),
    btnSbSignOut: document.getElementById("btn-sb-signout"),
    sbStatus: document.getElementById("sb-status"),

    playerBar: document.getElementById("player-bar"),
    playerTitle: document.getElementById("player-title"),
    playerProgress: document.getElementById("player-progress"),
    btnPlayerToggle: document.getElementById("btn-player-toggle"),
    btnPlayerStop: document.getElementById("btn-player-stop"),
    playerRate: document.getElementById("player-rate"),

    selectionBar: document.getElementById("selection-bar"),
    selectionCount: document.getElementById("selection-count"),
    btnClearSelection: document.getElementById("btn-clear-selection"),
    btnListenSelected: document.getElementById("btn-listen-selected"),
    btnSummariseSelected: document.getElementById("btn-summarise-selected"),

    summaryModal: document.getElementById("summary-modal"),
    summaryModalBody: document.getElementById("summary-modal-body"),
    btnCloseSummary: document.getElementById("btn-close-summary"),

    navButtons: document.querySelectorAll(".nav-btn"),
    views: {
      today: document.getElementById("view-today"),
      saved: document.getElementById("view-saved"),
      history: document.getElementById("view-history"),
      settings: document.getElementById("view-settings"),
    },
  };

  function safeHttpUrl(rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.href;
      }
    } catch (_) {
      return "";
    }
    return "";
  }

  function formatIstTime(isoString) {
    if (!isoString) return "";
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return isoString;
    return date.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  async function fetchJson(relativeDataPath) {
    const candidates = ["./data/" + relativeDataPath, "../data/" + relativeDataPath];
    let lastError = null;
    for (const path of candidates) {
      try {
        const res = await fetch(path, { cache: "no-cache" });
        if (res.ok) return await res.json();
        lastError = new Error("HTTP " + res.status);
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError || new Error("Failed to fetch " + relativeDataPath);
  }

  function showStatus(message) {
    if (!message) {
      els.todayStatus.hidden = true;
      els.todayStatus.textContent = "";
      return;
    }
    els.todayStatus.textContent = message;
    els.todayStatus.hidden = false;
  }

  function applyTheme(theme) {
    if (theme === "light" || theme === "dark") {
      document.documentElement.setAttribute("data-theme", theme);
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
  }

  function updateSelectionBar() {
    const count = state.selectedIds.size;
    els.selectionBar.hidden = count === 0;
    els.selectionCount.textContent = count + " selected";
  }

  function recordRead(item) {
    window.NewsStorage.recordHistory(item).catch(function () {});
  }

  function playItems(items) {
    if (!window.NewsSpeech.isSupported()) {
      showStatus("Read aloud is not supported in this browser.");
      return;
    }
    const started = window.NewsSpeech.playItems(items);
    if (!started) {
      showStatus("Nothing to read aloud.");
      return;
    }
    items.forEach(recordRead);
  }

  function openSummaryModal(items) {
    els.summaryModalBody.textContent = "";
    items.forEach(function (item) {
      recordRead(item);

      const entry = document.createElement("div");
      entry.className = "summary-entry";

      const title = document.createElement("h3");
      title.textContent = item.title || "Untitled";
      entry.appendChild(title);

      const badge = document.createElement("span");
      badge.className = "summary-badge";
      badge.textContent = "AI summary";
      entry.appendChild(badge);

      const body = document.createElement("p");
      if (item.summary && item.summary.trim()) {
        body.textContent = item.summary;
      } else {
        body.textContent =
          "AI summary is not available for this item yet. Excerpt: " +
          (item.excerpt || "No excerpt available.");
      }
      entry.appendChild(body);

      els.summaryModalBody.appendChild(entry);
    });
    els.summaryModal.hidden = false;
  }

  function closeSummaryModal() {
    els.summaryModal.hidden = true;
  }

  function createNewsCard(item, options) {
    const mode = (options && options.mode) || "today";
    const card = document.createElement("article");
    card.className = "news-card";
    card.dataset.id = item.id;

    const top = document.createElement("div");
    top.className = "card-top";

    if (mode === "today") {
      const selectWrap = document.createElement("label");
      selectWrap.className = "select-wrap";
      selectWrap.setAttribute("aria-label", "Select " + (item.title || "news item"));

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "select-checkbox";
      checkbox.checked = state.selectedIds.has(item.id);
      checkbox.addEventListener("change", function () {
        if (checkbox.checked) {
          state.selectedIds.add(item.id);
        } else {
          state.selectedIds.delete(item.id);
        }
        updateSelectionBar();
      });
      selectWrap.appendChild(checkbox);
      top.appendChild(selectWrap);
    }

    const titleEl = document.createElement("h2");
    titleEl.className = "card-title";
    titleEl.textContent = item.title || "Untitled";
    top.appendChild(titleEl);
    card.appendChild(top);

    const meta = document.createElement("div");
    meta.className = "card-meta";

    const sourceSpan = document.createElement("span");
    sourceSpan.textContent = item.source || "";
    meta.appendChild(sourceSpan);

    if (item.domain) {
      const domainBadge = document.createElement("span");
      domainBadge.className = "domain-badge";
      domainBadge.textContent = item.domain;
      meta.appendChild(domainBadge);
    }

    if (item.published) {
      const timeSpan = document.createElement("span");
      timeSpan.textContent = formatIstTime(item.published);
      meta.appendChild(timeSpan);
    }
    card.appendChild(meta);

    if (item.excerpt) {
      const excerptEl = document.createElement("p");
      excerptEl.className = "card-excerpt";
      excerptEl.textContent = item.excerpt;
      card.appendChild(excerptEl);
    }

    if (mode !== "history") {
      const actions = document.createElement("div");
      actions.className = "card-actions";

      const btnListen = document.createElement("button");
      btnListen.type = "button";
      btnListen.className = "btn btn-secondary";
      btnListen.textContent = "Listen";
      btnListen.addEventListener("click", function () {
        playItems([item]);
      });

      const btnSummary = document.createElement("button");
      btnSummary.type = "button";
      btnSummary.className = "btn btn-secondary";
      btnSummary.textContent = "Summary";
      btnSummary.addEventListener("click", function () {
        openSummaryModal([item]);
      });

      actions.appendChild(btnListen);
      actions.appendChild(btnSummary);

      if (mode === "today") {
        const btnSave = document.createElement("button");
        btnSave.type = "button";
        const saved = state.savedIds.has(item.id);
        btnSave.className = saved ? "btn btn-primary" : "btn btn-secondary";
        btnSave.textContent = saved ? "Saved" : "Save";
        btnSave.addEventListener("click", async function () {
          if (state.savedIds.has(item.id)) {
            await window.NewsStorage.removeSaved(item.id);
          } else {
            await window.NewsStorage.saveItem(item);
          }
          await refreshSavedState();
          renderTodayList();
        });
        actions.appendChild(btnSave);
      } else if (mode === "saved") {
        const btnRemove = document.createElement("button");
        btnRemove.type = "button";
        btnRemove.className = "btn btn-danger";
        btnRemove.textContent = "Remove";
        btnRemove.addEventListener("click", async function () {
          await window.NewsStorage.removeSaved(item.id);
          await refreshSavedState();
          renderSavedView();
        });
        actions.appendChild(btnRemove);
      }

      card.appendChild(actions);
    }

    const safeUrl = safeHttpUrl(item.url);
    if (safeUrl) {
      const link = document.createElement("a");
      link.className = "read-detail-link";
      link.href = safeUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Read in detail";
      link.addEventListener("click", function () {
        recordRead(item);
      });
      card.appendChild(link);
    }

    return card;
  }

  function renderEmptyState(container, titleText, bodyText) {
    container.textContent = "";
    const box = document.createElement("div");
    box.className = "empty-state";
    const h2 = document.createElement("h2");
    h2.textContent = titleText;
    const p = document.createElement("p");
    p.textContent = bodyText;
    box.appendChild(h2);
    box.appendChild(p);
    container.appendChild(box);
  }

  function getFilteredTodayItems() {
    const items = state.itemsByDate[state.selectedDate] || [];
    return window.NewsFilters.applyFilters(items, {
      date: state.selectedDate,
      source: state.selectedSource,
      domain: state.selectedDomain,
    });
  }

  function renderTodayList() {
    const filtered = getFilteredTodayItems();
    if (filtered.length === 0) {
      renderEmptyState(
        els.newsList,
        "No matching news",
        "Try clearing one or more filters to see articles for this date."
      );
      return;
    }

    els.newsList.textContent = "";
    const fragment = document.createDocumentFragment();
    filtered.forEach(function (item) {
      fragment.appendChild(createNewsCard(item, { mode: "today" }));
    });
    els.newsList.appendChild(fragment);
  }

  async function refreshSavedState() {
    try {
      state.savedItems = await window.NewsStorage.getAllSaved();
      state.savedIds = new Set(
        state.savedItems.map(function (item) {
          return item.id;
        })
      );
    } catch (_) {
      state.savedItems = [];
      state.savedIds = new Set();
    }
  }

  function renderSavedView() {
    const dates = Array.from(
      new Set(state.savedItems.map(function (i) { return i.date; }).filter(Boolean))
    ).sort().reverse();
    const sources = Array.from(
      new Set(state.savedItems.map(function (i) { return i.source; }).filter(Boolean))
    ).sort();
    const domains = Array.from(
      new Set(state.savedItems.map(function (i) { return i.domain; }).filter(Boolean))
    ).sort();

    window.NewsFilters.populateSelect(els.savedFilterDate, dates, "All dates");
    window.NewsFilters.populateSelect(els.savedFilterSource, sources, "All sources");
    window.NewsFilters.populateSelect(els.savedFilterDomain, domains, "All domains");
    els.savedFilterDate.value = state.savedFilter.date;
    els.savedFilterSource.value = state.savedFilter.source;
    els.savedFilterDomain.value = state.savedFilter.domain;

    const filtered = window.NewsFilters.applyFilters(state.savedItems, state.savedFilter);
    if (filtered.length === 0) {
      renderEmptyState(
        els.savedList,
        state.savedItems.length === 0 ? "No saved items" : "No matching saved items",
        state.savedItems.length === 0
          ? "Tap Save on any news card to keep a copy on your phone."
          : "Try clearing one or more filters."
      );
      return;
    }

    els.savedList.textContent = "";
    const fragment = document.createDocumentFragment();
    filtered.forEach(function (item) {
      fragment.appendChild(createNewsCard(item, { mode: "saved" }));
    });
    els.savedList.appendChild(fragment);
  }

  async function renderHistoryView() {
    try {
      state.historyItems = await window.NewsStorage.getAllHistory();
    } catch (_) {
      state.historyItems = [];
    }

    if (state.historyItems.length === 0) {
      renderEmptyState(
        els.historyList,
        "No reading history yet",
        "Items you open, listen to, or summarise will appear here grouped by day."
      );
      return;
    }

    const groups = {};
    state.historyItems.forEach(function (item) {
      const day = item.readDate || item.date || "Unknown date";
      if (!groups[day]) groups[day] = [];
      groups[day].push(item);
    });

    els.historyList.textContent = "";
    const sortedDays = Object.keys(groups).sort().reverse();
    sortedDays.forEach(function (day) {
      const heading = document.createElement("h2");
      heading.className = "history-day-heading";
      heading.textContent = day;
      els.historyList.appendChild(heading);

      groups[day].forEach(function (item) {
        els.historyList.appendChild(createNewsCard(item, { mode: "history" }));
      });
    });
  }

  function populateVoices() {
    const voices = window.NewsSpeech.getVoices();
    els.settingVoice.textContent = "";

    const defaultOpt = document.createElement("option");
    defaultOpt.value = "";
    defaultOpt.textContent = "Default system voice";
    els.settingVoice.appendChild(defaultOpt);

    voices.forEach(function (voice) {
      const opt = document.createElement("option");
      opt.value = voice.voiceURI;
      opt.textContent = voice.name + " (" + voice.lang + ")";
      els.settingVoice.appendChild(opt);
    });

    els.settingVoice.value = state.settings.voiceURI || "";
  }

  async function loadDate(day) {
    if (!day) return;
    if (!state.itemsByDate[day]) {
      renderEmptyState(els.newsList, "Loading…", "Fetching news for " + day + ".");
      try {
        const payload = await fetchJson(day + ".json");
        state.itemsByDate[day] = Array.isArray(payload.items) ? payload.items : [];
      } catch (_) {
        renderEmptyState(els.newsList, "Unable to load news", "Could not load news for " + day + ".");
        return;
      }
    }
    renderTodayList();
  }

  function switchView(viewName) {
    Object.keys(els.views).forEach(function (key) {
      const isTarget = key === viewName;
      els.views[key].hidden = !isTarget;
      els.views[key].classList.toggle("active", isTarget);
    });

    els.navButtons.forEach(function (btn) {
      const isTarget = btn.dataset.view === viewName;
      btn.classList.toggle("active", isTarget);
      if (isTarget) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });

    if (viewName === "saved") {
      refreshSavedState().then(renderSavedView);
    } else if (viewName === "history") {
      renderHistoryView();
    } else if (viewName === "settings") {
      populateVoices();
    }
  }

  function bindEvents() {
    els.filterDate.addEventListener("change", function () {
      state.selectedDate = els.filterDate.value;
      state.selectedIds.clear();
      updateSelectionBar();
      loadDate(state.selectedDate);
    });

    els.filterSource.addEventListener("change", function () {
      state.selectedSource = els.filterSource.value;
      renderTodayList();
    });

    els.filterDomain.addEventListener("change", function () {
      state.selectedDomain = els.filterDomain.value;
      renderTodayList();
    });

    els.btnResetFilters.addEventListener("click", function () {
      state.selectedSource = "";
      state.selectedDomain = "";
      els.filterSource.value = "";
      els.filterDomain.value = "";
      if (state.index && state.index.dates && state.index.dates.length > 0) {
        state.selectedDate = state.index.dates[0];
        els.filterDate.value = state.selectedDate;
        loadDate(state.selectedDate);
      } else {
        renderTodayList();
      }
    });

    els.savedFilterDate.addEventListener("change", function () {
      state.savedFilter.date = els.savedFilterDate.value;
      renderSavedView();
    });
    els.savedFilterSource.addEventListener("change", function () {
      state.savedFilter.source = els.savedFilterSource.value;
      renderSavedView();
    });
    els.savedFilterDomain.addEventListener("change", function () {
      state.savedFilter.domain = els.savedFilterDomain.value;
      renderSavedView();
    });
    els.btnSavedReset.addEventListener("click", function () {
      state.savedFilter = { date: "", source: "", domain: "" };
      renderSavedView();
    });

    els.btnClearSelection.addEventListener("click", function () {
      state.selectedIds.clear();
      updateSelectionBar();
      renderTodayList();
    });

    els.btnListenAll.addEventListener("click", function () {
      playItems(getFilteredTodayItems());
    });

    els.btnListenSelected.addEventListener("click", function () {
      const items = (state.itemsByDate[state.selectedDate] || []).filter(function (i) {
        return state.selectedIds.has(i.id);
      });
      playItems(items);
    });

    els.btnSummariseSelected.addEventListener("click", function () {
      const items = (state.itemsByDate[state.selectedDate] || []).filter(function (i) {
        return state.selectedIds.has(i.id);
      });
      if (items.length > 0) openSummaryModal(items);
    });

    els.btnCloseSummary.addEventListener("click", closeSummaryModal);
    els.summaryModal.addEventListener("click", function (event) {
      if (event.target === els.summaryModal) closeSummaryModal();
    });

    els.btnPlayerToggle.addEventListener("click", function () {
      window.NewsSpeech.togglePlayPause();
    });
    els.btnPlayerStop.addEventListener("click", function () {
      window.NewsSpeech.stop();
    });
    els.playerRate.addEventListener("change", function () {
      const rate = Number(els.playerRate.value);
      state.settings.rate = rate;
      els.settingRate.value = String(rate);
      window.NewsSpeech.setRate(rate);
      window.NewsStorage.saveSetting("rate", rate).catch(function () {});
    });

    els.settingVoice.addEventListener("change", function () {
      state.settings.voiceURI = els.settingVoice.value;
      window.NewsSpeech.setVoice(state.settings.voiceURI);
      window.NewsStorage.saveSetting("voiceURI", state.settings.voiceURI).catch(function () {});
    });

    els.settingRate.addEventListener("change", function () {
      const rate = Number(els.settingRate.value);
      state.settings.rate = rate;
      els.playerRate.value = String(rate);
      window.NewsSpeech.setRate(rate);
      window.NewsStorage.saveSetting("rate", rate).catch(function () {});
    });

    els.settingTheme.addEventListener("change", function () {
      state.settings.theme = els.settingTheme.value;
      applyTheme(state.settings.theme);
      window.NewsStorage.saveSetting("theme", state.settings.theme).catch(function () {});
    });

    function refreshSupabaseUi(statusMessage) {
      if (!window.NewsSupabase) return;
      const cfg = window.NewsSupabase.getConfig();
      els.sbUrl.value = cfg.url || "";
      els.sbAnonKey.value = cfg.anonKey || "";
      const signedIn = window.NewsSupabase.isSignedIn();
      const session = window.NewsSupabase.getSession();
      els.btnSbSignOut.hidden = !signedIn;
      els.btnSbSignIn.hidden = signedIn;
      els.btnSbSignUp.hidden = signedIn;
      if (statusMessage) {
        els.sbStatus.textContent = statusMessage;
      } else if (signedIn && session && session.user) {
        els.sbStatus.textContent = "Connected as " + (session.user.email || session.user.id);
      } else if (window.NewsSupabase.isConfigured()) {
        els.sbStatus.textContent = "Keys saved. Sign in to enable cloud sync.";
      } else {
        els.sbStatus.textContent = "Using local phone storage (IndexedDB).";
      }
    }

    els.btnSbSaveConfig.addEventListener("click", function () {
      window.NewsSupabase.saveConfig(els.sbUrl.value, els.sbAnonKey.value);
      refreshSupabaseUi("Supabase keys saved locally on this device.");
    });

    els.btnSbSignIn.addEventListener("click", async function () {
      try {
        window.NewsSupabase.saveConfig(els.sbUrl.value, els.sbAnonKey.value);
        await window.NewsSupabase.signIn(els.sbEmail.value.trim(), els.sbPassword.value);
        els.sbPassword.value = "";
        await refreshSavedState();
        renderTodayList();
        refreshSupabaseUi();
      } catch (err) {
        refreshSupabaseUi("Sign in failed: " + err.message);
      }
    });

    els.btnSbSignUp.addEventListener("click", async function () {
      try {
        window.NewsSupabase.saveConfig(els.sbUrl.value, els.sbAnonKey.value);
        const data = await window.NewsSupabase.signUp(els.sbEmail.value.trim(), els.sbPassword.value);
        els.sbPassword.value = "";
        if (data && data.access_token) {
          await refreshSavedState();
          renderTodayList();
          refreshSupabaseUi();
        } else {
          refreshSupabaseUi("Account created. Check your email to confirm, then sign in.");
        }
      } catch (err) {
        refreshSupabaseUi("Sign up failed: " + err.message);
      }
    });

    els.btnSbSignOut.addEventListener("click", async function () {
      window.NewsSupabase.signOut();
      await refreshSavedState();
      renderTodayList();
      refreshSupabaseUi("Signed out. Switched back to local phone storage.");
    });

    refreshSupabaseUi();

    els.btnExportBackup.addEventListener("click", async function () {
      try {
        const data = await window.NewsStorage.exportBackup();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "daily-news-backup-" + new Date().toISOString().slice(0, 10) + ".json";
        a.click();
        URL.revokeObjectURL(url);
        els.settingsStatus.textContent = "Backup exported.";
      } catch (err) {
        els.settingsStatus.textContent = "Export failed: " + err.message;
      }
    });

    els.inputImportBackup.addEventListener("change", async function (event) {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const result = await window.NewsStorage.importBackup(parsed);
        await refreshSavedState();
        els.settingsStatus.textContent =
          "Imported " + result.savedCount + " saved item(s) and " + result.historyCount + " history item(s).";
      } catch (err) {
        els.settingsStatus.textContent = "Import failed: " + err.message;
      } finally {
        els.inputImportBackup.value = "";
      }
    });

    els.navButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        switchView(btn.dataset.view);
      });
    });

    window.NewsSpeech.setOnChange(function (info) {
      if (info.status === "idle") {
        els.playerBar.hidden = true;
        return;
      }
      els.playerBar.hidden = false;
      els.playerTitle.textContent = info.title || "Reading aloud";
      els.playerProgress.textContent =
        "Item " + (info.queueIndex + 1) + "/" + info.queueLength;
      els.btnPlayerToggle.textContent = info.status === "playing" ? "Pause" : "Play";
      els.playerRate.value = String(info.rate);
    });

    if (window.speechSynthesis && "onvoiceschanged" in window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = populateVoices;
    }
  }

  async function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      try {
        await navigator.serviceWorker.register("./sw.js");
      } catch (_) {
        // Ignore registration errors in unsupported/local file contexts.
      }
    }
  }

  async function init() {
    bindEvents();
    registerServiceWorker();

    try {
      state.settings = await window.NewsStorage.getSettings();
      applyTheme(state.settings.theme);
      els.settingTheme.value = state.settings.theme || "system";
      els.settingRate.value = String(state.settings.rate || 1);
      els.playerRate.value = String(state.settings.rate || 1);
      window.NewsSpeech.setRate(state.settings.rate || 1);
      window.NewsSpeech.setVoice(state.settings.voiceURI || "");
      populateVoices();
    } catch (_) {
      // IndexedDB unavailable; continue with defaults.
    }

    await refreshSavedState();

    try {
      const index = await fetchJson("index.json");
      state.index = index;
      els.lastUpdated.textContent = "Last updated: " + formatIstTime(index.last_updated);

      const dates = Array.isArray(index.dates) ? index.dates : [];
      const sources = Array.isArray(index.sources) ? index.sources : [];
      const domains = Array.isArray(index.domains) ? index.domains : [];

      window.NewsFilters.populateSelect(els.filterDate, dates, null);
      window.NewsFilters.populateSelect(els.filterSource, sources, "All sources");
      window.NewsFilters.populateSelect(els.filterDomain, domains, "All domains");

      if (dates.length === 0) {
        renderEmptyState(els.newsList, "No news yet", "Run the collector to populate daily news files.");
        return;
      }

      state.selectedDate = dates[0];
      els.filterDate.value = state.selectedDate;
      await loadDate(state.selectedDate);
    } catch (_) {
      els.lastUpdated.textContent = "Last updated: unavailable";
      renderEmptyState(
        els.newsList,
        "No news data found",
        "Run the collector to generate data/index.json and daily JSON files."
      );
    }
  }

  init();
})();
