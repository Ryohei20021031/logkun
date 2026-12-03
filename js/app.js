(function () {
  "use strict";
  // ===== 定数 =====
  var LKEY = "logkun-v3";
  var OLD_KEYS = ["joblog-habit-v2", "joblog-habit-v1"];
  var DEFAULT_SAKU = ["会議・MTG（情報共有・報告）","会議・MTG（その他）","申請・手続き・事務対応","クライアント対応","業務進行","情報探索・問い合わせ","その他"];
  var DEFAULT_SOU = ["データ集計・分析・考察・思考","資料作成・確認","会議・MTG（問題解決）","会議・MTG（意思決定）","会議・MTG（1オン1・相談）"];
  var SAKU = DEFAULT_SAKU.slice(), SOU = DEFAULT_SOU.slice();   // 管理者が配ったマスタがあれば差し替わる
  var HOURS = [0.25, 0.5, 1, 1.5, 2, 3];
  var STAGES = [
    { min: 0,   name: "たね",          desc: "まだ土の中でねむっている。最初の1件で目をさます。" },
    { min: 1,   name: "めばえ",        desc: "からをやぶって芽が出た。はじめの1日。" },
    { min: 3,   name: "ふたば",        desc: "葉っぱが2まい。続けるコツをつかみはじめた。" },
    { min: 7,   name: "わかば",        desc: "えんぴつを持てるようになった。1週間ぶんの記録。" },
    { min: 15,  name: "つぼみ",        desc: "手が生えて、頭につぼみ。3週間ぶんの習慣。" },
    { min: 30,  name: "はな",          desc: "つぼみが咲いた。記録が毎日のリズムになった。" },
    { min: 60,  name: "みのり",        desc: "実がなった。記録がチームの役に立ちはじめる。" },
    { min: 100, name: "でんせつの大樹", desc: "金色にかがやく大樹。記録が文化になった。" }
  ];
  var WD = ["日","月","火","水","木","金","土"];
  var $ = function (id) { return document.getElementById(id); };

  // ===== 状態 =====
  function blankProfile() {
    return { name: "", goal: 6, motto: "", badges: {}, offDays: {}, timer: null,
      last: { cat: SAKU[0], project: "", client: "社内", assign: "本属" }, projects: [],
      seenStage: 0, shareCount: 0, lastBackupAt: 0, nudgeAt: 0, installDismissed: 0, projAssign: {}, presets: [], quickUnit: 1, updatedAt: 0 };
  }
  function blankStore() { return { profile: blankProfile(), months: {}, tombs: [], master: null, profileSp: null, pDirty: false }; }
  var real = blankStore();
  var demoStore = null;
  var demo = false;
  function S() { return demo ? demoStore : real; }
  var APP_VERSION = "2.0.0";
  var Cloud = window.LogkunCloud || null;
  var account = null;   // サインイン中の人 { email, name }
  function cloudOn() { return !!(Cloud && Cloud.enabled()); }

  // ===== 日付 =====
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function dstr(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function today() { return dstr(new Date()); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function toDate(s) { var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function jpDate(s) { var d = toDate(s); return (d.getMonth() + 1) + "月" + d.getDate() + "日（" + WD[d.getDay()] + "）"; }
  function shortDate(s) { var d = toDate(s); return (d.getMonth() + 1) + "/" + d.getDate(); }
  function isWeekend(ds) { var w = toDate(ds).getDay(); return w === 0 || w === 6; }
  function isOff(ds) { return !!S().profile.offDays[ds]; }
  function isWorkday(ds) { return !isWeekend(ds) && !isOff(ds); }
  function prevWorkday(ds, n) {
    var d = toDate(ds), k = 0, guard = 0;
    while (k < n && guard < 60) { d = addDays(d, -1); guard++; if (isWorkday(dstr(d))) k++; }
    return dstr(d);
  }
  function r1(n) { return Math.round(n * 10) / 10; }
  function hLab(n) { return String(Math.round(n * 100) / 100); }
  function isSou(c) { return SOU.indexOf(c) !== -1 || (SAKU.indexOf(c) === -1 && DEFAULT_SOU.indexOf(c) !== -1); }
  function kindOf(e) { return e.kind ? e.kind === "創" : isSou(e.cat); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function uid() { return "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  // ===== 記録の参照 =====
  function allEntries() {
    var out = [], ms = S().months;
    Object.keys(ms).forEach(function (k) { (ms[k].entries || []).forEach(function (e) { out.push(e); }); });
    return out;
  }
  function byDate() { var m = {}; allEntries().forEach(function (e) { m[e.date] = (m[e.date] || 0) + e.hours; }); return m; }
  function dayEntries(ds) { return allEntries().filter(function (e) { return e.date === ds; }); }
  function dayHours(ds) { return dayEntries(ds).reduce(function (a, e) { return a + e.hours; }, 0); }
  function recordDays() { var t = today(); return Object.keys(byDate()).filter(function (d) { return d <= t; }).length; }
  function stageIndex(days) { var i = 0; STAGES.forEach(function (s, k) { if (days >= s.min) i = k; }); return i; }

  // 連続：営業日（平日かつ休みでない日）で数える。土日・休みの日は途切れない
  function streak() {
    var m = byDate(), d = new Date(), n = 0, guard = 0;
    var t = dstr(d);
    if (isWorkday(t) && !m[t]) d = addDays(d, -1);   // 今日はまだつけていなくてもOK
    while (guard < 800) {
      var ds = dstr(d); guard++;
      if (isWorkday(ds)) { if (m[ds]) n++; else break; }
      d = addDays(d, -1);
    }
    return n;
  }
  function longestStreak() {
    var m = byDate(), keys = Object.keys(m).sort();
    if (!keys.length) return 0;
    var d = toDate(keys[0]), end = new Date(), best = 0, cur = 0;
    while (d <= end) {
      var ds = dstr(d);
      if (isWorkday(ds)) { if (m[ds]) { cur++; if (cur > best) best = cur; } else if (ds !== today()) cur = 0; }
      d = addDays(d, 1);
    }
    return best;
  }
  function weekStart(d) { var x = new Date(d.getTime()), wd = x.getDay(); x.setDate(x.getDate() - (wd === 0 ? 6 : wd - 1)); x.setHours(0, 0, 0, 0); return x; }
  function weekCount(start) {
    var m = byDate(), got = 0, need = 0;
    for (var i = 0; i < 5; i++) { var ds = dstr(addDays(start, i)); if (isOff(ds)) continue; need++; if (m[ds]) got++; }
    return { got: got, need: need };
  }
  function perfectWeeks() {
    var n = 0, ws = weekStart(new Date()), t = today();
    for (var w = 0; w <= 30; w++) {
      var st = addDays(ws, -7 * w), c = weekCount(st), fri = dstr(addDays(st, 4));
      if (fri < t && c.need > 0 && c.got === c.need) n++;
    }
    return n;
  }

  // ===== 保存（端末） =====
  function saveLocal() {
    if (demo) return;
    try { localStorage.setItem(storeKey(), JSON.stringify(real)); storeState.ok = true; storeState.at = Date.now(); }
    catch (e) { if (storeState.ok) toast("⚠ 端末に保存できませんでした。バックアップを書き出してください"); storeState.ok = false; }
  }
  function storeKey() { return account ? LKEY + ":" + account.email : LKEY; }
  function readStore(key) {
    var raw = null;
    try { raw = localStorage.getItem(key); } catch (e) {}
    if (!raw) return null;
    try { var o = JSON.parse(raw); if (o && o.profile && o.months) return normalize(o); } catch (e) {}
    return null;
  }
  function loadLocal() {
    var st = readStore(storeKey());
    if (st) { real = st; applyMaster(); return; }
    real = blankStore(); applyMaster();
    if (account) return;
    // 旧版（v1/v2）からの引き継ぎ
    var raw;
    for (var i = 0; i < OLD_KEYS.length; i++) {
      try { raw = localStorage.getItem(OLD_KEYS[i]); } catch (e) { raw = null; }
      if (!raw) continue;
      try {
        var old = JSON.parse(raw), st = blankStore();
        st.profile.name = old.name || ""; st.profile.goal = old.goal || 6; st.profile.motto = old.motto || "";
        (old.entries || []).forEach(function (e) {
          if (!e || !e.date) return;
          putEntry(st, { id: e.id || uid(), date: e.date, cat: e.category || SAKU[0], hours: +e.hours || 0.25, project: "", client: "社内", assign: "本属", memo: e.memo || "", backfill: !!e.backfill, createdAt: e.createdAt || Date.now(), updatedAt: Date.now() });
        });
        st.profile.updatedAt = Date.now();
        real = st;
        saveLocal();
        return;
      } catch (e) {}
    }
  }
  function normalize(o) {
    var st = blankStore();
    var p = o.profile || {};
    Object.keys(st.profile).forEach(function (k) { if (p[k] !== undefined) st.profile[k] = p[k]; });
    st.profile.badges = p.badges || {}; st.profile.offDays = p.offDays || {};
    st.profile.last = Object.assign(blankProfile().last, p.last || {});
    st.profile.projects = Array.isArray(p.projects) ? p.projects.slice(0, 8) : [];
    st.profile.presets = Array.isArray(p.presets) ? p.presets.slice(0, 10) : [];
    Object.keys(o.months || {}).forEach(function (k) {
      var m = o.months[k];
      if (!/^\d{4}-\d{2}$/.test(k) || !m) return;
      st.months[k] = { entries: (m.entries || []).filter(function (e) { return e && e.date && e.hours > 0; }), updatedAt: m.updatedAt || 0 };
      st.months[k].entries.forEach(function (e) { if (!e.kind) e.kind = DEFAULT_SOU.indexOf(e.cat) !== -1 ? "創" : "作"; });
    });
    st.tombs = Array.isArray(o.tombs) ? o.tombs : [];
    st.master = o.master && o.master.saku ? o.master : null;
    st.profileSp = o.profileSp || null; st.pDirty = !!o.pDirty;
    return st;
  }
  function putEntry(st, e) {
    var k = e.date.slice(0, 7);
    if (!st.months[k]) st.months[k] = { entries: [], updatedAt: 0 };
    st.months[k].entries.push(e);
    st.months[k].updatedAt = Date.now();
    return k;
  }
  function touchMonth(k) { var m = S().months[k]; if (m) m.updatedAt = Date.now(); }
  function touchProfile() { S().profile.updatedAt = Date.now(); if (!demo) real.pDirty = true; }
  function touchDerived() { if (!demo) real.pDirty = true; }   // バッジ・成長など自動で決まる値（更新時刻は動かさない）
  function commit() { saveLocal(); renderSave(); scheduleSync(); }

  // ===== 保存の状態表示 =====
  var storeState = { ok: true, persisted: false, at: 0 };
  function requestPersist() {
    try {
      if (navigator.storage && navigator.storage.persisted) {
        navigator.storage.persisted().then(function (p) {
          if (p) { storeState.persisted = true; renderSave(); return; }
          if (navigator.storage.persist) navigator.storage.persist().then(function (g) { storeState.persisted = !!g; renderSave(); }, function () {});
        }, function () {});
      }
    } catch (e) {}
  }
  function isStandalone() { return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true; }
  function isIOS() { return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  function renderSave() {
    var pill = $("savePill"), det = $("saveDetail");
    if (demo) { pill.className = "savepill local"; pill.textContent = "デモ（保存しない）"; det.textContent = "デモ表示中は保存しません。"; return; }
    if (cloudOn() && account) { renderCloudSave(pill, det); return; }
    if (!storeState.ok) { pill.className = "savepill err"; pill.textContent = "⚠ 保存できません"; }
    else { pill.className = "savepill"; pill.textContent = "📱 端末に保存済み"; }
    var t = storeState.at ? new Date(storeState.at) : null;
    var msg = !storeState.ok
      ? "この端末に保存できませんでした。プライベートブラウズ（シークレットモード）では保存できないことがあります。通常のモードで開くか、バックアップを書き出してください。"
      : "記録は、この端末のブラウザの中だけに保存されます（外部には送信しません）。" + (t ? "（最終保存 " + pad(t.getHours()) + ":" + pad(t.getMinutes()) + "）" : "");
    if (storeState.ok) {
      if (isIOS() && !isStandalone()) msg += "\niPhone／iPadのSafariでは、しばらく開かないとデータが消されることがあります。ホーム画面に追加して使うと安心です。";
      else if (storeState.persisted) msg += "\nこの端末では、ブラウザが記録を消さないよう保護されています。";
      msg += "\n機種変更や別の端末で使うときは、下の「バックアップ・引っ越し」を使ってください。";
    }
    det.textContent = msg; det.style.whiteSpace = "pre-line";
    var lb = S().profile.lastBackupAt;
    $("lastBackup").textContent = lb ? "最後のバックアップ：" + jpDate(dstr(new Date(lb))) : "まだバックアップしていません。";
  }

  // ===== マスコット（成長8段階） =====
  function face(cx, cy, s, mood) {
    var o = "";
    var closed = mood === "sleepy";
    if (closed) {
      o += '<path d="M' + (cx - 19 * s) + ' ' + cy + ' q' + 7 * s + ' ' + 6 * s + ' ' + 14 * s + ' 0" stroke="#33302c" stroke-width="' + 3 * s + '" fill="none" stroke-linecap="round"/>';
      o += '<path d="M' + (cx + 5 * s) + ' ' + cy + ' q' + 7 * s + ' ' + 6 * s + ' ' + 14 * s + ' 0" stroke="#33302c" stroke-width="' + 3 * s + '" fill="none" stroke-linecap="round"/>';
    } else {
      o += '<circle cx="' + (cx - 12 * s) + '" cy="' + cy + '" r="' + 6.5 * s + '" fill="#33302c"/><circle cx="' + (cx + 12 * s) + '" cy="' + cy + '" r="' + 6.5 * s + '" fill="#33302c"/>';
      o += '<circle cx="' + (cx - 10 * s) + '" cy="' + (cy - 2.5 * s) + '" r="' + 2.3 * s + '" fill="#fff"/><circle cx="' + (cx + 14 * s) + '" cy="' + (cy - 2.5 * s) + '" r="' + 2.3 * s + '" fill="#fff"/>';
    }
    o += '<ellipse cx="' + (cx - 22 * s) + '" cy="' + (cy + 11 * s) + '" rx="' + 7 * s + '" ry="' + 4.5 * s + '" fill="#f4a9a0" opacity=".75"/><ellipse cx="' + (cx + 22 * s) + '" cy="' + (cy + 11 * s) + '" rx="' + 7 * s + '" ry="' + 4.5 * s + '" fill="#f4a9a0" opacity=".75"/>';
    if (mood === "happy") o += '<path d="M' + (cx - 9 * s) + ' ' + (cy + 15 * s) + ' q' + 9 * s + ' ' + 15 * s + ' ' + 18 * s + ' 0 z" fill="#33302c"/>';
    else o += '<path d="M' + (cx - 7 * s) + ' ' + (cy + 17 * s) + ' q' + 7 * s + ' ' + 7 * s + ' ' + 14 * s + ' 0" stroke="#33302c" stroke-width="' + 3.2 * s + '" fill="none" stroke-linecap="round"/>';
    return o;
  }
  function leaf(x, y, rx, ry, rot, col) { return '<ellipse cx="' + x + '" cy="' + y + '" rx="' + rx + '" ry="' + ry + '" fill="' + (col || "#6dbd98") + '" transform="rotate(' + rot + ' ' + x + ' ' + y + ')"/>'; }
  function body(cx, cy, r, col, shade) {
    return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + r + '" ry="' + r * 1.04 + '" fill="' + shade + '"/>' +
      '<ellipse cx="' + (cx - r * 0.1) + '" cy="' + (cy - r * 0.02) + '" rx="' + r * 0.9 + '" ry="' + r * 1.01 + '" fill="' + col + '"/>' +
      '<ellipse cx="' + (cx - r * 0.42) + '" cy="' + (cy - r * 0.5) + '" rx="' + r * 0.22 + '" ry="' + r * 0.13 + '" fill="#fff" opacity=".45" transform="rotate(-30 ' + (cx - r * 0.42) + ' ' + (cy - r * 0.5) + ')"/>';
  }
  function arms(cx, cy, r, col) {
    return '<ellipse cx="' + (cx - r - 3) + '" cy="' + (cy + 10) + '" rx="9" ry="15" fill="' + col + '" transform="rotate(25 ' + (cx - r - 3) + ' ' + (cy + 10) + ')"/>' +
      '<ellipse cx="' + (cx + r + 3) + '" cy="' + (cy + 10) + '" rx="9" ry="15" fill="' + col + '" transform="rotate(-25 ' + (cx + r + 3) + ' ' + (cy + 10) + ')"/>';
  }
  function pencil(x, y) { return '<g transform="rotate(18 ' + x + ' ' + y + ')"><rect x="' + (x - 5) + '" y="' + (y - 18) + '" width="10" height="36" rx="3" fill="#f0b45f"/><rect x="' + (x - 5) + '" y="' + (y - 18) + '" width="10" height="7" rx="2" fill="#f2a0a0"/><path d="M' + (x - 5) + ' ' + (y + 18) + 'l5 11 5-11z" fill="#e8c9a0"/><path d="M' + (x - 1.6) + ' ' + (y + 25) + 'l1.6 4 1.6-4z" fill="#33302c"/></g>'; }
  function sparkle(x, y, s, col) { return '<path d="M' + x + ' ' + (y - 9 * s) + 'l' + 2.6 * s + ' ' + 6.4 * s + ' ' + 6.4 * s + ' ' + 2.6 * s + '-' + 6.4 * s + ' ' + 2.6 * s + '-' + 2.6 * s + ' ' + 6.4 * s + '-' + 2.6 * s + '-' + 6.4 * s + '-' + 6.4 * s + '-' + 2.6 * s + ' ' + 6.4 * s + '-' + 2.6 * s + 'z" fill="' + (col || "#f2c14e") + '"/>'; }
  function mascotSVG(stage, mood) {
    mood = mood || "idle";
    var o = '<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="ログくん（' + STAGES[stage].name + '）">';
    if (stage === 7) {
      o += '<circle cx="100" cy="100" r="94" fill="#fff6d6"/><circle cx="100" cy="100" r="80" fill="#ffefb8" opacity=".7"/>';
      for (var a = 0; a < 12; a++) o += '<rect x="98" y="4" width="4" height="22" rx="2" fill="#f6d36b" opacity=".6" transform="rotate(' + a * 30 + ' 100 100)"/>';
    }
    if (stage <= 1) {
      o += '<ellipse cx="100" cy="176" rx="74" ry="16" fill="#c9a27a"/><ellipse cx="100" cy="172" rx="66" ry="10" fill="#d8b68f"/>';
      var cy0 = stage === 0 ? 146 : 138;
      if (stage === 1) {
        o += '<path d="M100 ' + (cy0 - 34) + ' q-2 -18 4 -30" stroke="#5aa887" stroke-width="5" fill="none" stroke-linecap="round"/>' + leaf(114, cy0 - 64, 13, 6.5, -25, "#7ec9a6");
      }
      o += '<ellipse cx="100" cy="' + cy0 + '" rx="32" ry="36" fill="#b98352"/><path d="M118 ' + (cy0 - 30) + ' a32 36 0 0 1 0 64 a26 34 0 0 0 0 -64z" fill="#9c6b3f" opacity=".6"/>';
      o += '<ellipse cx="88" cy="' + (cy0 - 18) + '" rx="7" ry="4" fill="#fff" opacity=".35" transform="rotate(-30 88 ' + (cy0 - 18) + ')"/>';
      if (stage === 1) o += '<path d="M86 ' + (cy0 - 32) + ' l6 7 5 -6 6 7 5 -6" stroke="#7a522c" stroke-width="2.5" fill="none" stroke-linejoin="round"/>';
      o += face(100, cy0 + 2, 0.72, stage === 0 ? "sleepy" : mood);
      if (stage === 0) o += '<text x="130" y="' + (cy0 - 30) + '" font-size="16" font-weight="800" fill="#9c8a74">z</text><text x="142" y="' + (cy0 - 44) + '" font-size="12" font-weight="800" fill="#b8a891">z</text>';
      o += "</svg>"; return o;
    }
    // 2以上：緑の体
    var cx = 100, cy, r, col, sh;
    if (stage === 2) { cy = 138; r = 38; col = "#8fd3b0"; sh = "#77c49e"; }
    else if (stage === 3) { cy = 124; r = 46; col = "#7ec9a6"; sh = "#6dbd98"; }
    else if (stage <= 5) { cy = 122; r = 48; col = "#7ec9a6"; sh = "#66b892"; }
    else { cy = 124; r = 50; col = stage === 7 ? "#78c9a0" : "#6fc198"; sh = "#58ad85"; }
    o += '<ellipse cx="100" cy="188" rx="' + (r * 0.9) + '" ry="7" fill="#e9e0d2"/>';
    // 頭の上
    if (stage === 2) {
      o += '<path d="M100 ' + (cy - r + 2) + ' v-12" stroke="#5aa887" stroke-width="5" stroke-linecap="round"/>';
      o += leaf(87, cy - r - 14, 15, 8, -28, "#7ec9a6") + leaf(113, cy - r - 14, 15, 8, 28, "#6dbd98");
    } else if (stage === 3) {
      o += '<path d="M100 ' + (cy - r + 2) + ' v-14" stroke="#5aa887" stroke-width="5" stroke-linecap="round"/>';
      o += leaf(84, cy - r - 12, 16, 8, -30) + leaf(116, cy - r - 12, 16, 8, 30) + leaf(93, cy - r - 24, 13, 7, -60, "#7ec9a6") + leaf(107, cy - r - 24, 13, 7, 60, "#7ec9a6");
    } else if (stage === 4) {
      o += '<path d="M100 ' + (cy - r + 2) + ' v-34" stroke="#5aa887" stroke-width="5" stroke-linecap="round"/>';
      o += leaf(82, cy - r - 8, 16, 8, -25) + leaf(118, cy - r - 8, 16, 8, 25);
      o += '<path d="M100 ' + (cy - r - 58) + ' c-12 10 -12 22 0 28 c12 -6 12 -18 0 -28z" fill="#f4a3b5"/><path d="M100 ' + (cy - r - 58) + ' c5 8 5 18 0 28" stroke="#e98aa1" stroke-width="2" fill="none"/>';
      o += leaf(92, cy - r - 30, 8, 4, 35, "#5aa887") + leaf(108, cy - r - 30, 8, 4, -35, "#5aa887");
    } else if (stage === 5) {
      o += '<path d="M100 ' + (cy - r + 2) + ' v-30" stroke="#5aa887" stroke-width="5" stroke-linecap="round"/>';
      o += leaf(80, cy - r - 6, 17, 8, -25) + leaf(120, cy - r - 6, 17, 8, 25);
      var fy = cy - r - 42;
      for (var p = 0; p < 6; p++) { var ang = p * 60 * Math.PI / 180; o += '<ellipse cx="' + (100 + Math.cos(ang) * 14) + '" cy="' + (fy + Math.sin(ang) * 14) + '" rx="11" ry="8" fill="' + (p % 2 ? "#ffb3c7" : "#ff9fb8") + '" transform="rotate(' + p * 60 + ' ' + (100 + Math.cos(ang) * 14) + ' ' + (fy + Math.sin(ang) * 14) + ')"/>'; }
      o += '<circle cx="100" cy="' + fy + '" r="9" fill="#ffd75e"/><circle cx="97" cy="' + (fy - 3) + '" r="2.5" fill="#fff3b0"/>';
    } else {
      // 6・7：葉の冠（キャノピー）
      var ccy = cy - r - 8;
      var blobs = [[100, ccy - 26, 30], [72, ccy - 10, 24], [128, ccy - 10, 24], [58, ccy + 12, 18], [142, ccy + 12, 18], [86, ccy + 6, 22], [114, ccy + 6, 22]];
      blobs.forEach(function (b, i) { o += '<circle cx="' + b[0] + '" cy="' + b[1] + '" r="' + b[2] + '" fill="' + (i % 2 ? "#5fb487" : "#6dc394") + '"/>'; });
      var fruits = [[78, ccy - 14], [122, ccy - 18], [100, ccy - 36], [62, ccy + 10], [138, ccy + 8], [104, ccy - 6]];
      fruits.forEach(function (f) { o += '<circle cx="' + f[0] + '" cy="' + f[1] + '" r="6" fill="#e8584f"/><circle cx="' + (f[0] - 2) + '" cy="' + (f[1] - 2) + '" r="1.8" fill="#fff" opacity=".8"/>'; });
      if (stage === 7) {
        [[88, ccy - 30], [116, ccy - 4], [70, ccy + 2], [132, ccy - 30]].forEach(function (f) {
          for (var q = 0; q < 5; q++) { var aa = q * 72 * Math.PI / 180; o += '<circle cx="' + (f[0] + Math.cos(aa) * 4.5) + '" cy="' + (f[1] + Math.sin(aa) * 4.5) + '" r="3.6" fill="#ffc2d3"/>'; }
          o += '<circle cx="' + f[0] + '" cy="' + f[1] + '" r="2.6" fill="#ffd75e"/>';
        });
        o += '<path d="M78 ' + (ccy - 52) + 'l8 14 14-18 14 18 8-14 4 22H74z" fill="#f2c14e" stroke="#e0a92f" stroke-width="2"/><circle cx="100" cy="' + (ccy - 44) + '" r="3.5" fill="#e8584f"/>';
      }
    }
    if (stage >= 4) o += arms(cx, cy, r, sh);
    o += body(cx, cy, r, col, sh);
    o += face(cx, cy - 2, stage === 2 ? 0.85 : 1, mood);
    if (stage >= 3) o += pencil(cx + r + (stage >= 4 ? 8 : 2), cy + 14);
    if (stage === 7) o += sparkle(30, 48, 1) + sparkle(172, 64, 0.8) + sparkle(160, 160, 0.7, "#fff") + sparkle(40, 150, 0.6, "#fff");
    if (mood === "proud" && stage < 7) o += sparkle(28, 54, 0.9) + sparkle(172, 70, 0.7);
    o += "</svg>";
    return o;
  }

  // ===== 演出 =====
  function toast(msg) { var t = $("toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("on"); }, 2600); }
  function buzz(ms) { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) { try { navigator.vibrate(ms || 18); } catch (e) {} } }
  function confetti() {
    var box = $("confetti"), colors = ["#4a9d7f", "#f2c14e", "#3a7bd5", "#e08b3e", "#ff9fb8"];
    for (var i = 0; i < 30; i++) {
      var el = document.createElement("i");
      el.style.left = Math.random() * 100 + "vw"; el.style.background = colors[i % colors.length]; el.style.animationDelay = Math.random() * 0.4 + "s";
      box.appendChild(el);
      setTimeout(function (n) { return function () { if (n.parentNode) n.parentNode.removeChild(n); }; }(el), 2300);
    }
  }
  var mood = "idle";
  function drawMascot() { $("mascotWrap").innerHTML = mascotSVG(stageIndex(recordDays()), mood); }
  function say(text, m, jump) {
    var b = $("bubble"); b.textContent = text; b.style.animation = "none"; void b.offsetWidth; b.style.animation = "pop .35s ease";
    mood = m || "idle"; drawMascot();
    if (jump) { var w = $("mascotWrap"); w.classList.remove("jump"); void w.offsetWidth; w.classList.add("jump"); setTimeout(function () { w.classList.remove("jump"); }, 700); }
  }
  function idleTalk() {
    var t = today(), h = dayHours(t), s = streak(), p = S().profile, st = stageIndex(recordDays());
    if (p.timer) { say("計測中だよ。終わったら止めてね。", "idle"); return; }
    if (p.motto && Math.random() < 0.25) { say(p.motto, "idle"); return; }
    if (st === 0) { say("……zzz（1件つけると目をさますよ）", "sleepy"); return; }
    if (!isWorkday(t) && h === 0) { say("今日はお休みの日。ゆっくりしてね。", "sleepy"); return; }
    if (h === 0) {
      if (s > 0) say("今日の分をつけると、連続" + (s + 1) + "日目だよ！", "idle");
      else say("まず1件だけ。それで十分だよ。", "sleepy");
    } else if (h >= p.goal) say("今日は" + hLab(h) + "h。ちゃんと残ってるよ。", "proud");
    else say("今日はここまで" + hLab(h) + "h。あと" + hLab(Math.max(0, p.goal - h)) + "hで目標。", "idle");
  }
  function showEvolve(from, to) {
    $("evoStage").innerHTML = '<div class="a">' + mascotSVG(from, "idle") + '</div><div class="flash"></div><div class="b">' + mascotSVG(to, "happy") + "</div>";
    $("evoTitle").textContent = "ログくんが「" + STAGES[to].name + "」に育った！";
    $("evoDesc").textContent = STAGES[to].desc;
    $("evoModal").classList.add("on");
    setTimeout(confetti, 1300); buzz([20, 60, 20, 60, 40]);
  }
  function checkEvolve() {
    var p = S().profile, st = stageIndex(recordDays());
    if (st > (p.seenStage || 0)) { var from = p.seenStage || 0; p.seenStage = st; touchDerived(); commit(); showEvolve(from, st); return true; }
    return false;
  }

  // ===== 描画 =====
  var selectedDate = today();
  function renderHud() {
    var days = recordDays(), st = stageIndex(days), wc = weekCount(weekStart(new Date()));
    $("hudStreak").textContent = streak();
    $("hudWeek").textContent = wc.got + "/" + wc.need;
    $("hudDays").textContent = days;
    $("hudStage").textContent = STAGES[st].name;
  }
  function renderGrowth() {
    var days = recordDays(), st = stageIndex(days), nx = STAGES[st + 1];
    drawMascot();
    $("stName").innerHTML = esc(STAGES[st].name) + "<small>記録" + days + "日目</small>";
    if (nx) {
      var cur = STAGES[st].min, pct = Math.min(100, Math.round((days - cur) / (nx.min - cur) * 100));
      $("gbar").style.width = pct + "%";
      $("gnote").textContent = "次の「" + nx.name + "」まで あと" + (nx.min - days) + "日";
    } else { $("gbar").style.width = "100%"; $("gnote").textContent = "最後のすがたまで育ちました。おめでとう！"; }
  }
  function renderRing() {
    var ds = selectedDate, h = dayHours(ds), goal = S().profile.goal, pct = goal ? Math.min(1, h / goal) : 0, C = 2 * Math.PI * 42;
    $("ringArc").setAttribute("stroke-dashoffset", (C * (1 - pct)).toFixed(1));
    $("ringH").textContent = hLab(h);
    $("ringC").textContent = dayEntries(ds).length + "件";
    $("ringTitle").textContent = (ds === today() ? "今日" : jpDate(ds)) + "の積み上げ";
    $("backToday").classList.toggle("hide", ds === today());
    $("ringNote").textContent = isOff(ds) ? "休みの日です（連続は途切れません）" : h >= goal ? "目標達成。この日の記録はしっかり残っています。" : "目標 " + hLab(goal) + "h まであと " + hLab(goal - h) + "h";
  }
  function entryLine(e, withDate) {
    return '<li><i class="dot' + (kindOf(e) ? " sou" : "") + '"></i><span class="h">' + hLab(e.hours) + 'h</span>' +
      '<button type="button" class="c" data-edit="' + e.id + '">' + (withDate ? shortDate(e.date) + " " : "") + esc(e.cat) +
      '<span class="m">' + esc([e.project, e.client, e.assign].filter(Boolean).join("・")) + (e.memo ? "｜" + esc(e.memo) : "") + "</span></button>" +
      '<button type="button" class="again" data-again="' + e.id + '" aria-label="同じ内容で今日もう一度記録">＋同じ</button>' +
      '<button type="button" class="ed" data-edit="' + e.id + '">直す</button></li>';
  }
  function renderDayList() {
    var ds = selectedDate;
    var rows = dayEntries(ds).sort(function (a, b) { return a.createdAt - b.createdAt; });
    $("dayTitle").textContent = (ds === today() ? "今日" : jpDate(ds)) + "の記録";
    $("dayList").innerHTML = rows.length ? rows.map(function (e) { return entryLine(e); }).join("") :
      '<li><span class="empty">まだ記録がありません。上のボタンから15秒でつけられます。</span></li>';
  }
  function renderWeeks() {
    var m = byDate(), t = today(), ws = weekStart(new Date()), out = [];
    for (var w = 0; w < 12; w++) {
      var start = addDays(ws, -7 * w), cells = [], sum = 0;
      for (var i = 0; i < 7; i++) {
        var day = addDays(start, i), ds = dstr(day), h = m[ds] || 0;
        sum += h;
        var cls = h === 0 ? "" : h < 2 ? "l1" : h < 4 ? "l2" : h < 6 ? "l3" : "l4";
        if (!h && isOff(ds)) cls = "off";
        if (ds === t) cls += " today";
        if (ds > t) cls += " future";
        cells.push('<button type="button" class="day ' + cls + '" data-date="' + ds + '" aria-label="' + jpDate(ds) + '">' + (isOff(ds) && !h ? "休" : day.getDate()) + "</button>");
      }
      var wc = weekCount(start);
      var label = shortDate(dstr(start)) + "〜" + shortDate(dstr(addDays(start, 6))) + (w === 0 ? "<br>（今週）" : "");
      out.push('<div class="wk"><span class="lab">' + label + '</span><span class="days">' + cells.join("") + '</span><span class="meta"><b class="' + (wc.need && wc.got >= wc.need ? "full" : "") + '">平日' + wc.got + "/" + wc.need + "</b>" + hLab(r1(sum)) + "h</span></div>");
    }
    $("weeks").innerHTML = out.join("");
  }
  function renderStats() {
    var tot = allEntries().reduce(function (a, e) { return a + e.hours; }, 0);
    var items = [["連続（営業日）", streak() + "日"], ["最長連続", longestStreak() + "日"], ["記録した日", recordDays() + "日"], ["累計時間", hLab(r1(tot)) + "h"], ["累計件数", allEntries().length + "件"], ["皆勤週", perfectWeeks() + "週"]];
    $("stats").innerHTML = items.map(function (i) { return '<div class="st"><span>' + i[0] + "</span><b>" + i[1] + "</b></div>"; }).join("");
  }
  var BADGES = [
    { id: "first", icon: "🌱", label: "はじめの1件", note: "最初の記録", test: function () { return allEntries().length >= 1; } },
    { id: "s3", icon: "🔥", label: "3日連続", note: "営業日で3日", test: function () { return longestStreak() >= 3; } },
    { id: "s5", icon: "🌟", label: "1週間連続", note: "営業日で5日", test: function () { return longestStreak() >= 5; } },
    { id: "s20", icon: "🏆", label: "1か月連続", note: "営業日で20日", test: function () { return longestStreak() >= 20; } },
    { id: "wk1", icon: "📅", label: "皆勤週", note: "出勤日を全部", test: function () { return perfectWeeks() >= 1; } },
    { id: "wk4", icon: "🗓️", label: "皆勤週×4", note: "皆勤週が4週", test: function () { return perfectWeeks() >= 4; } },
    { id: "d10", icon: "🪴", label: "記録10日", note: "記録した日数", test: function () { return recordDays() >= 10; } },
    { id: "d30", icon: "🌳", label: "記録30日", note: "記録した日数", test: function () { return recordDays() >= 30; } },
    { id: "n100", icon: "📚", label: "100件", note: "記録した件数", test: function () { return allEntries().length >= 100; } },
    { id: "fill", icon: "🩹", label: "抜けを埋めた", note: "過去日に記録", test: function () { return allEntries().some(function (e) { return e.backfill; }); } },
    { id: "share", icon: "🙌", label: "仲間に報告", note: "報告文をコピー", test: function () { return (S().profile.shareCount || 0) >= 1; } },
    { id: "motto", icon: "💬", label: "合言葉を決めた", note: "チームの合言葉", test: function () { return !!S().profile.motto; } }
  ];
  function renderBadges(withToast) {
    var gained = [], p = S().profile;
    $("badges").innerHTML = BADGES.map(function (b) {
      var got = b.test();
      if (got && !p.badges[b.id]) { p.badges[b.id] = Date.now(); gained.push(b.label); }
      return '<div class="bg' + (got ? " got" : "") + '"><em>' + (got ? b.icon : "🔒") + "</em><b>" + b.label + "</b><span>" + b.note + "</span></div>";
    }).join("");
    if (gained.length) { touchDerived(); commit(); }
    if (withToast && gained.length) setTimeout(function () { toast("🎉 バッジ獲得：" + gained.join("、")); }, 900);
  }
  function renderRatio() {
    var mk = today().slice(0, 7), s = 0, c = 0;
    allEntries().forEach(function (e) { if (e.date.slice(0, 7) !== mk) return; if (kindOf(e)) c += e.hours; else s += e.hours; });
    var t = s + c;
    if (!t) { $("ratio").innerHTML = '<div class="s" style="width:100%;background:#f0eae0;color:#8a8378;">今月の記録なし</div>'; $("ratioNote").textContent = ""; return; }
    var sp = Math.round(s / t * 1000) / 10;
    var cp = r1(100 - sp);
    $("ratio").innerHTML = (sp > 0 ? '<div class="s" style="width:' + sp + '%">' + (sp >= 15 ? "作 " + sp + "%" : "") + "</div>" : "") +
      (cp > 0 ? '<div class="c" style="width:' + cp + '%">' + (cp >= 15 ? "創 " + cp + "%" : "") + "</div>" : "");
    $("ratioNote").textContent = "今月の記録 " + hLab(r1(t)) + "h（作 " + hLab(r1(s)) + "h／創 " + hLab(r1(c)) + "h）";
  }
  function renderZukan() {
    var days = recordDays(), cur = stageIndex(days);
    $("zukan").innerHTML = STAGES.map(function (s, i) {
      var got = i <= cur;
      return '<button type="button" class="zk' + (i === cur ? " now" : "") + (got ? "" : " lock") + '" data-stage="' + i + '" style="font:inherit;color:inherit;">' +
        '<div class="pic">' + mascotSVG(i, "idle") + "</div><b>" + (got ? esc(s.name) : "？？？") + '</b><span class="cond">記録した日 ' + s.min + "日〜</span>" +
        "<p>" + (got ? esc(s.desc) : "まだ見ぬすがた。続けると会える。") + "</p>" + (i === cur ? '<span class="tag">いまのすがた</span>' : "") + "</button>";
    }).join("");
  }
  function renderMonths() {
    var set = {}; allEntries().forEach(function (e) { set[e.date.slice(0, 7)] = 1; });
    var months = Object.keys(set).sort().reverse(); if (!months.length) months = [today().slice(0, 7)];
    var cur = $("exportMonth").value;
    $("exportMonth").innerHTML = months.map(function (m) { var p = m.split("-"); return '<option value="' + m + '">' + (+p[0]) + "年" + (+p[1]) + "月</option>"; }).join("");
    if (cur && months.indexOf(cur) !== -1) $("exportMonth").value = cur;
  }
  function renderSettings() {
    var p = S().profile;
    $("nameInput").disabled = !!(account && !demo && !(Cloud.features && Cloud.features.passwordAuth));
    if (document.activeElement !== $("nameInput")) $("nameInput").value = p.name || "";
    if (document.activeElement !== $("goalInput")) $("goalInput").value = p.goal;
    if (document.activeElement !== $("mottoInput")) $("mottoInput").value = p.motto || "";
  }
  function renderAll(withToast) {
    try {
      renderHud(); renderGrowth(); renderRing(); renderDayList(); renderWeeks(); renderStats();
      renderBadges(withToast); renderRatio(); renderZukan(); renderMonths(); renderSettings(); timerTick(); renderSave();
      $("reportBox").value = buildReport();
      renderNudge(); renderInstall(); renderAccount(); $("appVer").textContent = APP_VERSION;
      $("demoBar").classList.toggle("on", demo);
      $("demoBtn").textContent = demo ? "デモ表示を終える" : "デモ表示にする";
    } catch (err) { console.error(err); }
  }

  // ===== タブ =====
  var navBtns = document.querySelectorAll(".nav button");
  function showTab(name) {
    Array.prototype.forEach.call(navBtns, function (x) { x.classList.toggle("on", x.getAttribute("data-tab") === name); });
    Array.prototype.forEach.call(document.querySelectorAll(".tabpane"), function (p) { p.classList.remove("on"); });
    $("tab-" + name).classList.add("on");
    window.scrollTo(0, 0);
    document.body.classList.toggle("wide", name === "admin");
    document.body.classList.toggle("ktab", name === "kinka" || name === "tc");
    if (name === "admin") openAdmin();
    if ((name === "kinka" || name === "tc" || name === "admin") && window.Kinka) window.Kinka.render();
    if (name === "home") { renderSession(); }
  }
  window.LKApp = { showTab: showTab, toast: function (m) { toast(m); } };
  Array.prototype.forEach.call(navBtns, function (b) { b.addEventListener("click", function () { showTab(b.getAttribute("data-tab")); buzz(8); }); });

  // ===== 入力シート =====
  var form = { mode: "add", id: null, projectId: "", pickOpen: false, date: today(), cat: SAKU[0], kind: "作", hours: 1, project: "", client: "社内", assign: "本属", memo: "" };
  function openSheet(mode, entry, date) {
    var p = S().profile;
    var again = mode === "again"; if (again) mode = "add";
    form.mode = mode; form.id = entry && !again ? entry.id : null;
    form.projectId = entry ? entry.projectId || "" : p.last.projectId || "";
    if (again) { form.date = date || today(); form.cat = entry.cat; form.kind = kindOf(entry) ? "創" : "作"; form.hours = entry.hours; form.project = entry.project || ""; form.client = entry.client || "社内"; form.assign = entry.assign || "本属"; form.memo = entry.memo || ""; }
    else if (entry) { form.date = entry.date; form.cat = entry.cat; form.kind = kindOf(entry) ? "創" : "作"; form.hours = entry.hours; form.project = entry.project || ""; form.client = entry.client || "社内"; form.assign = entry.assign || "本属"; form.memo = entry.memo || ""; }
    else { form.date = date || selectedDate; form.cat = (SAKU.indexOf(p.last.cat) !== -1 || SOU.indexOf(p.last.cat) !== -1) ? p.last.cat : SAKU[0]; form.kind = isSou(form.cat) ? "創" : "作"; form.hours = 1; form.project = p.last.project || ""; form.client = p.last.client || "社内"; form.assign = p.last.assign || "本属"; form.memo = ""; }
    $("sheetTitle").textContent = mode === "edit" ? "記録を直す" : mode === "timer" ? "何を計測する？" : mode === "preset" ? "定型ジョブを追加" : "記録を追加";
    $("addBtn").textContent = mode === "edit" ? "この内容で更新する" : mode === "timer" ? "▶ この内容で計測を始める" : mode === "preset" ? "定型ジョブに追加" : "この内容で記録する";
    $("memoBlock").classList.toggle("hide", mode === "preset"); $("presetBlock").classList.toggle("hide", mode !== "preset");
    if (mode === "preset") { $("presetLabel").value = ""; presetLabelAuto = true; }
    $("delBtn").classList.toggle("hide", mode !== "edit");
    $("dateBlock").classList.toggle("hide", mode === "timer" || mode === "preset");
    $("hourBlock").classList.toggle("hide", mode === "timer" || mode === "preset");
    $("dateInput").value = form.date; $("dateInput").max = today();
    $("projInput").value = form.project; $("memoInput").value = form.memo;
    syncPickedProject(); form.pickOpen = registryOn() && !form.project; pickTab = recentProjects().length ? "recent" : "client"; $("pickSearch").value = "";
    renderCats(); renderHourChips(); renderProj(); renderSegs(); renderOff();
    $("backdrop").classList.add("on"); $("sheet").classList.add("on"); $("sheet").setAttribute("aria-hidden", "false");
    $("sheet").scrollTop = 0; document.body.classList.add("locked");
    if (!sheetPushed) { try { history.pushState({ lk: "sheet" }, ""); sheetPushed = true; } catch (e) {} }
    setTimeout(function () { try { $("closeSheet").focus({ preventScroll: true }); } catch (e) {} }, 300);
  }
  var sheetPushed = false;
  function sheetOpen() { return $("sheet").classList.contains("on"); }
  function closeSheet(fromPop) {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    $("backdrop").classList.remove("on"); $("sheet").classList.remove("on"); $("sheet").setAttribute("aria-hidden", "true");
    document.body.classList.remove("locked");
    if (sheetPushed) { sheetPushed = false; if (fromPop !== true) { try { history.back(); } catch (e) {} } }
  }
  window.addEventListener("popstate", function () { if (sheetOpen()) { sheetPushed = false; closeSheet(true); } });
  $("openSheet").addEventListener("click", function () { buzz(); openSheet("add"); });
  $("closeSheet").addEventListener("click", function () { closeSheet(); });
  $("backdrop").addEventListener("click", function () { closeSheet(); });
  function chip(c, cls) { return '<button type="button" class="chip' + cls + (c === form.cat ? " on" : "") + '" data-cat="' + esc(c) + '">' + esc(c) + "</button>"; }
  function renderCats() {
    var sk = SAKU.slice(), so = SOU.slice();
    if (form.cat && sk.indexOf(form.cat) === -1 && so.indexOf(form.cat) === -1) (form.kind === "創" ? so : sk).push(form.cat);   // 今はマスタにない区分の記録を直すとき
    $("catSaku").innerHTML = sk.map(function (c) { return chip(c, ""); }).join(""); $("catSou").innerHTML = so.map(function (c) { return chip(c, " sou"); }).join("");
  }
  function renderHourChips() {
    $("hourChips").innerHTML = HOURS.map(function (h) { return '<button type="button" class="chip h' + (h === form.hours ? " on" : "") + '" data-h="' + h + '">' + h + "h</button>"; }).join("");
    $("hourInput").value = form.hours;
  }
  function projList() {
    var mine = S().profile.projects || [], m = (!demo && real.master && real.master.project) || [];
    if (!m.length) return mine.slice(0, 6);
    return m.concat(mine.filter(function (x) { return m.indexOf(x) === -1; }).slice(0, 3));
  }
  function renderProj() {
    var reg = registryOn();
    $("freeProj").classList.toggle("hide", reg); $("picker").classList.toggle("hide", !reg);
    $("projLbl").setAttribute("for", reg ? "pickSearch" : "projInput");
    if (reg) { renderPicker(); return; }
    var ps = projList();
    $("projChips").innerHTML = ps.map(function (p) { return '<button type="button" class="chip p' + (p === form.project ? " on" : "") + '" data-proj="' + esc(p) + '">' + esc(p) + "</button>"; }).join("");
    $("projChips").style.display = ps.length ? "" : "none";
  }
  function renderSegs() {
    Array.prototype.forEach.call($("segClient").children, function (b) { b.classList.toggle("on", b.getAttribute("data-v") === form.client); });
    Array.prototype.forEach.call($("segAssign").children, function (b) { b.classList.toggle("on", b.getAttribute("data-v") === form.assign); });
  }
  function renderOff() {
    var ds = form.date, wk = isWeekend(ds), off = isOff(ds);
    $("offText").textContent = wk ? "土日です（連続は途切れません）" : off ? "この日は休みです（連続は途切れません）" : "この日は出勤日です";
    $("offBtn").textContent = off ? "出勤日に戻す" : "休みにする";
    $("offBtn").classList.toggle("on", off);
    $("offBtn").style.display = wk ? "none" : "";
  }

  // ===== 案件の選択（登録された案件から選ぶ） =====
  var pickTab = "recent";
  var TYPE_LAB = { client: "客先", internal: "社内", company: "全社" };
  function registryOn() { return !!(!demo && account && Cloud && Cloud.features && Cloud.features.projectRegistry && real.master && (real.master.projects || []).some(function (p) { return p.active !== false; })); }
  function activeProjects() { return ((real.master && real.master.projects) || []).filter(function (p) { return p.active !== false; }); }
  function projByName(n) { var hit = null; ((real.master && real.master.projects) || []).forEach(function (p) { if (p.name === n) hit = p; }); return hit; }
  function syncPickedProject() {
    if (!registryOn() || !form.project) return;
    var p = projByName(form.project);
    if (p) { form.projectId = p.id; if (p.active === false && form.mode === "add") { form.project = ""; form.projectId = ""; } }
    else if (form.mode === "add") { form.project = ""; form.projectId = ""; }
  }
  function recentProjects() {
    var act = {}, cnt = {}, lastUse = {}, since = dstr(addDays(new Date(), -60));
    activeProjects().forEach(function (p) { act[p.name] = p; });
    allEntries().forEach(function (e) { if (!act[e.project] || e.date < since) return; cnt[e.project] = (cnt[e.project] || 0) + 1; lastUse[e.project] = Math.max(lastUse[e.project] || 0, e.createdAt || 0); });
    (S().profile.projects || []).forEach(function (n, i) { if (act[n]) cnt[n] = (cnt[n] || 0) + 0.5 + (8 - i) * 0.01; });
    return Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a] || lastUse[b] - lastUse[a]; }).slice(0, 8).map(function (n) { return act[n]; });
  }
  function pickBtn(p) { return '<button type="button" data-pid="' + esc(p.id) + '"' + (p.name === form.project ? ' class="on"' : "") + ">" + esc(p.name) + "</button>"; }
  function renderPicker() {
    var sel = form.project ? projByName(form.project) : null;
    $("pickSel").className = "picked" + (form.project ? " has" : "");
    $("pickSel").innerHTML = form.project
      ? '<span class="tp ' + (sel ? sel.type : "") + '">' + (sel ? TYPE_LAB[sel.type] : "—") + "</span><span>" + esc(form.project) + '</span><span class="chg">' + (form.pickOpen ? "とじる" : "変更") + "</span>"
      : '<span style="color:var(--sub);font-weight:700;">下から案件を選んでください</span>';
    $("pickBody").classList.toggle("hide", !form.pickOpen);
    if (!form.pickOpen) return;
    Array.prototype.forEach.call($("pickTabs").children, function (b) { b.classList.toggle("on", b.getAttribute("data-t") === pickTab && !$("pickSearch").value.trim()); });
    var q = $("pickSearch").value.trim().toLowerCase(), list, html = "";
    if (q) {
      list = activeProjects().filter(function (p) { return (p.name + " " + (p.client || "") + " " + (p.dept || "")).toLowerCase().indexOf(q) !== -1; });
      html = list.length ? list.map(pickBtn).join("") : '<div class="none">見つかりません。一覧にない案件は、権限者に登録を頼んでください。</div>';
    } else if (pickTab === "recent") {
      list = recentProjects();
      html = list.length ? list.map(pickBtn).join("") : '<div class="none">まだありません。記録すると、よく使う案件がここに並びます。</div>';
    } else if (pickTab === "client") {
      var groups = {};
      activeProjects().filter(function (p) { return p.type === "client"; }).forEach(function (p) { (groups[p.client] = groups[p.client] || []).push(p); });
      var ks = Object.keys(groups).sort();
      html = ks.length ? ks.map(function (k) { return '<div class="pg">' + esc(k) + "</div>" + groups[k].map(pickBtn).join(""); }).join("") : '<div class="none">クライアントの案件はまだありません。</div>';
    } else {
      list = activeProjects().filter(function (p) { return p.type === pickTab; });
      html = list.length ? list.map(pickBtn).join("") : '<div class="none">まだありません。</div>';
    }
    $("pickList").innerHTML = html;
  }
  function flashSeg(id) { var el = $(id); el.style.transition = "box-shadow .2s"; el.style.boxShadow = "0 0 0 3px #b6ddc9"; setTimeout(function () { el.style.boxShadow = ""; }, 700); }
  function chooseProject(p) {
    form.project = p.name; form.projectId = p.id; form.pickOpen = false;
    var cl = p.type === "client" ? "クライアント" : "社内", changed = false;
    if (form.client !== cl) { form.client = cl; changed = true; }
    var pa = S().profile.projAssign || {};
    if (pa[p.name] && pa[p.name] !== form.assign) { form.assign = pa[p.name]; changed = true; }
    renderPicker(); renderSegs(); buzz(8); autoPresetLabel();
    if (changed) { flashSeg("segClient"); flashSeg("segAssign"); }
  }
  $("pickSel").addEventListener("click", function () { form.pickOpen = !form.pickOpen; renderPicker(); if (form.pickOpen) setTimeout(function () { $("pickList").scrollTop = 0; }, 0); });
  $("pickTabs").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (!b) return; pickTab = b.getAttribute("data-t"); $("pickSearch").value = ""; renderPicker(); buzz(6); });
  $("pickSearch").addEventListener("input", renderPicker);
  $("pickList").addEventListener("click", function (e) { var b = e.target.closest("[data-pid]"); if (!b) return; var id = b.getAttribute("data-pid"); activeProjects().forEach(function (p) { if (p.id === id) chooseProject(p); }); });
  function onCat(e) { var b = e.target.closest("[data-cat]"); if (!b) return; form.cat = b.getAttribute("data-cat"); form.kind = b.classList.contains("sou") ? "創" : "作";
    if (form.cat === "クライアント対応" && form.client !== "クライアント") { form.client = "クライアント"; renderSegs(); flashSeg("segClient"); }
    autoPresetLabel(); renderCats(); buzz(8); }
  $("catSaku").addEventListener("click", onCat); $("catSou").addEventListener("click", onCat);
  $("hourChips").addEventListener("click", function (e) { var b = e.target.closest("[data-h]"); if (!b) return; form.hours = parseFloat(b.getAttribute("data-h")); renderHourChips(); buzz(8); });
  $("hourInput").addEventListener("input", function () { var v = parseFloat(this.value); if (v > 0) { form.hours = v; Array.prototype.forEach.call(document.querySelectorAll("#hourChips .chip"), function (c) { c.classList.toggle("on", parseFloat(c.getAttribute("data-h")) === v); }); } });
  function stepHour(d) {
    var v = Math.round(((parseFloat($("hourInput").value) || form.hours || 0) + d) * 4) / 4;
    v = Math.min(24, Math.max(0.25, v)); form.hours = v; renderHourChips(); buzz(8);
  }
  $("hourMinus").addEventListener("click", function () { stepHour(-0.25); });
  $("hourPlus").addEventListener("click", function () { stepHour(0.25); });
  $("projInput").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); $("memoInput").focus(); } });
  $("memoInput").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); this.blur(); } });
  $("projChips").addEventListener("click", function (e) { var b = e.target.closest("[data-proj]"); if (!b) return; form.project = b.getAttribute("data-proj"); $("projInput").value = form.project; renderProj(); buzz(8); });
  $("projInput").addEventListener("input", function () { form.project = this.value.trim(); renderProj(); });
  $("memoInput").addEventListener("input", function () { form.memo = this.value; });
  $("segClient").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b) return; form.client = b.getAttribute("data-v"); renderSegs(); });
  $("segAssign").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b) return; form.assign = b.getAttribute("data-v"); renderSegs(); });
  $("dateInput").addEventListener("change", function () {
    var v = this.value || today();
    if (v > today()) { toast("未来の日付には記録できません"); v = today(); this.value = v; }
    form.date = v; renderOff();
  });
  Array.prototype.forEach.call(document.querySelectorAll("[data-quick]"), function (b) {
    b.addEventListener("click", function () { var n = -parseInt(b.getAttribute("data-quick"), 10); form.date = n === 0 ? today() : prevWorkday(today(), n); $("dateInput").value = form.date; renderOff(); buzz(8); });
  });
  $("offBtn").addEventListener("click", function () {
    var p = S().profile, ds = form.date;
    if (p.offDays[ds]) delete p.offDays[ds]; else p.offDays[ds] = 1;
    touchProfile(); commit(); renderOff(); renderAll(false);
    toast(p.offDays[ds] ? jpDate(ds) + "を休みにしました" : jpDate(ds) + "を出勤日に戻しました");
  });
  function rememberProject(pr) {
    if (!pr) return;
    var p = S().profile, arr = (p.projects || []).filter(function (x) { return x !== pr; });
    arr.unshift(pr); p.projects = arr.slice(0, 8);
  }
  function findEntry(id) {
    var ms = S().months, hit = null;
    Object.keys(ms).forEach(function (k) { ms[k].entries.forEach(function (e, i) { if (e.id === id) hit = { k: k, i: i, e: e }; }); });
    return hit;
  }
  $("addBtn").addEventListener("click", function () {
    var p = S().profile;
    if (form.mode === "preset") { savePresetFromForm(); return; }
    if (!registryOn()) { form.project = $("projInput").value.trim(); form.projectId = ""; }
    form.memo = $("memoInput").value.trim();
    if (registryOn() && !form.project && form.mode !== "timer") { toast("案件を選んでください"); form.pickOpen = true; renderPicker(); $("picker").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    p.last = { cat: form.cat, project: form.project, projectId: form.projectId, client: form.client, assign: form.assign };
    rememberProject(form.project);
    if (form.project) { p.projAssign = p.projAssign || {}; p.projAssign[form.project] = form.assign; var ks = Object.keys(p.projAssign); if (ks.length > 60) delete p.projAssign[ks[0]]; }
    if (form.mode === "timer") {
      p.timer = { start: Date.now(), cat: form.cat, kind: form.kind, project: form.project, projectId: form.projectId, client: form.client, assign: form.assign, memo: form.memo };
      touchProfile(); commit(); closeSheet(); timerTick();
      say("計測を始めたよ。終わったら止めてね！", "idle", true); buzz();
      return;
    }
    var hours = Math.round(parseFloat($("hourInput").value || form.hours) * 4) / 4;
    if (!(hours > 0) || hours > 24) { toast("時間は0.25〜24hで入力してください"); return; }
    if (form.date > today()) { toast("未来の日付には記録できません"); return; }
    var beforeDay = dayHours(form.date) === 0;
    if (form.mode === "edit") {
      var hit = findEntry(form.id); if (!hit) { closeSheet(); return; }
      var e = hit.e;
      S().months[hit.k].entries.splice(hit.i, 1); touchMonth(hit.k);
      var ne = Object.assign({}, e, { date: form.date, cat: form.cat, kind: form.kind, hours: hours, project: form.project, projectId: form.projectId, client: form.client, assign: form.assign, memo: form.memo, updatedAt: Date.now(), _d: 1 });
      var k2 = putEntry(S(), ne); touchMonth(k2);
      touchProfile(); commit(); closeSheet(); selectedDate = form.date; renderAll(true); checkEvolve();
      toast("記録を更新しました"); return;
    }
    var ent = { _d: 1, id: uid(), date: form.date, cat: form.cat, kind: form.kind, hours: hours, project: form.project, projectId: form.projectId, client: form.client, assign: form.assign, memo: form.memo, backfill: form.date !== today(), createdAt: Date.now(), updatedAt: Date.now() };
    var k = putEntry(S(), ent); touchMonth(k); touchProfile(); commit();
    if (!demo && !storeState.persisted) requestPersist();
    closeSheet(); selectedDate = form.date; renderAll(true); buzz([10, 30, 10]);
    toast("記録しました（+" + hLab(hours) + "h、" + (form.date === today() ? "今日" : shortDate(form.date)) + " 計" + hLab(dayHours(form.date)) + "h）");
    if (checkEvolve()) return;
    var h = dayHours(form.date), s = streak(), msg;
    if (form.date !== today()) msg = "抜けてた" + shortDate(form.date) + "を埋めてくれてありがとう！";
    else if (h >= p.goal) { msg = "目標の" + hLab(p.goal) + "h達成！おつかれさま！"; confetti(); }
    else if (beforeDay && s >= 2) msg = "これで連続" + s + "日目！続いてるね！";
    else if (beforeDay) msg = "今日の1件目！これがいちばん大事だよ。";
    else msg = "ちょっとずつ積み上がってるよ。いい調子！";
    say(msg, "happy", true);
    setTimeout(function () { mood = "idle"; drawMascot(); }, 3000);
  });
  $("delBtn").addEventListener("click", function () {
    var hit = findEntry(form.id); if (!hit) return;
    askConfirm("この記録を削除しますか？", hLab(hit.e.hours) + "h ／ " + hit.e.cat, function () {
      S().months[hit.k].entries.splice(hit.i, 1); touchMonth(hit.k);
      if (!demo && hit.e.spId) real.tombs.push({ id: hit.e.id, sp: hit.e.spId });
      touchProfile(); commit();
      closeSheet(); renderAll(false); toast("1件削除しました");
    });
  });
  function onEditClick(e) {
    var a = e.target.closest("[data-again]");
    if (a) { var h0 = findEntry(a.getAttribute("data-again")); if (h0) { buzz(); openSheet("again", h0.e, today()); } return; }
    var b = e.target.closest("[data-edit]"); if (!b) return; var hit = findEntry(b.getAttribute("data-edit")); if (hit) openSheet("edit", hit.e); }
  $("dayList").addEventListener("click", onEditClick);
  $("weeks").addEventListener("click", function (e) {
    var b = e.target.closest("[data-date]"); if (!b) return;
    var ds = b.getAttribute("data-date"); if (ds > today()) { toast("未来の日には記録できません"); return; }
    selectedDate = ds; renderRing(); renderDayList(); $("reportBox").value = buildReport();
    showTab("home"); toast(jpDate(ds) + "を表示しています");
  });

  $("backToday").addEventListener("click", function () { selectedDate = today(); renderRing(); renderDayList(); $("reportBox").value = buildReport(); });

  // ===== タイマー（開始時の区分で記録。日をまたいだら日ごとに分ける） =====
  function timerTick() {
    renderSession();
    var t = S().profile.timer;
    $("timerCancel").classList.toggle("hide", !t);
    if (!t) { $("timerLabel").textContent = ""; $("timerBtn").textContent = "▶ 計測を開始"; $("timerBtn").classList.remove("run"); return; }
    var sec = Math.max(0, Math.floor((Date.now() - t.start) / 1000));
    $("timerLabel").textContent = "計測中 " + pad(Math.floor(sec / 3600)) + ":" + pad(Math.floor(sec % 3600 / 60)) + ":" + pad(sec % 60) + "　" + t.cat + (t.project ? "／" + t.project : "");
    $("timerBtn").textContent = "■ 止めて記録する"; $("timerBtn").classList.add("run");
  }
  $("timerBtn").addEventListener("click", function () {
    var p = S().profile, t = p.timer;
    if (!t) { openSheet("timer"); return; }
    var start = new Date(t.start), end = new Date(), pieces = [], cur = start;
    while (cur < end) {
      var nextMid = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1);
      var segEnd = nextMid < end ? nextMid : end;
      pieces.push({ date: dstr(cur), h: (segEnd - cur) / 3600000 });
      cur = segEnd;
    }
    var total = pieces.reduce(function (a, x) { return a + x.h; }, 0);
    var made = 0, beforeToday = dayHours(today()) === 0;
    pieces.forEach(function (x) {
      var h = Math.round(x.h * 4) / 4;
      if (pieces.length === 1 && h < 0.25) h = 0.25;
      if (h <= 0) return;
      var k = putEntry(S(), { _d: 1, id: uid(), date: x.date, cat: t.cat, kind: t.kind || (isSou(t.cat) ? "創" : "作"), hours: h, project: t.project, projectId: t.projectId || "", client: t.client, assign: t.assign, memo: t.memo || "", backfill: false, src: "timer", createdAt: Date.now(), updatedAt: Date.now() });
      touchMonth(k); made++;
    });
    p.timer = null; touchProfile(); commit(); selectedDate = today(); renderAll(true);
    toast("計測を記録しました（" + hLab(Math.max(0.25, Math.round(total * 4) / 4)) + "h" + (made > 1 ? "、" + made + "日に分けて記録" : "") + "）");
    if (!checkEvolve()) say(beforeToday ? "今日の1件目！計測おつかれさま。" : "計測おつかれさま！", "happy", true);
  });
  setInterval(timerTick, 1000);
  $("timerCancel").addEventListener("click", function () {
    askConfirm("計測を取り消しますか？", "この計測は記録されません。", function () {
      S().profile.timer = null; touchProfile(); commit(); timerTick(); toast("計測を取り消しました"); idleTalk();
    });
  });

  // ===== 報告 =====
  function buildReport() {
    var ds = selectedDate, rows = dayEntries(ds).sort(function (a, b) { return a.createdAt - b.createdAt; }), p = S().profile, lines = [];
    lines.push("【" + shortDate(ds) + "（" + WD[toDate(ds).getDay()] + "）のジョブログ】" + (p.name ? " " + p.name : ""));
    if (!rows.length) lines.push("この日の記録はまだありません。");
    else {
      lines.push("記録 " + hLab(dayHours(ds)) + "h／" + rows.length + "件");
      rows.forEach(function (e) { lines.push("・" + (e.project ? e.project + "：" : "") + e.cat + " " + hLab(e.hours) + "h" + (e.memo ? "（" + e.memo + "）" : "")); });
    }
    var wc = weekCount(weekStart(new Date()));
    lines.push("連続 " + streak() + "営業日／今週 " + wc.got + "/" + wc.need + "日／ログくん「" + STAGES[stageIndex(recordDays())].name + "」");
    return lines.join("\n");
  }
  function copyText(text, ok, onDone) {
    function done() { toast(ok); if (onDone) onDone(); }
    function fallback() {
      var ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      var okk = false; try { okk = document.execCommand("copy"); } catch (e) {}
      document.body.removeChild(ta);
      if (okk) done(); else toast("コピーできませんでした。文字を長押しして選んでください");
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
  }
  $("reportCopy").addEventListener("click", function () {
    copyText($("reportBox").value || buildReport(), "コピーしました。チャットに貼って送れます", function () {
      S().profile.shareCount = (S().profile.shareCount || 0) + 1; touchDerived(); commit(); renderBadges(true);
    });
  });
  if (navigator.share) {
    $("reportShare").classList.remove("hide");
    $("reportShare").addEventListener("click", function () {
      navigator.share({ text: $("reportBox").value || buildReport() }).then(function () {
        S().profile.shareCount = (S().profile.shareCount || 0) + 1; touchDerived(); commit(); renderBadges(true);
      }, function () {});
    });
  }
  $("mottoInput").addEventListener("change", function () { S().profile.motto = this.value.trim(); touchProfile(); commit(); renderBadges(true); toast("合言葉を保存しました"); });
  $("nameInput").addEventListener("change", function () {
    var nm = this.value.trim();
    if (account && !demo && Cloud.auth.updateName) {
      if (!nm) { this.value = account.name; return; }
      Cloud.auth.updateName(nm).then(function (acc) { account = acc; real.profile.name = acc.name; Cloud.hello(acc).catch(function () {}); renderAll(false); toast("なまえを変えました"); }, function () { toast("変えられませんでした（通信を確認してください）"); });
      return;
    }
    S().profile.name = nm; touchProfile(); commit(); $("reportBox").value = buildReport(); toast("なまえを保存しました"); });
  $("goalInput").addEventListener("change", function () { var g = Math.min(16, Math.max(1, parseFloat(this.value) || 6)); S().profile.goal = g; this.value = g; touchProfile(); commit(); renderRing(); });

  // ===== 書き出し =====
  function exportRows(mk) {
    var p = S().profile, rows = [["日付", "登録者名", "案件名", "社内/クライアント", "本属/兼務", "業務区分", "作/創", "時間", "作業内容"]];
    allEntries().filter(function (e) { return e.date.slice(0, 7) === mk; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt; })
      .forEach(function (e) { rows.push([e.date.replace(/-/g, "/"), p.name || "未設定", e.project || "", e.client || "", e.assign || "", e.cat, kindOf(e) ? "創" : "作", hLab(e.hours), e.memo || ""]); });
    return rows;
  }
  function toCsv(rows) { return rows.map(function (r) { return r.map(function (v) { var s = v == null ? "" : String(v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(","); }).join("\r\n"); }
  function saveFile(name, data, mime, okMsg, onDone) {
    var blob = new Blob([data], { type: mime });
    function viaLink() {
      try {
        var url = URL.createObjectURL(blob), a = document.createElement("a");
        a.href = url; a.download = name; a.rel = "noopener"; a.style.display = "none";
        document.body.appendChild(a); a.click();
        setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 4000);
        toast(okMsg); if (onDone) onDone();
      } catch (e) { toast("保存できませんでした。コピーをお使いください"); }
    }
    // iPhone/iPad は共有シートから「ファイルに保存」できる形が確実
    if (isIOS() && navigator.canShare && typeof File === "function") {
      var file;
      try { file = new File([blob], name, { type: mime }); } catch (e) { file = null; }
      if (file && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: name }).then(function () { toast(okMsg); if (onDone) onDone(); }, function (e) {
          if (e && e.name === "AbortError") return;
          viaLink();
        });
        return;
      }
    }
    viaLink();
  }
  $("csvBtn").addEventListener("click", function () {
    var mk = $("exportMonth").value, rows = exportRows(mk);
    if (rows.length < 2) { toast("その月の記録がありません"); return; }
    saveFile("joblog_" + mk + ".csv", "﻿" + toCsv(rows), "text/csv", (rows.length - 1) + "件を保存しました");
  });
  $("copyBtn").addEventListener("click", function () {
    var rows = exportRows($("exportMonth").value);
    if (rows.length < 2) { toast("その月の記録がありません"); return; }
    copyText(rows.map(function (r) { return r.map(function (v) { return String(v).replace(/[\t\n]/g, " "); }).join("\t"); }).join("\n"), (rows.length - 1) + "件をコピーしました。表計算に貼れます");
  });
  function backupText() { return JSON.stringify({ app: "logkun", v: 3, exportedAt: new Date().toISOString(), profile: S().profile, months: S().months }); }
  function markBackup() { if (demo) return; S().profile.lastBackupAt = Date.now(); touchDerived(); commit(); renderNudge(); }
  $("bkSave").addEventListener("click", function () { if (!allEntries().length) { toast("まだ記録がありません"); return; } saveFile("logkun_backup_" + today() + ".json", backupText(), "application/json", "バックアップを保存しました", markBackup); });
  $("bkCopy").addEventListener("click", function () { copyText(backupText(), "バックアップをコピーしました。メモやメールに貼って保管してください", markBackup); });
  $("bkImportBtn").addEventListener("click", function () { $("bkFile").click(); });
  $("bkPasteBtn").addEventListener("click", function () { $("pasteBox").classList.toggle("hide"); });
  $("bkFile").addEventListener("change", function () {
    var f = this.files && this.files[0]; if (!f) return;
    var rd = new FileReader(); rd.onload = function () { importText(String(rd.result)); }; rd.readAsText(f); this.value = "";
  });
  $("pasteDo").addEventListener("click", function () { importText($("pasteArea").value); });
  function importText(txt) {
    var o; try { o = JSON.parse(txt); } catch (e) { toast("読み込めませんでした（形式が違います）"); return; }
    if (!o || !o.profile || !o.months) { toast("ログくんのバックアップではないようです"); return; }
    var n = 0; Object.keys(o.months).forEach(function (k) { n += ((o.months[k] || {}).entries || []).length; });
    if (!demo && account) {
      askConfirm("バックアップを読み込みますか？", n + "件の記録を、いまの記録に追加します（同じ記録は上書き）。クラウドにも送ります。", function () {
        var st = normalize(o), cur = {};
        realEntries().forEach(function (e) { cur[e.id] = e; });
        Object.keys(st.months).forEach(function (k) {
          st.months[k].entries.forEach(function (e) {
            var old = cur[e.id], ne = Object.assign({}, e, { _d: 1, spId: old ? old.spId : null, updatedAt: Date.now() });
            if (old) { var h = findEntry(e.id); if (h) real.months[h.k].entries.splice(h.i, 1); }
            putEntry(real, ne);
          });
        });
        Object.keys(st.profile.offDays || {}).forEach(function (d) { real.profile.offDays[d] = 1; });
        touchProfile(); commit(); selectedDate = today(); renderAll(false); $("pasteBox").classList.add("hide"); toast("読み込みました（" + n + "件）");
      });
      return;
    }
    askConfirm("バックアップを読み込みますか？", n + "件の記録で、いまの記録を置き換えます。", function () {
      var st = normalize(o), now = Date.now();
      st.profile.updatedAt = now; Object.keys(st.months).forEach(function (k) { st.months[k].updatedAt = now; });
      if (demo) demoStore = st; else real = st;
      commit(); selectedDate = today(); renderAll(false); $("pasteBox").classList.add("hide"); toast("読み込みました（" + n + "件）");
    });
  }
  // ===== 確認ダイアログ =====
  var cfCb = null;
  function askConfirm(title, text, cb) { $("cfTitle").textContent = title; $("cfText").textContent = text; cfCb = cb; $("confirmModal").classList.add("on"); }
  $("cfNo").addEventListener("click", function () { $("confirmModal").classList.remove("on"); cfCb = null; });
  $("cfYes").addEventListener("click", function () { $("confirmModal").classList.remove("on"); var c = cfCb; cfCb = null; if (c) c(); });
  $("evoClose").addEventListener("click", function () { $("evoModal").classList.remove("on"); say("見て！「" + STAGES[stageIndex(recordDays())].name + "」になったよ！", "proud", true); });
  $("zukan").addEventListener("click", function (e) {
    var b = e.target.closest("[data-stage]"); if (!b) return;
    var i = +b.getAttribute("data-stage"), cur = stageIndex(recordDays());
    if (i > cur) { toast("記録した日が" + STAGES[i].min + "日になると会えます"); return; }
    $("viewPic").innerHTML = mascotSVG(i, "happy"); $("viewTitle").textContent = STAGES[i].name; $("viewDesc").textContent = STAGES[i].desc + "（記録した日 " + STAGES[i].min + "日〜）";
    $("viewModal").classList.add("on");
  });
  $("viewClose").addEventListener("click", function () { $("viewModal").classList.remove("on"); });
  $("resetBtn").addEventListener("click", function () {
    askConfirm(demo ? "デモの記録をリセットしますか？" : "全データを削除しますか？", demo ? "サンプルデータを最初の状態に戻します。" : account ? "あなたの記録を、この端末と SharePoint からすべて削除します。元に戻せません。先にバックアップをおすすめします。" : "この端末の記録をすべて削除します。元に戻せません。先にバックアップをおすすめします。", function () {
      if (demo) { demoStore = seedDemo(); }
      else {
        var keepName = real.profile.name, tombs = real.tombs.slice(), sp = real.profileSp, master = real.master;
        realEntries().forEach(function (e) { if (e.spId) tombs.push({ id: e.id, sp: e.spId }); });
        real = blankStore(); real.profile.name = keepName; real.profile.updatedAt = Date.now();
        real.tombs = tombs; real.profileSp = sp; real.master = master; real.pDirty = true;
      }
      commit(); selectedDate = today(); renderAll(false); say("またゼロからやっていこう！", "idle", true); toast(demo ? "デモを最初に戻しました" : "すべて削除しました");
    });
  });

  // ===== デモ（本番の記録とは完全に別。保存しない） =====
  function seedDemo() {
    var st = blankStore(), projs = ["A社 春キャンペーン", "B社 店頭POP", "社内 定例", "C社 周年企画"], d = new Date(), got = 0, guard = 0, offMade = false;
    st.profile.name = "デモ ユーザー"; st.profile.projects = projs.slice(); st.profile.motto = "まず1件、それでいい";
    var all = SAKU.concat(SOU);
    while (got < 29 && guard < 120) {
      d = addDays(d, -1); guard++;
      var ds = dstr(d); if (isWeekend(ds)) continue;
      if (got === 21 && !offMade) { st.profile.offDays[ds] = 1; offMade = true; continue; }
      var n = 2 + (got % 3);
      for (var j = 0; j < n; j++) {
        var pr = projs[(got + j) % projs.length];
        putEntry(st, { id: "d" + got + "_" + j, date: ds, cat: all[(got * 3 + j) % all.length], hours: [0.5, 1, 1.5, 2, 0.75][(got + j) % 5], project: pr, client: pr.indexOf("社内") === 0 ? "社内" : "クライアント", assign: j === 2 ? "兼務" : "本属", memo: "", backfill: false, createdAt: d.getTime() + j * 1000, updatedAt: d.getTime() });
      }
      got++;
    }
    st.profile.seenStage = stageIndex(29);
    return st;
  }
  function enterDemo() { demoStore = seedDemo(); demo = true; selectedDate = today(); showTab("home"); renderAll(false); say("デモだよ。今日の分をつけると、次のすがたに育つよ！", "proud", true); }
  function exitDemo() { demo = false; demoStore = null; selectedDate = today(); if (cloudOn() && !account) showGate(); if (location.hash === "#demo") { try { history.replaceState(null, "", location.pathname); } catch (e) {} } renderAll(false); idleTalk(); toast("自分の記録に戻りました"); }
  $("demoBtn").addEventListener("click", function () { if (demo) exitDemo(); else enterDemo(); });
  $("exitDemo").addEventListener("click", exitDemo);

  // ===== バックアップのおすすめ =====
  function renderNudge() {
    var p = S().profile, now = Date.now(), DAY = 86400000;
    var show = !demo && recordDays() >= 5 && (!p.lastBackupAt || now - p.lastBackupAt > 14 * DAY) && (!p.nudgeAt || now - p.nudgeAt > 3 * DAY);
    $("backupNudge").classList.toggle("hide", !show);
  }
  $("nudgeGo").addEventListener("click", function () { showTab("more"); setTimeout(function () { $("bkSave").scrollIntoView({ behavior: "smooth", block: "center" }); }, 50); });
  $("nudgeLater").addEventListener("click", function () { S().profile.nudgeAt = Date.now(); touchDerived(); commit(); renderNudge(); });

  // ===== ホーム画面に追加 =====
  var deferredPrompt = null;
  function renderInstall() {
    var p = real.profile, card = $("installCard");
    var snoozed = p.installDismissed && Date.now() - p.installDismissed < 7 * 86400000;
    if (isStandalone() || snoozed || demo) { card.classList.add("hide"); return; }
    if (deferredPrompt) {
      card.classList.remove("hide"); $("installBtn").classList.remove("hide"); $("iosSteps").classList.add("hide");
      $("installText").textContent = "アプリのように1タップで開けて、オフラインでも使えます。";
    } else if (isIOS()) {
      card.classList.remove("hide"); $("installBtn").classList.add("hide"); $("iosSteps").classList.remove("hide");
      $("installText").textContent = /CriOS|FxiOS|EdgiOS/.test(navigator.userAgent)
        ? "アプリのように開けて、記録も消えにくくなります。（Safari以外のブラウザでは、メニューから「ホーム画面に追加」を選んでください）"
        : "アプリのように開けて、記録も消えにくくなります。Safariで次の手順をどうぞ。";
    } else card.classList.add("hide");
  }
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferredPrompt = e; renderInstall(); });
  window.addEventListener("appinstalled", function () { deferredPrompt = null; renderInstall(); toast("ホーム画面に追加しました！"); });
  $("installBtn").addEventListener("click", function () {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(function () { deferredPrompt = null; renderInstall(); }, function () {});
  });
  $("installDismiss").addEventListener("click", function () { real.profile.installDismissed = Date.now(); touchDerived(); commit(); renderInstall(); });

  // ===== オフライン対応・更新 =====
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").then(function (reg) {
        if (!reg) return;
        function offer(w) { if (!w) return; $("updateBar").classList.remove("hide"); $("updateBtn").onclick = function () { w.postMessage("skipWaiting"); }; }
        if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
        reg.addEventListener("updatefound", function () {
          var w = reg.installing; if (!w) return;
          w.addEventListener("statechange", function () { if (w.state === "installed" && navigator.serviceWorker.controller) offer(w); });
        });
        document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") { try { reg.update(); } catch (e) {} } });
      }, function () {});
      var reloaded = false;
      navigator.serviceWorker.addEventListener("controllerchange", function () { if (reloaded) return; reloaded = true; location.reload(); });
    });
  }

  // ===== アプリに戻ってきたとき（日付の切り替わり・他タブでの変更） =====
  var lastDay = today();
  function onResume() {
    var t = today();
    if (t !== lastDay) { if (selectedDate === lastDay) selectedDate = t; lastDay = t; renderAll(false); idleTalk(); }
    else timerTick();
    scheduleSync(800);
    checkFinish();
  }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") onResume(); });
  window.addEventListener("focus", onResume);
  setInterval(function () { if (today() !== lastDay) onResume(); }, 60000);
  window.addEventListener("storage", function (e) {
    if (e.key === BKEY) { renderSession(); checkFinish(); return; }
    if (e.key !== storeKey() || demo || !e.newValue) return;
    try { var o = JSON.parse(e.newValue); if (o && o.profile && o.months) { real = normalize(o); renderAll(false); } } catch (err) {}
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if ($("confirmModal").classList.contains("on")) { $("cfNo").click(); return; }
    if ($("projModal").classList.contains("on")) { $("pmCancel").click(); return; }
    if ($("presetModal").classList.contains("on")) { $("prClose").click(); return; }
    if ($("qSheet").classList.contains("on")) { closeQuick(); return; }
    if ($("bulkModal").classList.contains("on")) { $("bkCancel").click(); return; }
    if ($("viewModal").classList.contains("on")) { $("viewClose").click(); return; }
    if ($("evoModal").classList.contains("on")) { $("evoClose").click(); return; }
    if (sheetOpen()) closeSheet();
  });
  // モーダルの外側タップで閉じる（確認と成長演出は除く）
  $("viewModal").addEventListener("click", function (e) { if (e.target === this) $("viewClose").click(); });

  // ===== Microsoft 365 との同期 =====
  // 記録はまず端末に保存し、つながっているときに SharePoint へ送る（電波がなくても記録できる）
  var sync = { busy: false, again: false, state: "idle", at: 0, msg: "" };
  var syncT = null;
  function realEntries() { var out = []; Object.keys(real.months).forEach(function (k) { (real.months[k].entries || []).forEach(function (e) { out.push(e); }); }); return out; }
  function findReal(id) { var hit = null; Object.keys(real.months).forEach(function (k) { real.months[k].entries.forEach(function (e, i) { if (e.id === id) hit = { k: k, i: i, e: e }; }); }); return hit; }
  function applyMaster() {
    var m = real && real.master;
    SAKU = m && m.saku && m.saku.length ? m.saku.slice() : DEFAULT_SAKU.slice();
    SOU = m && m.sou && m.sou.length ? m.sou.slice() : DEFAULT_SOU.slice();
  }
  function pendingCount() {
    if (!cloudOn() || !account) return 0;
    var n = real.tombs.length + (real.pDirty ? 1 : 0);
    realEntries().forEach(function (e) { if (e._d) n++; });
    return n;
  }
  function scheduleSync(ms) {
    if (!cloudOn() || !account || demo) return;
    clearTimeout(syncT); syncT = setTimeout(syncNow, ms == null ? 1500 : ms);
  }
  function setSync(st, msg) { sync.state = st; sync.msg = msg || ""; renderSave(); renderAccount(); }
  function seq(arr, fn) { return arr.reduce(function (p, x) { return p.then(function () { return fn(x); }); }, Promise.resolve()); }
  function canon(o) {
    if (Array.isArray(o)) return "[" + o.map(canon).join(",") + "]";
    if (o && typeof o === "object") return "{" + Object.keys(o).sort().map(function (k) { return JSON.stringify(k) + ":" + canon(o[k]); }).join(",") + "}";
    return JSON.stringify(o === undefined ? null : o);
  }
  var DEVICE_ONLY = ["installDismissed", "nudgeAt", "name"];
  function profileData(p) { var d = {}; Object.keys(blankProfile()).forEach(function (k) { if (DEVICE_ONLY.indexOf(k) === -1 && p[k] !== undefined) d[k] = p[k]; }); return d; }

  function pushTombs() {
    return seq(real.tombs.slice(), function (t) {
      return (t.sp ? Cloud.deleteEntry(t.sp) : Promise.resolve()).then(function () { real.tombs = real.tombs.filter(function (x) { return x !== t; }); });
    });
  }
  function pushEntries(me) {
    return seq(realEntries().filter(function (e) { return e._d; }), function (e) {
      var stamp = e.updatedAt;
      function create() { return Cloud.createEntry(e, me).then(function (id) { return id; }); }
      var p = e.spId
        ? Cloud.updateEntry(e.spId, e, me).then(function () { return e.spId; }, function (er) { if (er.code === "not_found") return create(); throw er; })
        : create();
      return p.then(function (spId) {
        var cur = findReal(e.id);
        if (!cur) { real.tombs.push({ id: e.id, sp: spId }); return; }   // 送っている間に消された
        cur.e.spId = spId;
        if (cur.e.updatedAt === stamp) delete cur.e._d;               // 送っている間に直されたら、もう一度送る
        saveLocal();
      });
    });
  }
  function mergeEntries(remote) {
    var rById = {}, tomb = {}, out = [], seen = {};
    remote.forEach(function (r) { rById[r.id] = r; });
    real.tombs.forEach(function (t) { tomb[t.id] = 1; });
    realEntries().forEach(function (e) {
      if (e._d) { out.push(e); seen[e.id] = 1; return; }
      var r = rById[e.id];
      if (r) { out.push(Object.assign({}, r, { createdAt: e.createdAt || r.createdAt })); seen[e.id] = 1; }
      else if (!e.spId) { e._d = 1; out.push(e); seen[e.id] = 1; }
      // spId があるのにクラウドにない → 別の端末で削除された
    });
    remote.forEach(function (r) { if (!seen[r.id] && !tomb[r.id]) { out.push(r); seen[r.id] = 1; } });
    real.months = {};
    out.forEach(function (e) { putEntry(real, e); });
  }
  function syncProfile(me) {
    return Cloud.getProfile(me).then(function (r) {
      var L = real.profile, R = r && r.data;
      if (r) real.profileSp = r.spId;
      if (R) {
        if ((R.updatedAt || 0) > (L.updatedAt || 0)) {
          ["offDays", "goal", "motto", "last", "projects", "projAssign", "presets", "quickUnit", "timer", "updatedAt"].forEach(function (k) { if (R[k] !== undefined) L[k] = R[k]; });
        }
        L.badges = Object.assign({}, R.badges || {}, L.badges || {});
        L.seenStage = Math.max(L.seenStage || 0, R.seenStage || 0);
        L.shareCount = Math.max(L.shareCount || 0, R.shareCount || 0);
        L.lastBackupAt = Math.max(L.lastBackupAt || 0, R.lastBackupAt || 0);
      }
      var data = profileData(L);
      if (R && !real.pDirty && canon(data) === canon(profileData(Object.assign(blankProfile(), R)))) return null;
      return Cloud.saveProfile(real.profileSp, me, data).then(function (id) { real.profileSp = id; real.pDirty = false; });
    });
  }
  function syncNow() {
    if (!cloudOn() || !account || demo) return Promise.resolve();
    if (sync.busy) { sync.again = true; return Promise.resolve(); }
    clearTimeout(syncT);
    sync.busy = true; setSync("syncing");
    var me = account;
    return pushTombs()
      .then(function () { return pushEntries(me); })
      .then(function () { return Cloud.myEntries(me); })
      .then(function (remote) { if (account === me) mergeEntries(remote); })
      .then(function () { return syncProfile(me); })
      .then(function () { return Cloud.getMaster(); })
      .then(function (m) { if (account !== me) return; real.master = m; applyMaster(); sync.at = Date.now(); saveLocal(); setSync("ok"); if (!demo) renderAll(false); },
        function (e) {
          if (account !== me) return;
          saveLocal();
          var c = e && e.code;
          setSync(c === "offline" || !navigator.onLine ? "offline" : c === "interaction_required" ? "auth" : c === "lists_missing" ? "setup" : c === "forbidden" ? "forbidden" : "error", e && e.message);
        })
      .then(function () { sync.busy = false; if (sync.again) { sync.again = false; scheduleSync(300); } });
  }
  function hm(t) { var d = new Date(t); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function renderCloudSave(pill, det) {
    var n = pendingCount(), st = sync.state;
    if (st === "syncing") { pill.className = "savepill"; pill.textContent = "☁ 同期中…"; }
    else if (st === "offline") { pill.className = "savepill local"; pill.textContent = n ? "📱 未送信 " + n + "件" : "📱 オフライン"; }
    else if (st === "auth") { pill.className = "savepill err"; pill.textContent = "⚠ 再サインインが必要"; }
    else if (st === "setup" || st === "forbidden" || st === "error") { pill.className = "savepill err"; pill.textContent = "⚠ 同期できません"; }
    else if (n) { pill.className = "savepill"; pill.textContent = "☁ 送信待ち " + n + "件"; }
    else if (st === "ok") { pill.className = "savepill"; pill.textContent = "☁ 同期済み"; }
    else { pill.className = "savepill local"; pill.textContent = "☁ 接続中…"; }
    var msg = (pwMode() ? "記録はチーム用のクラウドに保存され、" : "記録は会社の Microsoft 365（SharePoint）に保存され、") + "スマホでもPCでも同じ記録を使えます。電波がないときはこの端末に一時保存し、つながったら自動で送ります。";
    if (sync.at) msg += "\n最終同期 " + hm(sync.at);
    if (st === "auth") msg += "\nサインインの有効期限が切れました。「もう一度サインインする」を押してください。";
    else if (st === "setup") msg += "\nSharePoint の準備ができていません。管理者に連絡してください。（" + sync.msg + "）";
    else if (st === "forbidden") msg += pwMode() ? "\n保存する権限がありません（" + sync.msg + "）" : "\nSharePoint に書き込む権限がありません。管理者に連絡してください。";
    else if (st === "error") msg += "\n同期でエラーが起きました：" + sync.msg;
    det.textContent = msg; det.style.whiteSpace = "pre-line";
    var lb = real.profile.lastBackupAt;
    $("lastBackup").textContent = lb ? "最後のバックアップ：" + jpDate(dstr(new Date(lb))) : "";
  }
  function renderAccount() {
    var on = cloudOn();
    $("acctCard").classList.toggle("hide", !on || !account);
    $("navAdmin").classList.toggle("hide", !(on && account && Cloud.isAdmin(account.email)));
    if (!on || !account) return;
    var n = pendingCount();
    $("acctInfo").textContent = account.name + "\n" + account.email + "\n" + (n ? "まだ送っていない変更：" + n + "件" : "すべて送信済み");
    $("reauthBtn").classList.toggle("hide", sync.state !== "auth");
    $("aboutText").textContent = pwMode()
      ? "記録はチーム用のクラウド（Google Firebase）に保存され、PCでもスマホでも同じ記録を使えます。あなたの記録を見られるのは、あなたと権限者だけです。アクセス解析・広告はありません。"
      : "記録は会社の Microsoft 365（SharePoint）に保存されます。あなたの記録を見られるのは、あなたとマスタ管理者だけです。アクセス解析・広告はありません。";
    var f = Cloud.features || {};
    $("projAdminCard").classList.toggle("hide", !f.projectRegistry);
    $("adminSlotsCard").classList.toggle("hide", !f.passwordAuth);
    $("rulesCard").classList.toggle("hide", !f.passwordAuth);
    $("setupCard").classList.toggle("hide", !f.setupLists);
    $("mProjRow").classList.toggle("hide", !!f.projectRegistry);
    $("mTitle").textContent = f.projectRegistry ? "業務区分を配る" : "業務区分・案件名を配る";
    $("signOutBtn").textContent = pwMode() ? "ログアウト" : "サインアウト";
    $("reauthBtn").textContent = pwMode() ? "もう一度ログインする" : "もう一度サインインする";
  }
  $("savePill").addEventListener("click", function () { if (account && !demo) { syncNow(); toast("同期しています"); } });
  $("syncNowBtn").addEventListener("click", function () { syncNow().then(function () { toast(sync.state === "ok" ? "同期しました" : "同期できませんでした"); }); });
  $("reauthBtn").addEventListener("click", function () { Cloud.auth.reauth(); });
  $("signOutBtn").addEventListener("click", function () {
    var n = pendingCount(), w = pwMode() ? "ログアウト" : "サインアウト";
    askConfirm(w + "しますか？", n ? "まだ送っていない変更が" + n + "件あります。" + w + "すると失われます。電波のある場所で同期してからがおすすめです。" : "この端末に残っている記録のコピーは消えます（クラウドには残ります）。", function () {
      try { localStorage.removeItem(storeKey()); } catch (e) {}
      Cloud.auth.signOut();
    });
  });
  window.addEventListener("online", function () { scheduleSync(500); });
  setInterval(function () { if (document.visibilityState === "visible") scheduleSync(0); }, 5 * 60000);

  // ===== サインイン画面 =====
  function pwMode() { return !!(Cloud && Cloud.features && Cloud.features.passwordAuth); }
  var gateMode = "login";
  function showGate(msg, busy) {
    if (demo) return;
    $("gatePic").innerHTML = mascotSVG(5, "happy");
    $("gate").classList.remove("hide");
    var pw = pwMode();
    $("signInBtn").classList.toggle("hide", pw); $("pwForm").classList.toggle("hide", pw ? !!busy : true);
    $("gateMsg").textContent = msg || (pw ? "会社のメールアドレスでログインします。はじめての人は「はじめて使う（登録）」から。" : "会社の Microsoft アカウント（メールアドレスとパスワード）でサインインしてください。");
    $("signInBtn").disabled = !!busy;
    if (pw) renderGateForm();
  }
  function renderGateForm() {
    var su = gateMode === "signup", d = Cloud.domain ? Cloud.domain() : "";
    Array.prototype.forEach.call($("gateMode").children, function (b) { b.classList.toggle("on", b.getAttribute("data-m") === gateMode); });
    $("gNameRow").classList.toggle("hide", !su);
    $("pwGo").textContent = su ? "登録してはじめる" : "ログイン";
    $("pwReset").classList.toggle("hide", su);
    $("gPassNote").textContent = su ? "（8文字以上で決めてください）" : "";
    $("gPass").setAttribute("autocomplete", su ? "new-password" : "current-password");
    $("gDomain").classList.toggle("hide", !d); $("gDomain").textContent = "@" + d;
    $("gEmail").setAttribute("type", d ? "text" : "email"); $("gEmail").placeholder = d ? "yamada.hanako" : "yamada@example.co.jp";
  }
  function gateEmail() {
    var v = $("gEmail").value.trim().toLowerCase(), d = Cloud.domain ? Cloud.domain() : "";
    if (d) v = v.split("@")[0] + "@" + d;
    return v;
  }
  $("gateMode").addEventListener("click", function (e) { var b = e.target.closest("[data-m]"); if (!b) return; gateMode = b.getAttribute("data-m"); $("gErr").textContent = ""; renderGateForm(); });
  $("gEye").addEventListener("click", function () { var i = $("gPass"); i.type = i.type === "password" ? "text" : "password"; });
  $("pwForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var email = gateEmail(), pw = $("gPass").value, nm = $("gName").value.trim(), su = gateMode === "signup";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { $("gErr").textContent = "メールアドレスを入れてください"; return; }
    if (!pw) { $("gErr").textContent = "パスワードを入れてください"; return; }
    if (su && !nm) { $("gErr").textContent = "なまえを入れてください"; $("gName").focus(); return; }
    $("gErr").textContent = ""; $("pwGo").disabled = true; $("pwGo").textContent = su ? "登録しています…" : "ログインしています…";
    (su ? Cloud.auth.signUp(email, pw, nm) : Cloud.auth.signInPassword(email, pw)).then(function (acc) {
      $("gPass").value = "";
      if (su) toast("登録しました。ようこそ、" + acc.name + "さん！");
      onSignedIn(acc);
    }, function (e) { $("gErr").textContent = (e && e.message) || "うまくいきませんでした"; }).then(function () { $("pwGo").disabled = false; renderGateForm(); });
  });
  $("pwReset").addEventListener("click", function () {
    var email = gateEmail();
    if (!/@/.test(email) || email.charAt(0) === "@") { $("gErr").textContent = "メールアドレスを入れてから押してください"; return; }
    Cloud.auth.resetPassword(email).then(function () { $("gErr").textContent = ""; toast(email + " にパスワード再設定のメールを送りました"); }, function (e) { $("gErr").textContent = (e && e.message) || "送れませんでした"; });
  });
  function hideGate() { $("gate").classList.add("hide"); }
  $("signInBtn").addEventListener("click", function () {
    $("signInBtn").disabled = true; $("gateMsg").textContent = "サインイン画面へ移動しています…";
    Cloud.auth.signIn().catch(function (e) { showGate("サインインできませんでした：" + ((e && e.message) || "")); });
  });
  $("gateDemo").addEventListener("click", function () { hideGate(); enterDemo(); });
  function startCloud() {
    if (!demo) showGate("サインインを確認しています…", true);
    Cloud.auth.init().then(function (acc) {
      if (!acc) { if (!demo) showGate(); else pendingGate = true; return; }
      onSignedIn(acc);
    }, function (e) { showGate((e && e.message) || "サインインの準備ができませんでした"); });
  }
  var pendingGate = false;
  function onSignedIn(acc) {
    account = acc;
    loadLocal();
    real.profile.name = acc.name;
    hideGate();
    if (!demo) { selectedDate = today(); renderAll(false); idleTalk(); }
    if (Cloud.hello) Cloud.hello(acc).catch(function () {});
    syncNow().then(function () { if (!demo) { checkEvolve(); maybeMigrateAnon(); checkFinish(); } });
  }
  // サインイン前にこの端末で記録していた分を、アカウントに引き継ぐ
  function maybeMigrateAnon() {
    var anon = readStore(LKEY);
    if (!anon) return;
    var list = []; Object.keys(anon.months).forEach(function (k) { anon.months[k].entries.forEach(function (e) { list.push(e); }); });
    if (!list.length) return;
    askConfirm("この端末の記録を引き継ぎますか？", "サインインする前にこの端末で記録した " + list.length + "件 を、" + account.email + " の記録として SharePoint に送ります。", function () {
      var have = {}; realEntries().forEach(function (e) { have[e.id] = 1; });
      list.forEach(function (e) { if (have[e.id]) return; var ne = Object.assign({}, e, { _d: 1 }); delete ne.spId; putEntry(real, ne); });
      Object.keys(anon.profile.offDays || {}).forEach(function (d) { real.profile.offDays[d] = 1; });
      real.profile.badges = Object.assign({}, anon.profile.badges || {}, real.profile.badges || {});
      try { localStorage.removeItem(LKEY); } catch (e) {}
      touchProfile(); commit(); renderAll(false); syncNow(); toast(list.length + "件を引き継ぎました");
    });
  }

  // ===== マスタ（管理者） =====
  var admData = null;
  function openAdmin() {
    var sel = $("admMonth"), cur = sel.value, d = new Date(), opts = [];
    for (var i = 0; i < 13; i++) { var x = new Date(d.getFullYear(), d.getMonth() - i, 1), k = x.getFullYear() + "-" + pad(x.getMonth() + 1); opts.push('<option value="' + k + '">' + x.getFullYear() + "年" + (x.getMonth() + 1) + "月</option>"); }
    sel.innerHTML = opts.join(""); if (cur) sel.value = cur;
    if (document.activeElement && /^m(Saku|Sou|Proj)$/.test(document.activeElement.id)) return;
    $("mSaku").value = SAKU.join("\n"); $("mSou").value = SOU.join("\n");
    $("mProj").value = ((real.master && real.master.project) || []).join("\n");
    if (Cloud.features && Cloud.features.passwordAuth) {
      renderAdminSlots();
      $("rulesNote").textContent = (Cloud.domain() ? "@" + Cloud.domain() + " の人だけが使える" : "⚠ ドメインが未設定のため、だれでも登録できてしまう") + "ルールを作ります。Firebase コンソールの「Firestore Database → ルール」に貼り付けて「公開」してください。";
    }
    renderProjAdmin();
  }
  function tbl(id, head, rows) {
    $(id).innerHTML = "<thead><tr>" + head.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      (rows.length ? rows.map(function (r) { return "<tr>" + r.map(function (v, i) { return '<td' + (v && v.cls ? ' class="' + v.cls + '"' : "") + ">" + esc(v && v.v !== undefined ? v.v : v) + "</td>"; }).join("") + "</tr>"; }).join("")
        : '<tr><td colspan="' + head.length + '">記録がありません</td></tr>') + "</tbody>";
  }
  function renderAdmin(list, mk, users) {
    var mem = {}, proj = {}, cats = {}, tot = 0, sou = 0;
    (users || []).forEach(function (u) { var k = String(u.email || "").toLowerCase(); if (k) mem[k] = { name: u.name || k, days: {}, h: 0, saku: 0, sou: 0, n: 0 }; });
    list.forEach(function (e) {
      var key = e.userEmail || "(不明)";
      var m = mem[key] || (mem[key] = { name: e.userName || key, days: {}, h: 0, saku: 0, sou: 0, n: 0 });
      m.days[e.date] = 1; m.h += e.hours; m.n++; if (kindOf(e)) { m.sou += e.hours; sou += e.hours; } else m.saku += e.hours;
      var pk = e.project || "（案件名なし）", p = proj[pk] || (proj[pk] = { h: 0, n: 0, who: {} }); p.h += e.hours; p.n++; p.who[key] = 1;
      var ck = e.cat, cc = cats[ck] || (cats[ck] = { h: 0, kind: kindOf(e) ? "創" : "作" }); cc.h += e.hours;
      tot += e.hours;
    });
    var people = Object.keys(mem).filter(function (k) { return mem[k].n > 0; }).length + "/" + Object.keys(mem).length;
    $("admStats").innerHTML = [["記録した人", people + "人"], ["合計", hLab(r1(tot)) + "h"], ["件数", list.length + "件"], ["作", hLab(r1(tot - sou)) + "h"], ["創", hLab(r1(sou)) + "h"], ["創の割合", tot ? r1(sou / tot * 100) + "%" : "-"]]
      .map(function (i) { return '<div class="st"><span>' + i[0] + "</span><b>" + i[1] + "</b></div>"; }).join("");
    tbl("admMembers", ["名前", "記録日数", "合計h", "作h", "創h", "件数"], Object.keys(mem).map(function (k) { return mem[k]; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; })
      .map(function (m) { var dd = Object.keys(m.days).length; return [m.name, dd ? dd : { v: 0, cls: "zero" }, hLab(r1(m.h)), hLab(r1(m.saku)), hLab(r1(m.sou)), m.n]; }));
    tbl("admProjects", ["案件名", "合計h", "人数", "件数"], Object.keys(proj).sort(function (a, b) { return proj[b].h - proj[a].h; })
      .map(function (k) { return [k, hLab(r1(proj[k].h)), Object.keys(proj[k].who).length, proj[k].n]; }));
    tbl("admCats", ["業務区分", "作/創", "合計h", "割合"], Object.keys(cats).sort(function (a, b) { return cats[b].h - cats[a].h; })
      .map(function (k) { return [k, cats[k].kind, hLab(r1(cats[k].h)), tot ? r1(cats[k].h / tot * 100) + "%" : "-"]; }));
    $("admResult").classList.remove("hide");
    $("admStatus").textContent = mk.replace("-", "年") + "月の記録 " + list.length + "件（" + hm(Date.now()) + " 時点）";
  }
  function admRows() {
    var rows = [["日付", "登録者名", "案件名", "社内/クライアント", "本属/兼務", "業務区分", "作/創", "時間", "作業内容"]];
    admData.list.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.userName < b.userName ? -1 : a.userName > b.userName ? 1 : a.createdAt - b.createdAt); })
      .forEach(function (e) { rows.push([e.date.replace(/-/g, "/"), e.userName || e.userEmail, e.project || "", e.client || "", e.assign || "", e.cat, kindOf(e) ? "創" : "作", hLab(e.hours), e.memo || ""]); });
    return rows;
  }
  $("admLoad").addEventListener("click", function () {
    var mk = $("admMonth").value, btn = this;
    btn.disabled = true; $("admStatus").textContent = "読み込んでいます…";
    Promise.all([Cloud.monthEntries(mk), Cloud.listUsers ? Cloud.listUsers().catch(function () { return []; }) : Promise.resolve([])]).then(function (r) { admData = { mk: mk, list: r[0], users: r[1] }; renderAdmin(r[0], mk, r[1]); }, function (e) {
      $("admStatus").textContent = "読み込めませんでした：" + ((e && e.message) || "");
    }).then(function () { btn.disabled = false; });
  });
  $("admCsv").addEventListener("click", function () {
    if (!admData || !admData.list.length) { toast("記録がありません"); return; }
    var rows = admRows(); saveFile("joblog_all_" + admData.mk + ".csv", "﻿" + toCsv(rows), "text/csv", (rows.length - 1) + "件を保存しました");
  });
  $("admCopy").addEventListener("click", function () {
    if (!admData || !admData.list.length) { toast("記録がありません"); return; }
    var rows = admRows();
    copyText(rows.map(function (r) { return r.map(function (v) { return String(v).replace(/[\t\n]/g, " "); }).join("\t"); }).join("\n"), (rows.length - 1) + "件をコピーしました。表計算に貼れます");
  });
  function lines(id) { var seen = {}; return $(id).value.split(/\r?\n/).map(function (s) { return s.trim().slice(0, 60); }).filter(function (s) { if (!s || seen[s]) return false; seen[s] = 1; return true; }); }
  $("mSave").addEventListener("click", function () {
    var m = { saku: lines("mSaku"), sou: lines("mSou"), project: lines("mProj") };
    if (!m.saku.length || !m.sou.length) { toast("作・創の業務区分は1つ以上入れてください"); return; }
    var both = m.saku.filter(function (x) { return m.sou.indexOf(x) !== -1; });
    if (both.length) { toast("作と創の両方に「" + both[0] + "」があります"); return; }
    askConfirm("全員に配りますか？", "作 " + m.saku.length + "個・創 " + m.sou.length + "個・案件 " + m.project.length + "個 を、全員の入力画面の選択肢にします。", function () {
      $("mSave").disabled = true; $("mStatus").textContent = "保存しています…";
      Cloud.saveMaster(m).then(function () { return Cloud.getMaster(); }).then(function (mm) {
        real.master = mm; applyMaster(); saveLocal(); openAdmin();
        $("mStatus").textContent = "保存しました。各メンバーの画面には、次に同期したときに反映されます。"; toast("マスタを保存しました");
      }, function (e) { $("mStatus").textContent = "保存できませんでした：" + ((e && e.message) || ""); }).then(function () { $("mSave").disabled = false; });
    });
  });
  $("admCheck").addEventListener("click", function () {
    $("setupStatus").textContent = "確認しています…";
    Cloud.check().then(function () { $("setupStatus").textContent = "OK：SharePoint に3つのリストが見つかりました。"; },
      function (e) { $("setupStatus").textContent = "NG：" + ((e && e.message) || "") + (e && e.code === "lists_missing" ? "\n「リストを作成」を押してください。" : ""); });
  });
  $("admSetup").addEventListener("click", function () {
    askConfirm("リストを作成しますか？", Cloud.siteUrl() + " に、LogkunEntries・LogkunProfiles・LogkunMaster を作ります（すでにあるものはそのまま）。", function () {
      $("setupStatus").textContent = "作成しています…";
      Cloud.createLists().then(function (made) {
        return Cloud.getMaster().then(function (m) {
          if (m.saku.length || m.sou.length) return made;
          return Cloud.saveMaster({ saku: DEFAULT_SAKU, sou: DEFAULT_SOU, project: [] }).then(function () { return made; });
        });
      }).then(function (made) {
        $("setupStatus").textContent = (made.length ? "作成しました：" + made.join("、") : "リストはすでにあります。") + "\n次に、手順書のとおりリストの権限を設定してください。";
        syncNow();
      }, function (e) { $("setupStatus").textContent = "作成できませんでした：" + ((e && e.message) || ""); });
    });
  });



  // ===== 案件管理（権限者） =====
  var paType = "", pmEdit = null, pmType = "client";
  function allProjects() { return (real.master && real.master.projects) || []; }
  function fmtD(t) { if (!t) return ""; var d = new Date(+t); return d.getFullYear() + "/" + pad(d.getMonth() + 1) + "/" + pad(d.getDate()); }
  function renderProjAdmin() {
    if (!(Cloud && Cloud.features && Cloud.features.projectRegistry)) return;
    var q = $("paSearch").value.trim().toLowerCase();
    var list = allProjects().filter(function (p) { return (!paType || p.type === paType) && (!q || (p.name + " " + (p.client || "")).toLowerCase().indexOf(q) !== -1); })
      .slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    var act = allProjects().filter(function (p) { return p.active !== false; }).length;
    $("paCount").textContent = "登録 " + allProjects().length + "件（使用中 " + act + "件）" + (q || paType ? "／表示 " + list.length + "件" : "");
    $("paTable").innerHTML = "<thead><tr><th>案件名</th><th>種類</th><th>作成者</th><th>登録日</th><th>最終更新者</th><th>操作</th></tr></thead><tbody>" +
      (list.length ? list.map(function (p) {
        var off = p.active === false;
        return '<tr class="' + (off ? "off" : "") + '"><td>' + esc(p.name) + (off ? "（停止中）" : "") + "</td><td>" + TYPE_LAB[p.type] + "</td><td>" + esc(p.createdBy || "") + "</td><td>" + fmtD(p.createdAt) + "</td><td>" + esc(p.updatedBy || "") +
          '</td><td class="act"><button type="button" data-pe="' + esc(p.id) + '">編集</button><button type="button" data-pt="' + esc(p.id) + '">' + (off ? "再開" : "停止") + '</button><button type="button" class="del" data-pd="' + esc(p.id) + '">削除</button></td></tr>';
      }).join("") : '<tr><td colspan="6">' + (allProjects().length ? "条件に合う案件がありません" : "まだ案件がありません。「＋ 案件登録」か「まとめて登録」から追加してください") + "</td></tr>") + "</tbody>";
  }
  $("paSearch").addEventListener("input", renderProjAdmin);
  $("paType").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b) return; paType = b.getAttribute("data-v"); Array.prototype.forEach.call(this.children, function (x) { x.classList.toggle("on", x === b); }); renderProjAdmin(); });
  function refreshMaster() { return Cloud.getMaster().then(function (m) { real.master = m; applyMaster(); saveLocal(); renderProjAdmin(); }); }
  function pmPreview() {
    var t = $("pmTitleIn").value.trim();
    $("pmPreview").textContent = t || pmType !== "client" ? Cloud.composeName({ type: pmType, client: $("pmClient").value, dept: $("pmDept").value, title: t || "（案件名）" }) : "—";
  }
  function openProjModal(p) {
    pmEdit = p || null; pmType = p ? p.type : "client";
    $("pmHead").textContent = p ? "案件を編集" : "案件登録"; $("pmSave").textContent = p ? "更新" : "登録";
    $("pmClient").value = p ? p.client || "" : ""; $("pmDept").value = p ? p.dept || "" : ""; $("pmTitleIn").value = p ? p.title || "" : "";
    var cl = {}; allProjects().forEach(function (x) { if (x.client) cl[x.client] = 1; });
    $("pmClients").innerHTML = Object.keys(cl).sort().map(function (k) { return '<option value="' + esc(k) + '">'; }).join("");
    renderPmType(); $("projModal").classList.add("on");
    setTimeout(function () { try { (pmType === "client" ? $("pmClient") : $("pmTitleIn")).focus(); } catch (e) {} }, 100);
  }
  function renderPmType() {
    Array.prototype.forEach.call($("pmType").children, function (b) { b.classList.toggle("on", b.getAttribute("data-v") === pmType); });
    $("pmClientRow").classList.toggle("hide", pmType !== "client");
    $("pmTitleLbl").firstChild.textContent = pmType === "client" ? "案件名" : "固定案件名";
    pmPreview();
  }
  $("pmType").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b) return; pmType = b.getAttribute("data-v"); renderPmType(); });
  ["pmClient", "pmDept", "pmTitleIn"].forEach(function (id) { $(id).addEventListener("input", pmPreview); });
  $("pmNew").addEventListener("click", function () { openProjModal(null); });
  $("pmCancel").addEventListener("click", function () { $("projModal").classList.remove("on"); });
  $("pmSave").addEventListener("click", function () {
    var t = $("pmTitleIn").value.trim().replace(/_+$/, ""), cl = $("pmClient").value.trim().replace(/[【】]/g, ""), dp = $("pmDept").value.trim().replace(/_+$/, "");
    if (pmType === "client" && !cl) { toast("クライアント・取引先を入れてください"); $("pmClient").focus(); return; }
    if (!t) { toast("案件名を入れてください"); $("pmTitleIn").focus(); return; }
    var p = Object.assign({}, pmEdit || {}, { type: pmType, client: pmType === "client" ? cl : "", dept: pmType === "client" ? dp : "", title: t });
    p.name = Cloud.composeName(p);
    var dup = allProjects().some(function (x) { return x.name === p.name && (!pmEdit || x.id !== pmEdit.id); });
    if (dup) { toast("同じ名前の案件がもうあります"); return; }
    var btn = $("pmSave"); btn.disabled = true;
    Cloud.saveProject(p, account).then(function () { return refreshMaster(); }).then(function () {
      $("projModal").classList.remove("on"); toast((pmEdit ? "更新しました：" : "登録しました：") + p.name);
      if (pmEdit && pmEdit.name !== p.name) toast("更新しました。これまでの記録は元の名前のまま残ります");
    }, function (e) { toast("保存できませんでした：" + ((e && e.message) || "")); }).then(function () { btn.disabled = false; });
  });
  $("paTable").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    var id = b.getAttribute("data-pe") || b.getAttribute("data-pt") || b.getAttribute("data-pd"), p = null;
    allProjects().forEach(function (x) { if (x.id === id) p = x; });
    if (!p) return;
    if (b.hasAttribute("data-pe")) { openProjModal(p); return; }
    if (b.hasAttribute("data-pt")) {
      var on = p.active === false;
      Cloud.saveProject(Object.assign({}, p, { active: on }), account).then(refreshMaster).then(function () { toast(on ? "使えるようにしました" : "停止しました（入力画面に出なくなります）"); }, function (er) { toast("できませんでした：" + er.message); });
      return;
    }
    var used = 0; if (admData) admData.list.forEach(function (x) { if (x.project === p.name) used++; });
    askConfirm("案件を削除しますか？", p.name + "\n入力画面から消えます。これまでの記録は案件名つきのまま残ります。しばらく使わないだけなら「停止」がおすすめです。", function () {
      Cloud.deleteProject(p.id).then(refreshMaster).then(function () { toast("削除しました"); }, function (er) { toast("削除できませんでした：" + er.message); });
    });
  });
  // まとめて登録
  function bulkParse() {
    var have = {}, seen = {}, ok = [], ng = [], dup = 0;
    allProjects().forEach(function (p) { have[p.name] = 1; });
    $("bkText").value.split(/\r?\n/).map(function (s) { return s.replace(/\t.*$/, "").trim(); }).filter(Boolean).forEach(function (s) {
      var p = Cloud.parseName(s);
      if (!p) { ng.push(s); return; }
      p.name = s;
      if (have[s] || seen[s]) { dup++; return; }
      seen[s] = 1; ok.push(p);
    });
    return { ok: ok, ng: ng, dup: dup };
  }
  function bulkShow() {
    var r = bulkParse();
    $("bkPreview").textContent = "登録 " + r.ok.length + "件" + (r.dup ? "／すでにある " + r.dup + "件" : "") + (r.ng.length ? "／形が違う " + r.ng.length + "件（例：" + r.ng[0] + "）" : "");
  }
  $("pmBulk").addEventListener("click", function () { $("bkText").value = ""; bulkShow(); $("bulkModal").classList.add("on"); });
  $("bkText").addEventListener("input", bulkShow);
  $("bkCancel").addEventListener("click", function () { $("bulkModal").classList.remove("on"); });
  $("bkGo").addEventListener("click", function () {
    var r = bulkParse(); if (!r.ok.length) { toast("登録できる行がありません"); return; }
    var btn = this, done = 0; btn.disabled = true;
    seq(r.ok, function (p) { return Cloud.saveProject(p, account).then(function () { done++; $("bkPreview").textContent = "登録しています… " + done + "/" + r.ok.length; }); })
      .then(refreshMaster).then(function () { $("bulkModal").classList.remove("on"); toast(done + "件を登録しました"); }, function (e) { toast(done + "件まで登録しました（" + ((e && e.message) || "") + "）"); refreshMaster(); })
      .then(function () { btn.disabled = false; });
  });
  // Firestore ルール
  function rulesText() {
    var d = Cloud.domain(), ad = Cloud.admins();
    var dm = d ? "request.auth.token.email.lower().matches('.*@" + d.replace(/[.*+?^${}()|[\]\\]/g, function (ch) { return ch === "." ? "[.]" : "\\\\" + ch; }) + "$')" : "true";
    return [
      "rules_version = '2';",
      "// ログくん用ルール（" + (d ? "@" + d : "ドメイン未設定") + "・オーナー " + Cloud.owners().join(", ") + "）",
      "service cloud.firestore {",
      "  match /databases/{database}/documents {",
      "    function member() { return request.auth != null && " + dm + "; }",
      "    function owner() { return member() && request.auth.token.email.lower() in [" + Cloud.owners().map(function (a) { return "'" + a + "'"; }).join(", ") + "]; }",
      "    function admin() { return owner() || (member() && exists(/databases/$(database)/documents/settings/admins) && request.auth.token.email.lower() in get(/databases/$(database)/documents/settings/admins).data.emails); }",
      "    function okEntry() { let d = request.resource.data; return d.uid == request.auth.uid && d.hours is number && d.hours > 0 && d.hours <= 24 && d.date is string && d.date.size() == 10; }",
      "    match /entries/{id} {",
      "      allow read: if admin() || (member() && resource.data.uid == request.auth.uid);",
      "      allow create: if member() && okEntry();",
      "      allow update: if member() && resource.data.uid == request.auth.uid && okEntry();",
      "      allow delete: if member() && resource.data.uid == request.auth.uid;",
      "    }",
      "    match /profiles/{uid} { allow read: if member() && (request.auth.uid == uid || admin()); allow write: if member() && request.auth.uid == uid; }",
      "    match /users/{uid} { allow read: if admin() || (member() && request.auth.uid == uid); allow write: if member() && request.auth.uid == uid; }",
      "    match /projects/{id} { allow read: if member(); allow write: if admin(); }",
      "    match /master/{doc} { allow read: if member(); allow write: if admin(); }",
      "    match /settings/{doc} { allow read: if member(); allow write: if owner(); }",
      "  }",
      "}"
    ].join("\n");
  }
  function renderAdminSlots() {
    var own = Cloud.owners(), ex = Cloud.extraAdmins(), me = account ? account.email : "", canEdit = Cloud.isOwner(me), d = Cloud.domain();
    function you(a) { return a && a === me ? "（あなた）" : ""; }
    var html = '<div class="slot"><span class="no">1 オーナー</span><span class="em' + (own[0] ? "" : " empty") + '">' + esc(own[0] || "未設定（config.js）") + you(own[0]) + "</span></div>";
    if (own.length > 1) html += '<div class="slot"><span class="no">固定</span><span class="em">' + esc(own.slice(1).join("、")) + "</span></div>";
    [0, 1].forEach(function (i) {
      var v = ex[i] || "";
      html += '<div class="slot"><span class="no">' + (i + 2) + " 枠目</span>" + (canEdit
        ? '<div class="mailrow"><input type="text" id="adSlot' + i + '" value="' + esc(d ? v.split("@")[0] : v) + '" placeholder="未設定" autocapitalize="off" spellcheck="false" aria-label="権限者' + (i + 2) + '"><span' + (d ? "" : ' class="hide"') + ">@" + esc(d) + "</span></div>"
        : '<span class="em' + (v ? "" : " empty") + '">' + esc(v || "未設定") + you(v) + "</span>") + "</div>";
    });
    if (canEdit) html += '<button class="mini" type="button" id="adSave" style="width:100%;margin-top:8px;">権限者を保存</button>';
    $("adminSlots").innerHTML = html;
    $("adminNote").textContent = canEdit ? "空欄にすると、その枠の権限がなくなります。保存すると、その人の画面に次に開いたときから「マスタ」が出ます。" : "2・3枠目の変更はオーナー（1枠目）に頼んでください。";
  }
  $("adminSlots").addEventListener("click", function (e) {
    if (!e.target.closest("#adSave")) return;
    var d = Cloud.domain(), list = [], bad = "";
    [0, 1].forEach(function (i) {
      var v = $("adSlot" + i).value.trim().toLowerCase(); if (!v) return;
      if (d) v = v.split("@")[0] + "@" + d;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) bad = v;
      if (list.indexOf(v) === -1 && Cloud.owners().indexOf(v) === -1) list.push(v);
    });
    if (bad) { toast("メールアドレスの形が正しくありません：" + bad); return; }
    var btn = $("adSave"); btn.disabled = true;
    Cloud.saveAdmins(list).then(function () { renderAdminSlots(); renderAccount(); toast("権限者を保存しました"); }, function (er) { toast("保存できませんでした：" + ((er && er.message) || "")); btn.disabled = false; });
  });
  $("rulesCopy").addEventListener("click", function () { copyText(rulesText(), "ルールをコピーしました。Firebase コンソールに貼り付けてください"); });
  $("fbCheck").addEventListener("click", function () {
    $("fbStatus").textContent = "確認しています…";
    Promise.all([Cloud.getMaster(), Cloud.listUsers()]).then(function (r) {
      var m = r[0], seed = !m.saku.length ? Cloud.saveMaster({ saku: DEFAULT_SAKU, sou: DEFAULT_SOU }) : Promise.resolve();
      return seed.then(function () {
        $("fbStatus").textContent = "OK：つながっています。\n登録メンバー " + r[1].length + "人／案件 " + m.projects.length + "件" + (!m.saku.length ? "\n業務区分の初期値（12区分）を入れました。" : "");
        return refreshMaster();
      });
    }, function (e) { $("fbStatus").textContent = "NG：" + ((e && e.message) || "") + "\nルールを公開したか、自分が権限者に入っているか確認してください。"; });
  });


  // ===== キンカくんとの連動（同じサイトの localStorage で受け渡し） =====
  var BKEY = "kinka-bridge", wantJobs = false;
  function bridge() { try { return JSON.parse(localStorage.getItem(BKEY) || "{}") || {}; } catch (e) { return {}; } }
  function setBridge(b) { try { localStorage.setItem(BKEY, JSON.stringify(b)); } catch (e) {} }
  function hms(ms) { var s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 3600) + ":" + pad(Math.floor(s % 3600 / 60)) + ":" + pad(s % 60); }
  function minLab(m) { return pad(Math.floor(m / 60) % 24) + ":" + pad(m % 60); }
  function renderSession() {
    var b = bridge(), s = b.session, on = !!(s && s.start && s.date === today() && !demo);
    $("sessCard").classList.toggle("hide", !on);
    if (!on) return;
    $("sessTime").textContent = hms(Date.now() - s.start);
    $("sessSub").textContent = "勤務中・ログくん計測中（キンカくんで出勤 " + (s.inMin != null ? minLab(s.inMin) : "") + "）";
  }
  function ready() { return !demo && (!cloudOn() || !!account); }
  function checkFinish() {
    if (!ready()) return;
    var b = bridge(), f = b.finish;
    if (f && !f.done && !$("qSheet").classList.contains("on")) { showTab("home"); openQuick({ date: f.date, workMin: f.workMin, inMin: f.inMin, outMin: f.outMin, from: "kinka" }); wantJobs = false; return; }
    if (wantJobs) { wantJobs = false; showTab("home"); openQuick({}); }
  }

  window.addEventListener("kinka:session", function () { renderSession(); });
  window.addEventListener("kinka:finish", function () { renderSession(); if (!ready()) { toast("先にログインしてください"); return; } checkFinish(); });
  window.addEventListener("kinka:jobs", function () { if (!ready()) return; showTab("home"); openQuick({}); });
  $("sessKinka").addEventListener("click", function () { showTab("kinka"); });

  // ===== 定型ジョブ（1タップで時間を足す） =====
  var Q = null, presetLabelAuto = true, presetReturn = false;
  function presetsOf() { return (S().profile.presets || []).slice(0, 10); }
  function shortProj(n) {
    n = String(n || ""); var m;
    if ((m = n.match(/^【([^】]+)】_?(.*)$/))) { var parts = m[2].split("_").filter(Boolean); return m[1] + (parts.length ? " " + parts[parts.length - 1] : ""); }
    if ((m = n.match(/^(?:『社内』|≪全社≫)_?(.*)$/))) return m[1];
    return n;
  }
  function shortCat(c) { return String(c || "").replace("会議・MTG", "MTG").replace(/（(.+)）/, "・$1").replace("データ集計・分析・考察・思考", "分析・考察"); }
  function autoLabelFor(project, cat) {
    var l = project ? shortProj(project) : shortCat(cat);
    if (/^会議・MTG/.test(cat || "") && project && l.indexOf("MTG") === -1) l = "MTG " + l;
    return l.slice(0, 16);
  }
  function autoPresetLabel() {
    if (form.mode !== "preset" || !presetLabelAuto) return;
    var proj = registryOn() ? form.project : $("projInput").value.trim();
    $("presetLabel").value = autoLabelFor(proj, form.cat);
  }
  $("presetLabel").addEventListener("input", function () { presetLabelAuto = !this.value.trim(); });
  $("projInput").addEventListener("input", autoPresetLabel);
  function savePresetFromForm() {
    var p = S().profile, proj = registryOn() ? form.project : $("projInput").value.trim();
    if (registryOn() && !proj) { toast("案件を選んでください"); form.pickOpen = true; renderPicker(); return; }
    var label = $("presetLabel").value.trim() || autoLabelFor(proj, form.cat);
    p.presets = presetsOf();
    if (p.presets.length >= 10) { toast("定型ジョブは10個までです"); return; }
    p.presets.push({ id: uid(), label: label, project: proj, projectId: registryOn() ? form.projectId : "", cat: form.cat, kind: form.kind, client: form.client, assign: form.assign });
    touchProfile(); commit(); closeSheet(); toast("定型ジョブに追加しました：" + label);
    if (presetReturn) setTimeout(openPresets, 320);
    if (Q) renderQuick();
  }
  function suggestPresets() {
    var since = dstr(addDays(new Date(), -90)), have = {}, cnt = {}, last = {};
    presetsOf().forEach(function (x) { have[x.project + "\u0001" + x.cat] = 1; });
    var act = null; if (registryOn()) { act = {}; activeProjects().forEach(function (x) { act[x.name] = x; }); }
    allEntries().forEach(function (e) {
      if (e.date < since || !e.cat) return;
      if (act && e.project && !act[e.project]) return;
      var k = (e.project || "") + "\u0001" + e.cat; if (have[k]) return;
      cnt[k] = (cnt[k] || 0) + e.hours;
      if (!last[k] || (e.createdAt || 0) > (last[k].createdAt || 0)) last[k] = e;
    });
    return Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }).map(function (k) {
      var e = last[k], pj = act && e.project ? act[e.project] : null;
      return { id: uid(), label: autoLabelFor(e.project, e.cat), project: e.project || "", projectId: pj ? pj.id : (e.projectId || ""), cat: e.cat, kind: kindOf(e) ? "創" : "作", client: e.client || "社内", assign: e.assign || "本属" };
    });
  }
  function addSuggested(max) {
    var p = S().profile, s = suggestPresets(); p.presets = presetsOf();
    var room = Math.min(max || 10, 10 - p.presets.length), add = s.slice(0, Math.max(0, room));
    if (!add.length) return 0;
    p.presets = p.presets.concat(add); touchProfile(); commit(); return add.length;
  }
  // --- 入力シート
  function openQuick(opt) {
    if (!ready()) return;
    if (sheetOpen()) closeSheet();
    var p = S().profile, date = opt.date || (selectedDate <= today() ? selectedDate : today());
    var existing = dayHours(date);
    Q = { date: date, from: opt.from || "", workH: opt.workMin != null ? Math.round(opt.workMin / 60 * 4) / 4 : null, inMin: opt.inMin, outMin: opt.outMin, existing: existing, hours: {} };
    if (!presetsOf().length) {
      var n = addSuggested(8);
      if (n) toast("よく使う組み合わせから定型ジョブを" + n + "個作りました（編集できます）");
    }
    $("qTitle").textContent = (date === today() ? "今日" : jpDate(date)) + "のジョブを入力";
    $("qSub").textContent = Q.workH != null
      ? "キンカくん：出勤 " + minLab(Q.inMin) + "〜退勤 " + minLab(Q.outMin) + (existing ? "／この日はすでに " + hLab(existing) + "h 記録済み" : "")
      : (existing ? "この日はすでに " + hLab(existing) + "h 記録済みです" : "タップした回数だけ時間を記録します");
    renderQuick();
    $("qBackdrop").classList.add("on"); $("qSheet").classList.add("on"); $("qSheet").setAttribute("aria-hidden", "false"); $("qSheet").scrollTop = 0;
    document.body.classList.add("locked");
    if (!presetsOf().length) setTimeout(function () { presetReturn = true; openPresets(); }, 350);
    say(Q.from ? "おつかれさま！今日やったことをタップしてね。" : "タップした分だけ記録するよ。", "happy", true);
  }
  function closeQuick() { $("qBackdrop").classList.remove("on"); $("qSheet").classList.remove("on"); $("qSheet").setAttribute("aria-hidden", "true"); document.body.classList.remove("locked"); }
  function qTotal() { var t = 0; Object.keys(Q.hours).forEach(function (k) { t += Q.hours[k]; }); return Math.round(t * 100) / 100; }
  function qTarget() { return Q.workH != null ? Math.max(0, Q.workH - Q.existing) : Math.max(0, S().profile.goal - Q.existing); }
  function renderQuick() {
    if (!Q) return;
    var unit = +S().profile.quickUnit || 1, tot = qTotal(), tg = qTarget(), left = Math.round((tg - tot) * 100) / 100;
    $("qWork").textContent = Q.workH != null ? hLab(Q.workH) + "h" : "目標" + hLab(S().profile.goal) + "h";
    $("qIn").textContent = hLab(tot) + "h";
    $("qLeft").textContent = left > 0 ? hLab(left) + "h" : left === 0 ? "ぴったり" : "+" + hLab(-left) + "h";
    $("qLeft").className = left < 0 ? "over" : left === 0 ? "zero" : "";
    $("qBar").style.width = (tg ? Math.min(100, tot / tg * 100) : (tot ? 100 : 0)) + "%";
    Array.prototype.forEach.call($("qUnit").children, function (b) { b.classList.toggle("on", +b.getAttribute("data-u") === unit); });
    var ps = presetsOf();
    $("qGrid").innerHTML = ps.map(function (x) {
      var h = Q.hours[x.id] || 0;
      return '<button type="button" class="qt' + (h ? " has" : "") + (x.kind === "創" ? " sou" : "") + '" data-q="' + esc(x.id) + '"><b>' + esc(x.label) + "</b><small>" + esc(shortCat(x.cat)) + (x.project ? "／" + esc(x.project) : "") + '</small><span class="cnt">' + (h ? hLab(h) + "h" : "タップで +" + (unit === 1 ? "1h" : "30分")) + '</span><span class="minus" data-qm="' + esc(x.id) + '" role="button" aria-label="' + esc(x.label) + 'を減らす">−</span></button>';
    }).join("") + '<button type="button" class="qt add" id="qOther"><b>＋ その他<br>（ふつうに入力）</b></button>';
    $("qDone").textContent = tot ? "入力完了（" + hLab(tot) + "h を記録）" : "入力完了";
    $("qDone").disabled = !tot;
  }
  $("qGrid").addEventListener("click", function (e) {
    var m = e.target.closest("[data-qm]");
    if (m) { var id0 = m.getAttribute("data-qm"), u0 = +S().profile.quickUnit || 1; Q.hours[id0] = Math.max(0, Math.round(((Q.hours[id0] || 0) - u0) * 100) / 100); if (!Q.hours[id0]) delete Q.hours[id0]; buzz(6); renderQuick(); return; }
    if (e.target.closest("#qOther")) { var d0 = Q.date; closeQuick(); openSheet("add", null, d0); return; }
    var b = e.target.closest("[data-q]"); if (!b) return;
    var id = b.getAttribute("data-q"), u = +S().profile.quickUnit || 1;
    if (qTotal() + u > 24) { toast("1日24時間までです"); return; }
    Q.hours[id] = Math.round(((Q.hours[id] || 0) + u) * 100) / 100; buzz(10);
    renderQuick();
    var t = $("qGrid").querySelector('[data-q="' + id + '"]'); if (t) { t.classList.remove("pop"); void t.offsetWidth; t.classList.add("pop"); }
    if (Q.workH != null && Math.abs(qTotal() - qTarget()) < 0.001) toast("勤務時間とぴったり！「入力完了」を押してね");
  });
  $("qUnit").addEventListener("click", function (e) { var b = e.target.closest("[data-u]"); if (!b) return; S().profile.quickUnit = +b.getAttribute("data-u"); touchProfile(); commit(); renderQuick(); });
  $("qClear").addEventListener("click", function () { Q.hours = {}; renderQuick(); });
  $("qEdit").addEventListener("click", function () { presetReturn = true; openPresets(); });
  $("qClose").addEventListener("click", closeQuick);
  $("qBackdrop").addEventListener("click", closeQuick);
  $("quickBtn").addEventListener("click", function () { buzz(); openQuick({}); });
  $("qDone").addEventListener("click", function () {
    var tot = qTotal(); if (!tot) return;
    var p = S().profile, made = 0, now0 = Date.now(), lastP = null;
    presetsOf().forEach(function (x, i) {
      var h = Q.hours[x.id]; if (!h) return;
      var k = putEntry(S(), { _d: 1, id: uid(), date: Q.date, cat: x.cat, kind: x.kind || (isSou(x.cat) ? "創" : "作"), hours: h, project: x.project, projectId: x.projectId || "", client: x.client, assign: x.assign, memo: "", backfill: Q.date !== today(), src: "quick", createdAt: now0 + i, updatedAt: now0 });
      touchMonth(k); made++; lastP = x; rememberProject(x.project);
    });
    if (lastP) p.last = { cat: lastP.cat, project: lastP.project, projectId: lastP.projectId, client: lastP.client, assign: lastP.assign };
    touchProfile(); commit();
    var fromKinka = Q.from === "kinka", date = Q.date, diff = Q.workH != null ? Math.round((Q.workH - Q.existing - tot) * 100) / 100 : 0;
    if (fromKinka) { var b = bridge(); if (b.finish) { b.finish.done = true; b.finish.recorded = tot; setBridge(b); } }
    closeQuick(); selectedDate = date; renderAll(true); confetti(); buzz([10, 40, 10, 40, 30]);
    $("dnPic").innerHTML = mascotSVG(stageIndex(recordDays()), "happy");
    $("dnText").textContent = hLab(tot) + "h（" + made + "件）を記録しました。" + (diff > 0 ? "勤務時間より " + hLab(diff) + "h 少なめです。" : diff < 0 ? "勤務時間より " + hLab(-diff) + "h 多めです。" : "") + "おつかれさまでした！";
    $("dnKinka").classList.toggle("hide", !fromKinka);
    $("dnStay").textContent = fromKinka ? "ジョブの記録を見る" : "とじる";
    $("doneModal").classList.add("on");
    Q = null;
  });
  $("dnStay").addEventListener("click", function () { $("doneModal").classList.remove("on"); checkEvolve(); });
  $("dnKinka").addEventListener("click", function () { $("doneModal").classList.remove("on"); showTab("kinka"); window.dispatchEvent(new CustomEvent("logkun:jobsdone")); });
  // --- 定型ジョブの編集
  function openPresets() { renderPresets(); $("presetModal").classList.add("on"); }
  function renderPresets() {
    var ps = presetsOf();
    $("prList").innerHTML = ps.length ? ps.map(function (x, i) {
      return '<li><div class="pl"><b>' + esc(x.label) + "</b><small>" + esc(shortCat(x.cat)) + "／" + esc(x.project || "案件なし") + "／" + esc(x.client) + '</small></div><button type="button" data-pu="' + i + '" aria-label="上へ"' + (i ? "" : " disabled") + '>↑</button><button type="button" data-pn="' + i + '" aria-label="名前を変える">名前</button><button type="button" class="del" data-px="' + i + '" aria-label="削除">✕</button></li>';
    }).join("") : '<li class="none">まだありません。「よく使う組み合わせから作る」か「＋ 追加」で作ってください。</li>';
    $("prAdd").disabled = ps.length >= 10;
  }
  $("prList").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    var p = S().profile, ps = presetsOf(), i;
    if (b.hasAttribute("data-pu")) { i = +b.getAttribute("data-pu"); if (i > 0) { var t = ps[i - 1]; ps[i - 1] = ps[i]; ps[i] = t; } }
    else if (b.hasAttribute("data-px")) { i = +b.getAttribute("data-px"); ps.splice(i, 1); }
    else if (b.hasAttribute("data-pn")) { i = +b.getAttribute("data-pn"); var nm = window.prompt("ボタンに出す名前（16文字まで）", ps[i].label); if (nm == null) return; nm = nm.trim().slice(0, 16); if (!nm) return; ps[i].label = nm; }
    p.presets = ps; touchProfile(); commit(); renderPresets(); if (Q) renderQuick();
  });
  $("prAdd").addEventListener("click", function () { $("presetModal").classList.remove("on"); presetReturn = true; openSheet("preset"); });
  $("prAuto").addEventListener("click", function () {
    var n = addSuggested(10);
    toast(n ? n + "個追加しました" : "追加できる組み合わせがありません（記録がたまると作れます）");
    renderPresets(); if (Q) renderQuick();
  });
  $("prClose").addEventListener("click", function () { $("presetModal").classList.remove("on"); presetReturn = false; if (Q) renderQuick(); });

  // ===== 起動 =====
  if (location.hash === "#demo") { demoStore = seedDemo(); demo = true; }
  document.body.classList.add("ktab");
  if (demo) setTimeout(function () { showTab("home"); }, 0);
  if (cloudOn()) { applyMaster(); startCloud(); }
  else loadLocal();
  renderAll(false);
  if (demo) say("デモだよ。今日の分をつけると、次のすがたに育つよ！", "proud"); else idleTalk();
  setInterval(function () { if ($("tab-home").classList.contains("on") && !$("sheet").classList.contains("on")) idleTalk(); }, 22000);
  window.addEventListener("hashchange", function () { if (location.hash === "#demo" && !demo) enterDemo(); });
  if (!cloudOn() && !demo) setTimeout(checkFinish, 400);
  if (location.hash === "#kinka") { try { history.replaceState(null, "", location.pathname); } catch (e) {} }
  if (location.hash === "#jobs") { wantJobs = true; try { history.replaceState(null, "", location.pathname); } catch (e) {} if (!cloudOn()) setTimeout(checkFinish, 450); }
  if (location.hash === "#add" && !demo) { try { history.replaceState(null, "", location.pathname); } catch (e) {} setTimeout(function () { openSheet("add"); }, 300); }
  requestPersist();
})();
