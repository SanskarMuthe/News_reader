(function (global) {
  "use strict";

  const DB_NAME = "daily_news_reader_db";
  const DB_VERSION = 1;
  const STORES = {
    SAVED: "saved",
    HISTORY: "history",
    SETTINGS: "settings",
  };

  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!global.indexedDB) {
        reject(new Error("IndexedDB is not supported in this browser."));
        return;
      }
      const req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (event) {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORES.SAVED)) {
          db.createObjectStore(STORES.SAVED, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORES.HISTORY)) {
          db.createObjectStore(STORES.HISTORY, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORES.SETTINGS)) {
          db.createObjectStore(STORES.SETTINGS, { keyPath: "key" });
        }
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error || new Error("Failed to open IndexedDB."));
      };
    });
    return dbPromise;
  }

  function withStore(storeName, mode, operation) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const request = operation(store);
        request.onsuccess = function () {
          resolve(request.result);
        };
        request.onerror = function () {
          reject(request.error);
        };
      });
    });
  }

  function todayIstDate() {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const map = {};
    parts.forEach(function (p) {
      map[p.type] = p.value;
    });
    return map.year + "-" + map.month + "-" + map.day;
  }

  function cloneItem(item) {
    return {
      id: item.id,
      title: item.title || "",
      source: item.source || "",
      type: item.type || "",
      domain: item.domain || "",
      published: item.published || "",
      date: item.date || "",
      excerpt: item.excerpt || "",
      summary: item.summary || "",
      url: item.url || "",
    };
  }

  function useSupabase() {
    return Boolean(global.NewsSupabase && global.NewsSupabase.isSignedIn());
  }

  function saveItem(item) {
    if (useSupabase()) {
      return global.NewsSupabase.saveItem(item);
    }
    const record = cloneItem(item);
    record.savedAt = new Date().toISOString();
    return withStore(STORES.SAVED, "readwrite", function (store) {
      return store.put(record);
    });
  }

  function removeSaved(id) {
    if (useSupabase()) {
      return global.NewsSupabase.removeSaved(id);
    }
    return withStore(STORES.SAVED, "readwrite", function (store) {
      return store.delete(id);
    });
  }

  function getAllSaved() {
    if (useSupabase()) {
      return global.NewsSupabase.getAllSaved();
    }
    return withStore(STORES.SAVED, "readonly", function (store) {
      return store.getAll();
    }).then(function (rows) {
      return (rows || []).sort(function (a, b) {
        return String(b.savedAt || "").localeCompare(String(a.savedAt || ""));
      });
    });
  }

  function recordHistory(item) {
    if (!item || !item.id) return Promise.resolve();
    const readDate = todayIstDate();
    if (useSupabase()) {
      return global.NewsSupabase.recordHistory(item, readDate);
    }
    const record = cloneItem(item);
    record.readAt = new Date().toISOString();
    record.readDate = readDate;
    return withStore(STORES.HISTORY, "readwrite", function (store) {
      return store.put(record);
    });
  }

  function getAllHistory() {
    if (useSupabase()) {
      return global.NewsSupabase.getAllHistory();
    }
    return withStore(STORES.HISTORY, "readonly", function (store) {
      return store.getAll();
    }).then(function (rows) {
      return (rows || []).sort(function (a, b) {
        return String(b.readAt || "").localeCompare(String(a.readAt || ""));
      });
    });
  }

  function saveSetting(key, value) {
    return withStore(STORES.SETTINGS, "readwrite", function (store) {
      return store.put({ key: key, value: value });
    });
  }

  function getSettings() {
    return withStore(STORES.SETTINGS, "readonly", function (store) {
      return store.getAll();
    }).then(function (rows) {
      const result = { rate: 1.0, voiceURI: "", theme: "system" };
      (rows || []).forEach(function (row) {
        result[row.key] = row.value;
      });
      return result;
    });
  }

  function exportBackup() {
    return Promise.all([getAllSaved(), getAllHistory(), getSettings()]).then(
      function (values) {
        return {
          version: 1,
          exportedAt: new Date().toISOString(),
          saved: values[0],
          history: values[1],
          settings: values[2],
        };
      }
    );
  }

  function importBackup(payload) {
    if (!payload || typeof payload !== "object") {
      return Promise.reject(new Error("Invalid backup file."));
    }
    const saved = Array.isArray(payload.saved) ? payload.saved : [];
    const history = Array.isArray(payload.history) ? payload.history : [];
    const settings = payload.settings && typeof payload.settings === "object" ? payload.settings : {};

    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(
          [STORES.SAVED, STORES.HISTORY, STORES.SETTINGS],
          "readwrite"
        );
        const savedStore = tx.objectStore(STORES.SAVED);
        const historyStore = tx.objectStore(STORES.HISTORY);
        const settingsStore = tx.objectStore(STORES.SETTINGS);

        saved.forEach(function (item) {
          if (item && item.id) savedStore.put(item);
        });
        history.forEach(function (item) {
          if (item && item.id) historyStore.put(item);
        });
        Object.keys(settings).forEach(function (key) {
          settingsStore.put({ key: key, value: settings[key] });
        });

        tx.oncomplete = function () {
          resolve({ savedCount: saved.length, historyCount: history.length });
        };
        tx.onerror = function () {
          reject(tx.error || new Error("Failed to import backup."));
        };
      });
    });
  }

  global.NewsStorage = {
    saveItem: saveItem,
    removeSaved: removeSaved,
    getAllSaved: getAllSaved,
    recordHistory: recordHistory,
    getAllHistory: getAllHistory,
    saveSetting: saveSetting,
    getSettings: getSettings,
    exportBackup: exportBackup,
    importBackup: importBackup,
  };
})(window);
