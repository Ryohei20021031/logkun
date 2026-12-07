/*
 * ログくん Firebase 接続（チームでの共有・PCとスマホの同期）
 *  - ログイン：Firebase Authentication（会社のメールアドレス＋パスワードで新規登録）
 *  - 保存先：Cloud Firestore（REST API で読み書き。だれが何を読めるかは firestore.rules で決める）
 *
 *  entries/{記録ID}      … 記録1件。本人と権限者だけが読める
 *  profiles/{uid}        … 1人分の設定（連続・休み・バッジなど）
 *  users/{uid}           … 登録したメンバーの一覧（権限者の集計用）
 *  projects/{案件ID}     … 権限者が登録した案件。全員が読める
 *  master/categories     … 業務区分。全員が読める
 */
(function () {
  "use strict";
  var C = window.LOGKUN_CONFIG || {};
  var F = C.firebase || {};

  function err(code, msg) { var e = new Error(msg || code); e.code = code; return e; }
  function enabled() { return (!C.backend || C.backend === "firebase") && !!(F.apiKey && F.projectId); }
  function domain() { return String(C.domain || "").replace(/^@/, "").trim().toLowerCase(); }
  // 権限者：config.js の admins（1枠目＝オーナー）＋ アプリから追加した2・3枠目（settings/admins）
  function owners() { return (C.admins || []).map(function (a) { return String(a || "").trim().toLowerCase(); }).filter(Boolean); }
  var dynAdmins = [];
  try { dynAdmins = JSON.parse(localStorage.getItem("logkun-admins:" + F.projectId) || "[]") || []; } catch (e) {}
  function setDyn(list) { dynAdmins = (list || []).map(function (a) { return String(a || "").trim().toLowerCase(); }).filter(Boolean); try { localStorage.setItem("logkun-admins:" + F.projectId, JSON.stringify(dynAdmins)); } catch (e) {} }
  function admins() { var out = owners().slice(); dynAdmins.forEach(function (a) { if (out.indexOf(a) === -1) out.push(a); }); return out; }

  // ===== SDK の読み込み（必要になったときだけ） =====
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = src; s.onload = res;
      s.onerror = function () { rej(err("offline", "ログイン部品を読み込めませんでした（通信を確認してください）")); };
      document.head.appendChild(s);
    });
  }
  var fbAuth = null, ready = null, user = null;
  function init() {
    if (ready) return ready;
    ready = (window.firebase && window.firebase.auth ? Promise.resolve() : loadScript("js/vendor/firebase-app-compat.js").then(function () { return loadScript("js/vendor/firebase-auth-compat.js"); }))
      .then(function () {
        var app = window.firebase.apps.length ? window.firebase.app() : window.firebase.initializeApp({ apiKey: F.apiKey, authDomain: F.authDomain || (F.projectId + ".firebaseapp.com"), projectId: F.projectId, appId: F.appId });
        fbAuth = app.auth();
        fbAuth.languageCode = "ja";
        if (C.emulatorAuth) fbAuth.useEmulator(C.emulatorAuth, { disableWarnings: true });
        return new Promise(function (res) {
          var done = false;
          fbAuth.onAuthStateChanged(function (u) { user = u; if (!done) { done = true; res(pub()); } });
        });
      });
    ready.catch(function () { ready = null; });
    return ready;
  }
  function pub() { return user ? { uid: user.uid, email: String(user.email || "").toLowerCase(), name: user.displayName || String(user.email || "").split("@")[0], verified: !!user.emailVerified } : null; }
  var AUTH_MSG = {
    "auth/invalid-email": "メールアドレスの形が正しくありません",
    "auth/user-not-found": "このメールアドレスはまだ登録されていません。「新規登録」からどうぞ",
    "auth/wrong-password": "メールアドレスかパスワードが違います",
    "auth/invalid-credential": "メールアドレスかパスワードが違います",
    "auth/invalid-login-credentials": "メールアドレスかパスワードが違います",
    "auth/email-already-in-use": "このメールアドレスはもう登録されています。「ログイン」からどうぞ",
    "auth/weak-password": "パスワードは8文字以上にしてください",
    "auth/too-many-requests": "何度も失敗したため、しばらくお待ちください",
    "auth/network-request-failed": "通信できませんでした。電波を確認してください",
    "auth/operation-not-allowed": "Firebase でメール／パスワードのログインが有効になっていません（管理者に連絡してください）"
  };
  function authErr(e) { var c = (e && e.code) || ""; return err(c === "auth/network-request-failed" ? "offline" : c, AUTH_MSG[c] || ("うまくいきませんでした（" + (c || (e && e.message) || "") + "）")); }
  function checkDomain(email) {
    var d = domain();
    if (d && String(email).toLowerCase().split("@")[1] !== d) throw err("bad_domain", "@" + d + " のメールアドレスで登録してください");
  }

  var auth = {
    kind: "password",
    init: init,
    account: pub,
    signInPassword: function (email, pw) {
      return init().then(function () { checkDomain(email); return fbAuth.signInWithEmailAndPassword(email, pw); }).then(function () { return pub(); }, function (e) { throw e.code === "bad_domain" ? e : authErr(e); });
    },
    signUp: function (email, pw, name) {
      return init().then(function () {
        checkDomain(email);
        if (String(pw).length < 8) throw err("auth/weak-password", AUTH_MSG["auth/weak-password"]);
        return fbAuth.createUserWithEmailAndPassword(email, pw);
      }).then(function (cred) {
        return cred.user.updateProfile({ displayName: name }).then(function () {
          user = fbAuth.currentUser;
          try { cred.user.sendEmailVerification().catch(function () {}); } catch (e) {}
          return pub();
        });
      }, function (e) { throw e.code === "bad_domain" || e.code === "auth/weak-password" ? e : authErr(e); });
    },
    resetPassword: function (email) { return init().then(function () { return fbAuth.sendPasswordResetEmail(email); }).catch(function (e) { throw authErr(e); }); },
    updateName: function (name) { return init().then(function () { return fbAuth.currentUser.updateProfile({ displayName: name }); }).then(function () { user = fbAuth.currentUser; return pub(); }); },
    signOut: function () { return init().then(function () { return fbAuth.signOut(); }).then(function () { location.reload(); }); },
    reauth: function () { return auth.signOut(); },
    token: function () {
      return init().then(function () {
        if (!fbAuth.currentUser) throw err("interaction_required", "もう一度ログインしてください");
        return fbAuth.currentUser.getIdToken().catch(function (e) {
          throw err(e && e.code === "auth/network-request-failed" ? "offline" : "interaction_required", "もう一度ログインしてください");
        });
      });
    }
  };

  // ===== Firestore（REST） =====
  var BASE = (C.firestoreBase || "https://firestore.googleapis.com/v1") + "/projects/" + F.projectId + "/databases/(default)/documents";
  function enc(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === "boolean") return { booleanValue: v };
    if (typeof v === "number") return { doubleValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
    if (typeof v === "object") { var f = {}; Object.keys(v).forEach(function (k) { if (v[k] !== undefined) f[k] = enc(v[k]); }); return { mapValue: { fields: f } }; }
    return { stringValue: String(v) };
  }
  function dec(v) {
    if (!v) return null;
    if ("stringValue" in v) return v.stringValue;
    if ("doubleValue" in v) return +v.doubleValue;
    if ("integerValue" in v) return +v.integerValue;
    if ("booleanValue" in v) return v.booleanValue;
    if ("nullValue" in v) return null;
    if ("timestampValue" in v) return v.timestampValue;
    if ("arrayValue" in v) return ((v.arrayValue && v.arrayValue.values) || []).map(dec);
    if ("mapValue" in v) return decFields((v.mapValue && v.mapValue.fields) || {});
    return null;
  }
  function decFields(f) { var o = {}; Object.keys(f || {}).forEach(function (k) { o[k] = dec(f[k]); }); return o; }
  function docOut(d) { var o = decFields(d.fields); o._id = String(d.name || "").split("/").pop(); return o; }
  function encFields(o) { var f = {}; Object.keys(o).forEach(function (k) { if (o[k] !== undefined) f[k] = enc(o[k]); }); return f; }

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function req(method, path, body, tries) {
    tries = tries || 0;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return Promise.reject(err("offline", "オフラインです"));
    return auth.token().then(function (tok) {
      return fetch(path.indexOf("https://") === 0 || path.indexOf("http://") === 0 ? path : BASE + path, {
        method: method, headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: body !== undefined ? JSON.stringify(body) : undefined
      }).catch(function () { throw err("offline", "通信できませんでした"); });
    }).then(function (res) {
      if ((res.status === 429 || res.status === 503) && tries < 3) return wait(1000 * Math.pow(2, tries)).then(function () { return req(method, path, body, tries + 1); });
      return res.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
        if (!res.ok) {
          var m = (j && j.error && j.error.message) || ("HTTP " + res.status);
          var code = res.status === 401 ? "interaction_required" : res.status === 403 ? "forbidden" : res.status === 404 ? "not_found" : "http_" + res.status;
          if (res.status === 403) m = "権限がありません（会社のメールアドレスで登録しているか、Firestore のルールが設定済みか確認してください）";
          throw err(code, m);
        }
        return j;
      });
    });
  }
  function setDoc(path, obj) { return req("PATCH", path, { fields: encFields(obj) }); }
  function getDoc(path) { return req("GET", path).then(function (d) { return docOut(d); }, function (e) { if (e.code === "not_found") return null; throw e; }); }
  function delDoc(path) { return req("DELETE", path).catch(function (e) { if (e.code === "not_found") return null; throw e; }); }
  function listCol(col) {
    var out = [];
    function step(tok) {
      return req("GET", "/" + col + "?pageSize=300" + (tok ? "&pageToken=" + encodeURIComponent(tok) : "")).then(function (j) {
        ((j && j.documents) || []).forEach(function (d) { out.push(docOut(d)); });
        return j && j.nextPageToken ? step(j.nextPageToken) : out;
      });
    }
    return step(null);
  }
  function query(col, filters) {
    var where = filters.length === 1 ? { fieldFilter: filters[0] } : { compositeFilter: { op: "AND", filters: filters.map(function (f) { return { fieldFilter: f }; }) } };
    return req("POST", ":runQuery", { structuredQuery: { from: [{ collectionId: col }], where: where } }).then(function (arr) {
      return (arr || []).filter(function (x) { return x.document; }).map(function (x) { return docOut(x.document); });
    });
  }
  function ff(field, op, value) { return { field: { fieldPath: field }, op: op, value: enc(value) }; }

  // ===== 記録 =====
  function toEntry(o) {
    return { id: o.id || o._id, spId: o._id, date: o.date, cat: o.cat || "", kind: o.kind || "", hours: +o.hours || 0, project: o.project || "", projectId: o.projectId || "",
      client: o.client || "", assign: o.assign || "", memo: o.memo || "", userName: o.userName || "", userEmail: String(o.userEmail || "").toLowerCase(), uid: o.uid,
      src: o.src || "", backfill: !!o.backfill, createdAt: +o.createdAt || Date.now(), updatedAt: +o.updatedAt || Date.now() };
  }
  function entryDoc(e, me) {
    return { id: e.id, uid: me.uid, userEmail: me.email, userName: me.name || "", date: e.date, cat: e.cat, kind: e.kind || "", hours: +e.hours, project: e.project || "", projectId: e.projectId || "",
      client: e.client || "", assign: e.assign || "", memo: e.memo || "", src: e.src || "", backfill: !!e.backfill, createdAt: e.createdAt || Date.now(), updatedAt: e.updatedAt || Date.now() };
  }
  function safeId(id) { return String(id).replace(/[^A-Za-z0-9_-]/g, "_"); }
  function valid(list) { return list.map(toEntry).filter(function (e) { return e.id && e.date && e.hours > 0; }); }

  // ===== 案件名ルール =====
  function composeName(p) {
    var t = String(p.title || "").trim(), d = String(p.dept || "").trim();
    if (p.type === "company") return "≪全社≫_" + t;
    if (p.type === "internal") return "『社内』_" + t;
    return "【" + String(p.client || "").trim() + "】_" + (d ? d + "_" : "") + t;
  }
  function parseName(s) {
    s = String(s || "").trim(); var m;
    if ((m = s.match(/^≪全社≫_?(.+)$/))) return { type: "company", client: "", dept: "", title: m[1] };
    if ((m = s.match(/^『社内』_?(.+)$/))) return { type: "internal", client: "", dept: "", title: m[1] };
    if ((m = s.match(/^【([^】]+)】_?(.+)$/))) { var rest = m[2], i = rest.indexOf("_"); return { type: "client", client: m[1], dept: i > 0 ? rest.slice(0, i) : "", title: i > 0 ? rest.slice(i + 1) : rest }; }
    return null;
  }

  var api = {
    enabled: enabled,
    auth: auth,
    features: { passwordAuth: true, projectRegistry: true, users: true, setupLists: false },
    domain: domain,
    admins: admins,
    owners: owners,
    extraAdmins: function () { return dynAdmins.slice(); },
    isOwner: function (email) { return owners().indexOf(String(email || "").toLowerCase()) !== -1; },
    saveAdmins: function (list) { return setDoc("/settings/admins", { emails: list, updatedAt: Date.now() }).then(function () { setDyn(list); }); },
    isAdmin: function (email) { return admins().indexOf(String(email || "").toLowerCase()) !== -1; },
    composeName: composeName,
    parseName: parseName,
    siteUrl: function () { return "Firebase: " + F.projectId; },
    check: function () { return getDoc("/master/categories").then(function () { return true; }); },
    hello: function (me) { return setDoc("/users/" + me.uid, { uid: me.uid, email: me.email, name: me.name || "", lastSeen: Date.now() }); },

    myEntries: function (me) { return query("entries", [ff("uid", "EQUAL", me.uid)]).then(valid); },
    monthEntries: function (mk) {
      var last = new Date(+mk.slice(0, 4), +mk.slice(5, 7), 0).getDate();
      return query("entries", [ff("date", "GREATER_THAN_OR_EQUAL", mk + "-01"), ff("date", "LESS_THAN_OR_EQUAL", mk + "-" + (last < 10 ? "0" : "") + last)]).then(valid);
    },
    createEntry: function (e, me) { var id = safeId(e.id); return setDoc("/entries/" + id, entryDoc(e, me)).then(function () { return id; }); },
    updateEntry: function (spId, e, me) { return setDoc("/entries/" + spId, entryDoc(e, me)); },
    deleteEntry: function (spId) { return delDoc("/entries/" + spId); },

    getProfile: function (me) {
      return getDoc("/profiles/" + me.uid).then(function (o) {
        if (!o) return null;
        var data = null; try { data = JSON.parse(o.data || "null"); } catch (e) {}
        return { spId: me.uid, data: data };
      });
    },
    saveProfile: function (spId, me, data) { return setDoc("/profiles/" + me.uid, { uid: me.uid, email: me.email, data: JSON.stringify(data), updatedAt: Date.now() }).then(function () { return me.uid; }); },

    getMaster: function () {
      return Promise.all([getDoc("/master/categories"), listCol("projects"), getDoc("/settings/admins").catch(function () { return null; }), getDoc("/settings/app").catch(function () { return null; })]).then(function (r) {
        if (r[2]) setDyn(r[2].emails || []);
        var appSet = r[3] || {};
        var cats = r[0] || {}, projects = r[1].map(function (p) { p.id = p._id; return p; });
        projects.sort(function (a, b) { return (a.name || "") < (b.name || "") ? -1 : 1; });
        return { lwRelay: appSet.lwRelay || "", lwChannel: appSet.lwChannel || "", saku: cats.saku || [], sou: cats.sou || [], projects: projects, project: projects.filter(function (p) { return p.active !== false; }).map(function (p) { return p.name; }) };
      });
    },
    saveAppSettings: function (o) { return setDoc("/settings/app", { lwRelay: o.lwRelay || "", lwChannel: o.lwChannel || "", updatedAt: Date.now() }); },
    saveMaster: function (m) { return setDoc("/master/categories", { saku: m.saku, sou: m.sou, updatedAt: Date.now() }); },
    saveProject: function (p, me) {
      var id = p.id || ("p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
      var doc = { type: p.type, client: p.client || "", dept: p.dept || "", title: p.title, name: p.name || composeName(p), active: p.active !== false,
        createdBy: p.createdBy || me.name, createdAt: p.createdAt || Date.now(), updatedBy: me.name, updatedAt: Date.now() };
      return setDoc("/projects/" + id, doc).then(function () { doc.id = id; return doc; });
    },
    deleteProject: function (id) { return delDoc("/projects/" + id); },
    listUsers: function () { return listCol("users"); }
  };
  if (enabled()) window.LogkunCloud = api;
  window.LogkunFirebase = api;
})();
