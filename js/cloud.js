/*
 * ログくん Microsoft 365 接続
 *  - サインイン：Microsoft アカウント（MSAL.js / リダイレクト方式）
 *  - 保存先：SharePoint リスト（Microsoft Graph 経由）
 *      LogkunEntries  … 記録1件 = 1行
 *      LogkunProfiles … 1人 = 1行（連続・休み・バッジなど）
 *      LogkunMaster   … 業務区分・案件名（管理者が編集、全員が読む）
 */
(function () {
  "use strict";
  var C = window.LOGKUN_CONFIG || {};
  var SCOPES = C.scopes || ["User.Read", "Sites.ReadWrite.All"];
  var GRAPH = "https://graph.microsoft.com/v1.0";
  var LIST_NAMES = { entries: "LogkunEntries", profiles: "LogkunProfiles", master: "LogkunMaster" };
  var ENTRY_FIELDS = "Title,WorkDate,Category,Kind,Hours,Project,Client,Assign,Memo,UserName,UserEmail,Source";

  function err(code, msg) { var e = new Error(msg || code); e.code = code; return e; }
  function enabled() { return (!C.backend || C.backend === "m365") && (!!window.LOGKUN_AUTH_OVERRIDE || !!(C.tenantId && C.clientId && C.siteUrl)); }
  function q(s) { return String(s).replace(/'/g, "''"); }

  // ===== サインイン =====
  function msalAuth() {
    var pca = null, account = null, ready = null;
    function redirectUri() { return C.redirectUri || (location.origin + location.pathname.replace(/index\.html$/, "")); }
    function init() {
      if (ready) return ready;
      ready = Promise.resolve().then(function () {
        return window.msal ? null : new Promise(function (res, rej) {
          var s = document.createElement("script"); s.src = "js/vendor/msal-browser.min.js"; s.onload = res;
          s.onerror = function () { rej(err("msal_missing", "サインイン部品を読み込めませんでした（通信を確認してください）")); };
          document.head.appendChild(s);
        });
      }).then(function () {
        pca = new window.msal.PublicClientApplication({
          auth: { clientId: C.clientId, authority: "https://login.microsoftonline.com/" + C.tenantId, redirectUri: redirectUri(), postLogoutRedirectUri: redirectUri(), navigateToLoginRequestUrl: false },
          cache: { cacheLocation: "localStorage" }
        });
        return pca.initialize();
      }).then(function () { return pca.handleRedirectPromise(); }).then(function (r) {
        if (r && r.account) account = r.account;
        if (!account) { var all = pca.getAllAccounts(); if (all.length) account = all[0]; }
        if (account) pca.setActiveAccount(account);
        return pub();
      });
      ready.catch(function () { ready = null; });
      return ready;
    }
    function pub() { return account ? { email: String(account.username || "").toLowerCase(), name: account.name || account.username } : null; }
    return {
      init: init,
      account: pub,
      signIn: function () { return init().then(function () { return pca.loginRedirect({ scopes: SCOPES, prompt: "select_account" }); }); },
      reauth: function () { return init().then(function () { return pca.acquireTokenRedirect({ scopes: SCOPES, account: account }); }); },
      signOut: function () { return init().then(function () { return pca.logoutRedirect({ account: account }); }); },
      token: function () {
        return init().then(function () {
          if (!account) throw err("signed_out");
          return pca.acquireTokenSilent({ scopes: SCOPES, account: account }).then(function (r) { return r.accessToken; }, function (e) {
            if (e && (e instanceof window.msal.InteractionRequiredAuthError || /interaction_required|login_required|consent_required/.test(e.errorCode || ""))) throw err("interaction_required", "もう一度サインインが必要です");
            throw err("offline", (e && e.message) || "token");
          });
        });
      }
    };
  }
  var auth = window.LOGKUN_AUTH_OVERRIDE || msalAuth();

  // ===== Graph =====
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function g(method, path, body, headers, tries) {
    tries = tries || 0;
    return auth.token().then(function (tok) {
      var h = { Authorization: "Bearer " + tok, Accept: "application/json" };
      if (body !== undefined) h["Content-Type"] = "application/json";
      Object.keys(headers || {}).forEach(function (k) { h[k] = headers[k]; });
      return fetch(path.indexOf("https://") === 0 ? path : GRAPH + path, { method: method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined })
        .catch(function () { throw err("offline", "通信できませんでした"); });
    }).then(function (res) {
      if ((res.status === 429 || res.status === 503 || res.status === 504) && tries < 3) {
        var ra = parseInt(res.headers.get("Retry-After") || "0", 10);
        return wait(Math.min(30, ra || Math.pow(2, tries + 1)) * 1000).then(function () { return g(method, path, body, headers, tries + 1); });
      }
      if (res.status === 204) return null;
      return res.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
        if (!res.ok) {
          var code = (j && j.error && j.error.code) || ("http_" + res.status);
          var e2 = err(res.status === 401 ? "interaction_required" : res.status === 403 ? "forbidden" : res.status === 404 ? "not_found" : code, (j && j.error && j.error.message) || ("HTTP " + res.status));
          e2.status = res.status; throw e2;
        }
        return j;
      });
    });
  }
  function all(path, headers) {
    var out = [];
    function step(p) { return g("GET", p, undefined, headers).then(function (j) { out = out.concat((j && j.value) || []); var nx = j && j["@odata.nextLink"]; return nx ? step(nx) : out; }); }
    return step(path);
  }
  var LOOSE = { Prefer: "HonorNonIndexedQueriesWarningMayFailRandomly" };

  // ===== サイトとリストの特定 =====
  var site = null, lists = null;
  function siteKey() { return "logkun-site:" + C.siteUrl; }
  function resolveSite() {
    if (site) return Promise.resolve(site);
    try { var c = JSON.parse(localStorage.getItem(siteKey()) || "null"); if (c && c.site && c.lists && c.lists.entries) { site = c.site; lists = c.lists; return Promise.resolve(site); } } catch (e) {}
    var u; try { u = new URL(C.siteUrl); } catch (e) { return Promise.reject(err("bad_site", "サイトのURLが正しくありません")); }
    var path = u.pathname.replace(/\/+$/, "");
    return g("GET", "/sites/" + u.hostname + (path ? ":" + path : "") + "?$select=id").then(function (j) { site = j.id; return site; });
  }
  function resolveLists(force) {
    if (lists && !force) return Promise.resolve(lists);
    return resolveSite().then(function (s) { return all("/sites/" + s + "/lists?$select=id,displayName,name&$top=200"); }).then(function (arr) {
      var m = {};
      Object.keys(LIST_NAMES).forEach(function (k) {
        arr.forEach(function (l) { if (l.displayName === LIST_NAMES[k] || l.name === LIST_NAMES[k]) m[k] = l.id; });
      });
      var missing = Object.keys(LIST_NAMES).filter(function (k) { return !m[k]; });
      lists = m;
      if (!missing.length) { try { localStorage.setItem(siteKey(), JSON.stringify({ site: site, lists: lists })); } catch (e) {} }
      else { var e = err("lists_missing", "SharePoint にリストがありません：" + missing.map(function (k) { return LIST_NAMES[k]; }).join("、")); e.missing = missing; throw e; }
      return lists;
    });
  }
  function L(kind) { return resolveLists().then(function (ls) { return "/sites/" + site + "/lists/" + ls[kind] + "/items"; }); }

  // ===== 記録 =====
  function toEntry(it) {
    var f = it.fields || {};
    return { id: f.Title, spId: it.id, date: f.WorkDate, cat: f.Category || "", kind: f.Kind || "", hours: +f.Hours || 0, project: f.Project || "", client: f.Client || "", assign: f.Assign || "",
      memo: f.Memo || "", userName: f.UserName || "", userEmail: String(f.UserEmail || "").toLowerCase(), src: f.Source || "", backfill: f.Source === "backfill",
      createdAt: Date.parse(it.createdDateTime) || Date.now(), updatedAt: Date.parse(it.lastModifiedDateTime) || Date.now() };
  }
  function entryFields(e, me) {
    return { Title: e.id, WorkDate: e.date, Category: e.cat, Kind: e.kind || "", Hours: e.hours, Project: e.project || "", Client: e.client || "", Assign: e.assign || "",
      Memo: e.memo || "", UserName: me.name || "", UserEmail: me.email, Source: e.src === "timer" ? "timer" : e.backfill ? "backfill" : "" };
  }
  function listEntries(filter, clientFilter) {
    return L("entries").then(function (base) {
      var sel = "?$expand=fields($select=" + ENTRY_FIELDS + ")&$select=id,createdDateTime,lastModifiedDateTime&$top=999";
      return all(base + sel + (filter ? "&$filter=" + encodeURIComponent(filter) : ""), LOOSE).catch(function (e) {
        if (!filter || e.code === "offline" || e.code === "interaction_required") throw e;
        return all(base + sel, LOOSE); // 絞り込みが使えない環境では全件を取って手元で絞る
      });
    }).then(function (items) {
      return items.map(toEntry).filter(function (e) { return e.id && e.date && e.hours > 0 && (!clientFilter || clientFilter(e)); });
    });
  }
  var api = {
    enabled: enabled,
    auth: auth,
    isAdmin: function (email) { return (C.admins || []).some(function (a) { return String(a).toLowerCase() === String(email || "").toLowerCase(); }); },
    siteUrl: function () { return C.siteUrl || ""; },
    check: function () { site = null; lists = null; try { localStorage.removeItem(siteKey()); } catch (e) {} return resolveLists(true); },
    myEntries: function (me) {
      return listEntries("fields/UserEmail eq '" + q(me.email) + "'", function (e) { return e.userEmail === me.email; });
    },
    monthEntries: function (mk) {
      var last = new Date(+mk.slice(0, 4), +mk.slice(5, 7), 0).getDate();
      return listEntries("fields/WorkDate ge '" + mk + "-01' and fields/WorkDate le '" + mk + "-" + (last < 10 ? "0" : "") + last + "'", function (e) { return e.date.slice(0, 7) === mk; });
    },
    createEntry: function (e, me) { return L("entries").then(function (b) { return g("POST", b, { fields: entryFields(e, me) }); }).then(function (it) { return it.id; }); },
    updateEntry: function (spId, e, me) { return L("entries").then(function (b) { return g("PATCH", b + "/" + spId + "/fields", entryFields(e, me)); }); },
    deleteEntry: function (spId) { return L("entries").then(function (b) { return g("DELETE", b + "/" + spId); }).catch(function (e) { if (e.code === "not_found") return null; throw e; }); },

    // ===== 個人の設定 =====
    getProfile: function (me) {
      return L("profiles").then(function (b) {
        return all(b + "?$expand=fields($select=Title,Data)&$select=id&$filter=" + encodeURIComponent("fields/Title eq '" + q(me.email) + "'"), LOOSE)
          .catch(function (e) { if (e.code === "offline" || e.code === "interaction_required") throw e; return all(b + "?$expand=fields($select=Title,Data)&$select=id", LOOSE); });
      }).then(function (items) {
        var hit = null;
        items.forEach(function (it) { if (it.fields && String(it.fields.Title || "").toLowerCase() === me.email) hit = it; });
        if (!hit) return null;
        var data = null; try { data = JSON.parse(hit.fields.Data || "null"); } catch (e) {}
        return { spId: hit.id, data: data };
      });
    },
    saveProfile: function (spId, me, data) {
      var f = { Title: me.email, UserName: me.name || "", Data: JSON.stringify(data) };
      return L("profiles").then(function (b) {
        return spId ? g("PATCH", b + "/" + spId + "/fields", f).then(function () { return spId; }) : g("POST", b, { fields: f }).then(function (it) { return it.id; });
      });
    },

    // ===== マスタ =====
    getMaster: function () {
      return L("master").then(function (b) { return all(b + "?$expand=fields($select=Title,Kind,SortOrder)&$select=id&$top=999"); }).then(function (items) {
        var m = { saku: [], sou: [], project: [] }, rows = [];
        items.forEach(function (it) { var f = it.fields || {}; if (m[f.Kind] && f.Title) rows.push({ kind: f.Kind, title: String(f.Title), order: +f.SortOrder || 0 }); });
        rows.sort(function (a, b) { return a.order - b.order; }).forEach(function (r) { if (m[r.kind].indexOf(r.title) === -1) m[r.kind].push(r.title); });
        return m;
      });
    },
    saveMaster: function (m) {
      var base;
      return L("master").then(function (b) { base = b; return all(b + "?$expand=fields($select=Title,Kind,SortOrder)&$select=id&$top=999"); }).then(function (items) {
        var want = [];
        ["saku", "sou", "project"].forEach(function (k) { (m[k] || []).forEach(function (t, i) { want.push({ kind: k, title: t, order: i + 1 }); }); });
        var have = {}, ops = [];
        items.forEach(function (it) { var f = it.fields || {}; var key = f.Kind + "\u0001" + f.Title; if (have[key]) ops.push(function () { return g("DELETE", base + "/" + it.id); }); else have[key] = { id: it.id, order: +f.SortOrder || 0 }; });
        want.forEach(function (w) {
          var key = w.kind + "\u0001" + w.title, h = have[key];
          if (h) { delete have[key]; if (h.order !== w.order) ops.push(function () { return g("PATCH", base + "/" + h.id + "/fields", { SortOrder: w.order }); }); }
          else ops.push(function () { return g("POST", base, { fields: { Title: w.title, Kind: w.kind, SortOrder: w.order } }); });
        });
        Object.keys(have).forEach(function (k) { var id = have[k].id; ops.push(function () { return g("DELETE", base + "/" + id); }); });
        return ops.reduce(function (p, op) { return p.then(op); }, Promise.resolve()).then(function () { return ops.length; });
      });
    },

    // ===== 初期設定（管理者）：リストを作る =====
    createLists: function () {
      var T = function (n, extra) { return Object.assign({ name: n, text: {} }, extra || {}); };
      var defs = {
        entries: [T("WorkDate", { indexed: true }), T("Category"), T("Kind"), { name: "Hours", number: { decimalPlaces: "two" } }, T("Project"), T("Client"), T("Assign"),
          { name: "Memo", text: { allowMultipleLines: true, textType: "plain" } }, T("UserName"), T("UserEmail", { indexed: true }), T("Source")],
        profiles: [T("UserName"), { name: "Data", text: { allowMultipleLines: true, textType: "plain" } }],
        master: [T("Kind"), { name: "SortOrder", number: {} }]
      };
      var made = [];
      return resolveSite().then(function (s) { return all("/sites/" + s + "/lists?$select=id,displayName,name&$top=200"); }).then(function (arr) {
        var keys = Object.keys(LIST_NAMES).filter(function (k) { return !arr.some(function (l) { return l.displayName === LIST_NAMES[k] || l.name === LIST_NAMES[k]; }); });
        return keys.reduce(function (p, k) {
          return p.then(function () { return g("POST", "/sites/" + site + "/lists", { displayName: LIST_NAMES[k], columns: defs[k], list: { template: "genericList" } }).then(function () { made.push(LIST_NAMES[k]); }); });
        }, Promise.resolve());
      }).then(function () { return api.check(); }).then(function () { return made; });
    }
  };
  api.features = { passwordAuth: false, projectRegistry: false, users: false, setupLists: true };
  api.admins = function () { return (C.admins || []).filter(Boolean); };
  if (enabled() || !window.LogkunCloud) window.LogkunCloud = api;
})();
