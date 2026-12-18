(function (global) {
  "use strict";

  const CONFIG_KEY = "dnr_supabase_config";
  const SESSION_KEY = "dnr_supabase_session";

  function getConfig() {
    let stored = null;
    try {
      stored = JSON.parse(global.localStorage.getItem(CONFIG_KEY) || "null");
    } catch (_) {
      stored = null;
    }
    const fallback = global.SUPABASE_CONFIG || {};
    const url = String((stored && stored.url) || fallback.url || "").trim().replace(/\/+$/, "");
    const anonKey = String((stored && stored.anonKey) || fallback.anonKey || "").trim();
    return { url: url, anonKey: anonKey };
  }

  function saveConfig(url, anonKey) {
    const clean = {
      url: String(url || "").trim().replace(/\/+$/, ""),
      anonKey: String(anonKey || "").trim(),
    };
    global.localStorage.setItem(CONFIG_KEY, JSON.stringify(clean));
    return clean;
  }

  function getSession() {
    try {
      return JSON.parse(global.localStorage.getItem(SESSION_KEY) || "null");
    } catch (_) {
      return null;
    }
  }

  function setSession(session) {
    if (!session) {
      global.localStorage.removeItem(SESSION_KEY);
      return;
    }
    global.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  function isConfigured() {
    const cfg = getConfig();
    return Boolean(cfg.url && cfg.anonKey);
  }

  function isSignedIn() {
    const cfg = getConfig();
    const session = getSession();
    return Boolean(cfg.url && cfg.anonKey && session && session.access_token && session.user && session.user.id);
  }

  async function authRequest(path, body) {
    const cfg = getConfig();
    if (!cfg.url || !cfg.anonKey) {
      throw new Error("Enter Supabase Project URL and Publishable/Anon key first.");
    }
    const res = await fetch(cfg.url + path, {
      method: "POST",
      headers: {
        apikey: cfg.anonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(function () { return {}; });
    if (!res.ok) {
      throw new Error(data.msg || data.error_description || data.error || ("Auth failed (" + res.status + ")"));
    }
    return data;
  }

  async function signUp(email, password) {
    const data = await authRequest("/auth/v1/signup", { email: email, password: password });
    if (data.access_token) {
      setSession(data);
    }
    return data;
  }

  async function signIn(email, password) {
    const data = await authRequest("/auth/v1/token?grant_type=password", {
      email: email,
      password: password,
    });
    setSession(data);
    return data;
  }

  async function refreshSession() {
    const cfg = getConfig();
    const session = getSession();
    if (!cfg.url || !cfg.anonKey || !session || !session.refresh_token) {
      setSession(null);
      return null;
    }
    try {
      const data = await authRequest("/auth/v1/token?grant_type=refresh_token", {
        refresh_token: session.refresh_token,
      });
      setSession(data);
      return data;
    } catch (_) {
      setSession(null);
      return null;
    }
  }

  function signOut() {
    setSession(null);
  }

  async function restRequest(path, options, retry) {
    const cfg = getConfig();
    let session = getSession();
    if (!cfg.url || !cfg.anonKey || !session || !session.access_token) {
      throw new Error("Not signed in to Supabase.");
    }

    const opts = options || {};
    const headers = Object.assign(
      {
        apikey: cfg.anonKey,
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json",
      },
      opts.headers || {}
    );

    const res = await fetch(cfg.url + "/rest/v1/" + path, {
      method: opts.method || "GET",
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });

    if (res.status === 401 && !retry) {
      session = await refreshSession();
      if (session) {
        return restRequest(path, options, true);
      }
    }

    if (!res.ok) {
      const errData = await res.json().catch(function () { return {}; });
      throw new Error(errData.message || ("Supabase error " + res.status));
    }

    if (res.status === 204) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  async function getAllSaved() {
    const rows = await restRequest("saved_items?select=*&order=saved_at.desc");
    return (rows || []).map(function (r) {
      return Object.assign({}, r, { savedAt: r.saved_at });
    });
  }

  async function saveItem(item) {
    const session = getSession();
    const row = {
      user_id: session.user.id,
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
      saved_at: new Date().toISOString(),
    };
    await restRequest("saved_items?on_conflict=user_id,id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: row,
    });
  }

  async function removeSaved(id) {
    const session = getSession();
    await restRequest(
      "saved_items?user_id=eq." + encodeURIComponent(session.user.id) + "&id=eq." + encodeURIComponent(id),
      { method: "DELETE" }
    );
  }

  async function getAllHistory() {
    const rows = await restRequest("reading_history?select=*&order=read_at.desc");
    return (rows || []).map(function (r) {
      return Object.assign({}, r, { readAt: r.read_at, readDate: r.read_date });
    });
  }

  async function recordHistory(item, readDate) {
    const session = getSession();
    const row = {
      user_id: session.user.id,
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
      read_at: new Date().toISOString(),
      read_date: readDate,
    };
    await restRequest("reading_history?on_conflict=user_id,id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: row,
    });
  }

  global.NewsSupabase = {
    getConfig: getConfig,
    saveConfig: saveConfig,
    getSession: getSession,
    isConfigured: isConfigured,
    isSignedIn: isSignedIn,
    signUp: signUp,
    signIn: signIn,
    signOut: signOut,
    getAllSaved: getAllSaved,
    saveItem: saveItem,
    removeSaved: removeSaved,
    getAllHistory: getAllHistory,
    recordHistory: recordHistory,
  };
})(window);
