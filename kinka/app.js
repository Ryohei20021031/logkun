/* キンカくん（勤怠デモ）— 打刻／申請／概況／承認。データはこの端末だけ（デモ） */
(function () {
  "use strict";
  var KEY = "kinka-demo-v1", LKEY = "kinka-live-v1";
  var $ = function (id) { return document.getElementById(id); };
  var WD = ["日", "月", "火", "水", "木", "金", "土"];
  var DIV = "データソリューションユニット";
  var MSG = "よろしくお願いいたします。";
  var EMP = { key: "demo-001", name: "デモ 社員" };
  var CFG = window.KINKA_CONFIG || {};
  var MODE_KEY = "kinka-mode";
  function readMode() { try { return localStorage.getItem(MODE_KEY); } catch (e) { return null; } }
  // 中継サーバーのURL：アプリの「勤革時との連携」で入れた値を優先（なければ config.js）
  try { var _ru = localStorage.getItem("kinka-relay"); if (_ru) CFG.relayUrl = _ru; } catch (e) {}
  var LIVE = !!CFG.relayUrl && readMode() !== "demo";

  // ===== 勤務パターン =====
  function W(id, s, e, home) { return { id: id, name: id, s: s, e: e, kind: "shift", home: !!home }; }
  var PATTERNS = [
    W("基本（9-18）", 540, 1080), W("A（10-19）", 600, 1140), W("B（11-20）", 660, 1200), W("C（12-21）", 720, 1260), W("D（13-22）", 780, 1320),
    W("E（14-23）", 840, 1380), W("F（15-0）", 900, 1440), W("G（16-1）", 960, 1500), W("H（17-2）", 1020, 1560), W("I（18-3）", 1080, 1620),
    W("J（19-4）", 1140, 1680), W("K（20-5）", 1200, 1740), W("L（21-6）", 1260, 1800), W("M（22-7）", 1320, 1860), W("N（23-8）", 1380, 1920),
    W("O（6-15）", 360, 900), W("P（7-16）", 420, 960), W("Q（8-17）", 480, 1020), W("R（8:30-17:30）", 510, 1050),
    W("在宅勤務（基本9-18）", 540, 1080, true),
    { id: "継続（翌日）", name: "継続（翌日）", kind: "other" }, { id: "海外出張", name: "海外出張", kind: "other" }, { id: "会社行事", name: "会社行事", kind: "other" }, { id: "休日出勤", name: "休日出勤", kind: "other" },
    { id: "有休", name: "有休", kind: "leave", bal: "有休" }, { id: "振休", name: "振休", kind: "leave", bal: "振休" }, { id: "シーズン休暇", name: "シーズン休暇", kind: "leave", bal: "シーズン休暇" },
    { id: "特別休暇", name: "特別休暇", kind: "leave" }, { id: "子の看護休暇", name: "子の看護休暇", kind: "leave" }, { id: "介護休暇", name: "介護休暇", kind: "leave" },
    { id: "欠勤", name: "欠勤", kind: "leave" }
  ];
  function pat(id) { for (var i = 0; i < PATTERNS.length; i++) if (PATTERNS[i].id === id) return PATTERNS[i]; return null; }
  // その日の勤務（デモはパターン名から、本番は勤革時のスケジュールの時刻から）
  function dp(d) {
    if (!d || !d.pat) return null;
    if (d.sched) return { id: d.pat, name: d.pat, kind: "shift", s: d.sched.s, e: d.sched.e };
    var p = pat(d.pat); if (p) return p;
    return { id: d.pat, name: d.pat, kind: d.leave ? "leave" : "other" };
  }
  // 時刻から名前を付ける（決まったパターンと同じ時刻ならその名前）
  function patLabel(s, e) { for (var i = 0; i < PATTERNS.length; i++) { var x = PATTERNS[i]; if (x.kind === "shift" && !x.home && x.s === s && x.e === e) return x.id; } return hm(s) + "-" + hm(e); }
  var OT_MSGS = [MSG, "提案資料の作成のため", "クライアント対応のため", "納品前の確認のため", "会議が延びたため"];
  var FIX_MSGS = [MSG, "打刻を忘れたため", "打刻を間違えたため", "外出先で打刻できなかったため"];
  var HOLIDAYS = { "2026-11-03": 1, "2026-11-23": 1, "2026-12-30": 1, "2026-12-31": 1, "2027-01-01": 1, "2027-01-11": 1, "2027-02-11": 1, "2027-02-23": 1, "2027-03-22": 1 };

  // ===== 日付 =====
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function dstr(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function toDate(s) { var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function jp(s) { var d = toDate(s); return (d.getMonth() + 1) + "/" + d.getDate() + "（" + WD[d.getDay()] + "）"; }
  function hm(min) { var day = min >= 1440 ? "翌" : ""; min = ((min % 1440) + 1440) % 1440; return day + pad(Math.floor(min / 60)) + ":" + pad(min % 60); }
  function hhmm(min) { min = ((min % 1440) + 1440) % 1440; return pad(Math.floor(min / 60)) + pad(min % 60); }
  function h2(min) { return (Math.round(min / 60 * 10) / 10).toFixed(1); }
  function dur(min) { var h = Math.floor(min / 60), m = min % 60; return (h ? h + "時間" : "") + (m ? m + "分" : (h ? "" : "0分")); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function uid() { return "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function isOffDay(ds) { var w = toDate(ds).getDay(); return w === 0 || w === 6 || !!HOLIDAYS[ds]; }
  function periodOf(ds) { var d = toDate(ds), y = d.getFullYear(), m = d.getMonth(); if (d.getDate() < 16) m -= 1; return { s: dstr(new Date(y, m, 16)), e: dstr(new Date(y, m + 1, 15)) }; }
  function periodLabel(p) { var s = toDate(p.s), e = toDate(p.e); return (s.getMonth() + 1) + "/" + s.getDate() + "〜" + (e.getMonth() + 1) + "/" + e.getDate(); }
  function nextPeriod(p) { return periodOf(dstr(addDays(toDate(p.e), 1))); }

  var clockOverride = null;
  function now() { var d = new Date(); if (clockOverride != null) d.setHours(Math.floor(clockOverride / 60), clockOverride % 60, 0, 0); return d; }
  function nowMin() { var d = now(); return d.getHours() * 60 + d.getMinutes(); }
  function today() { return dstr(now()); }

  // ===== デモデータ（「申請が必要かも」はちょうど2件になるように作る） =====
  function blankDay(ds) { if (LIVE) return { pat: null, in: null, out: null }; return { pat: isOffDay(ds) ? null : "基本（9-18）", in: null, out: null }; }
  function seed() {
    var st = { days: {}, reqs: [], bal: { "有休": 4.5, "振休": 0, "シーズン休暇": 3.0 }, th: 10, best: 0 };
    var t = dstr(new Date()), p = periodOf(dstr(addDays(toDate(periodOf(t).s), -1))), np = nextPeriod(periodOf(t));
    var plan = ["A（10-19）", "在宅勤務（基本9-18）", "基本（9-18）", "A（10-19）", "Q（8-17）", "基本（9-18）", "在宅勤務（基本9-18）", "R（8:30-17:30）"];
    var past = [], k = 0;
    for (var d = toDate(p.s); dstr(d) <= np.e; d = addDays(d, 1)) {
      var ds = dstr(d);
      st.days[ds] = blankDay(ds);
      if (isOffDay(ds)) continue;
      if (ds < t) {
        var pp = pat(plan[k % plan.length]);
        st.days[ds] = { pat: pp.id, in: pp.s - (k * 3) % 9, out: pp.e + (k * 2) % 6 };
        past.push(ds); k++;
      } else if (ds === t) st.days[ds].pat = "A（10-19）";
    }
    var fut = Object.keys(st.days).filter(function (x) { return x > t && !isOffDay(x); }).sort();
    function R(o) { o.id = uid(); o.who = o.who || EMP.name; o.msg = o.msg || MSG; st.reqs.push(o); return o; }
    var n = past.length;
    if (n >= 8) {
      // 申請が必要かも①：退勤の打刻なし
      st.days[past[n - 2]].out = null;
      // 申請が必要かも②：予定より47分遅く退勤（未申請）
      var a2 = st.days[past[n - 4]]; a2.out = pat(a2.pat).e + 47;
      // これまでの申請（事前3件・事後2件）
      var s1 = past[n - 6]; st.days[s1] = { pat: "在宅勤務（基本9-18）", in: 536, out: 1083 };
      R({ type: "シフト申請", date: s1, made: past[n - 8], timing: "事前", items: [{ date: s1, pat: "在宅勤務（基本9-18）" }], status: "承認" });
      var o1 = past[n - 7], d1 = st.days[o1], e1 = pat(d1.pat).e; d1.out = e1 + 60;
      R({ type: "時間外勤務申請", date: o1, made: o1, timing: "事前", sub: "予定後時間外勤務", from: e1, to: e1 + 60, msg: "納品前の確認のため", status: "承認" });
      var f1 = past[n - 5], fd = st.days[f1];
      R({ type: "打刻申請", date: f1, made: past[n - 3], timing: "事後", rows: [{ kind: "退勤", t: fd.out }], msg: "打刻を忘れたため", status: "承認" });
      var o2 = past[n - 8], d2 = st.days[o2], e2 = pat(d2.pat).e; d2.out = e2 + 40;
      R({ type: "時間外勤務申請", date: o2, made: past[n - 6], timing: "事後", sub: "予定後時間外勤務", from: e2, to: e2 + 40, msg: "クライアント対応のため", status: "承認" });
    }
    if (fut.length > 4) R({ type: "シフト申請", date: fut[3], made: t, timing: "事前", items: [{ date: fut[3], pat: "有休" }], status: "申請中" });
    var ref = past[past.length - 1] || t;
    R({ type: "時間外勤務申請", who: "メンバーA", date: ref, made: ref, timing: "事前", sub: "予定後時間外勤務", from: 1140, to: 1230, msg: "納品前の確認のため", status: "申請中" });
    R({ type: "打刻申請", who: "メンバーB", date: ref, made: t, timing: "事後", rows: [{ kind: "退勤", t: 1145 }], msg: "打刻を忘れたため", status: "申請中" });
    if (fut.length > 2) R({ type: "シフト申請", who: "メンバーC", date: fut[1], made: t, timing: "事前", items: [{ date: fut[1], pat: "在宅勤務（基本9-18）" }], status: "申請中" });
    st.best = stageOf(points(st).pts);
    return st;
  }
  var S;
  function load() { try { var raw = localStorage.getItem(KEY); if (raw) { S = JSON.parse(raw); if (S && S.days) return; } } catch (e) {} S = seed(); save(); }
  function day(ds) { if (!S.days[ds]) S.days[ds] = blankDay(ds); return S.days[ds]; }
  function save() { try { localStorage.setItem(LIVE ? LKEY : KEY, JSON.stringify(S)); } catch (e) {} }

  // ===== 計算 =====
  function workWindow(p, half) {
    var s = p.s, e = p.e, need = 240, t, n;
    function inBreak(x) { return x >= 780 && x < 840; }
    if (half === "午前半休") { t = s; n = 0; while (n < need && t < e) { if (!inBreak(t)) n++; t++; } if (inBreak(t)) t = 840; s = t; }
    if (half === "午後半休") { t = e; n = 0; while (n < need && t > s) { if (!inBreak(t - 1)) n++; t--; } if (inBreak(t - 1)) t = 780; e = t; }
    return { s: s, e: e };
  }
  function schedLabel(d) { if (!d || !d.pat) return ""; return d.pat + (d.half ? "＋" + d.half : ""); }
  function approvedOT(ds) { return S.reqs.filter(function (r) { return r.who === EMP.name && r.date === ds && r.type === "時間外勤務申請" && r.status === "承認"; }).reduce(function (a, r) { return a + Math.max(0, r.to - r.from); }, 0); }
  function hasReq(ds, type, sub) { return S.reqs.some(function (r) { return r.who === EMP.name && r.date === ds && r.type === type && (!sub || r.sub === sub) && r.status !== "却下"; }); }
  function pendingSchedFor(ds) { var hit = null; S.reqs.forEach(function (r) { if (r.who === EMP.name && r.type === "シフト申請" && (r.status === "申請中" || r.status === "確認中")) r.items.forEach(function (it) { if (it.date === ds) hit = it; }); }); return hit; }
  function calc(ds) {
    var d = S.days[ds] || {}, p = dp(d), r = { shotei: 0, ot: 0, brk: 0, total: 0, late: 0, early: 0, after: 0, before: 0 };
    if (!p || p.kind !== "shift" || p.s == null || d.in == null || d.out == null) return kotNums(d, r);
    var ww = workWindow(p, d.half), s = ww.s, e = ww.e, a = Math.max(d.in, s), b = Math.min(d.out, e), span = Math.max(0, b - a);
    var brk = Math.max(0, Math.min(b, 840) - Math.max(a, 780)); if (brk === 0 && span > 360) brk = 60;
    r.brk = brk; r.shotei = Math.min(d.half ? 240 : 480, Math.max(0, span - brk));
    r.late = Math.max(0, d.in - s); r.early = Math.max(0, e - d.out); r.after = Math.max(0, d.out - e); r.before = Math.max(0, s - d.in);
    r.ot = approvedOT(ds); r.total = r.shotei + r.ot; return kotNums(d, r);
  }
  // 本番は勤革時が計算した時間（分）をそのまま使う
  function kotNums(d, r) { if (d && d.kot) { r.shotei = d.kot.assigned || 0; r.ot = d.kot.overtime || 0; r.brk = d.kot.breakTime || 0; r.total = d.kot.totalWork || 0; } return r; }
  function alertsList() {
    var out = [], t = today(), th = S.th || 10;
    Object.keys(S.days).sort().reverse().forEach(function (ds) {
      if (ds >= t) return;
      var d = S.days[ds], p = dp(d);
      if (d.in != null && d.out == null && !hasReq(ds, "打刻申請") && !(p && p.kind === "leave")) out.push({ kind: "fix", ds: ds, text: "退勤の打刻がありません", sub: jp(ds) + "の勤務" });
      if (!p || p.kind !== "shift" || p.s == null) return;
      var c = calc(ds);
      if (c.after >= th && !hasReq(ds, "時間外勤務申請", "予定後時間外勤務")) out.push({ kind: "ot", sub2: "予定後時間外勤務", ds: ds, text: "予定より " + dur(c.after) + " 遅く退勤", sub: jp(ds) + "・申請がまだです" });
      if (c.before >= Math.max(30, th) && !hasReq(ds, "時間外勤務申請", "予定前時間外勤務")) out.push({ kind: "ot", sub2: "予定前時間外勤務", ds: ds, text: "予定より " + dur(c.before) + " 早く出勤", sub: jp(ds) + "・業務での早出なら申請が必要です" });
    });
    return out;
  }
  function periodTotals(p) {
    var r = { shotei: 0, ot: 0, brk: 0, total: 0, days: 0, late: 0, early: 0, cand: 0 };
    Object.keys(S.days).forEach(function (ds) {
      if (ds < p.s || ds > p.e) return;
      var c = calc(ds), d = S.days[ds];
      r.shotei += c.shotei; r.ot += c.ot; r.brk += c.brk; r.total += c.total;
      if (d.in != null) r.days++; if (c.late > 0) r.late++; if (c.early > 0 && d.out != null) r.early++;
      if (!hasReq(ds, "時間外勤務申請")) r.cand += (c.after >= (S.th || 10) ? c.after : 0);
    });
    return r;
  }

  // ===== 事前・事後と成長 =====
  var STAGES = [
    { min: 0, name: "ちびキンカ" }, { min: 6, name: "キンカくん" }, { min: 12, name: "目覚ましキンカ" }, { min: 20, name: "金のキンカ" }
  ];
  function points(st) {
    var P = 0, Q = 0;
    (st || S).reqs.forEach(function (r) { if (r.who !== EMP.name || r.status === "却下") return; if (r.timing === "事前") P++; else if (r.timing === "事後") Q++; });
    return { pre: P, post: Q, pts: Math.max(0, P * 2 - Q) };
  }
  function stageOf(pts) { var s = 0; STAGES.forEach(function (x, i) { if (pts >= x.min) s = i; }); return s; }
  function curStage() { return Math.max(S.best || 0, stageOf(points().pts)); }
  function moodNow() {
    var t = today(), d = S.days[t];
    if (alertsList().length) return "worry";
    if (!d || !d.pat) return "sleepy";
    var g = points(); if (g.pre + g.post === 0) return "idle";
    return g.pre / (g.pre + g.post) >= 0.7 ? "happy" : "idle";
  }
  function timingFor(type, date) {
    if (type === "打刻申請") return "事後";
    var t = today();
    if (date > t) return "事前";
    if (date === t && type === "時間外勤務申請" && day(t).out == null) return "事前";
    return "事後";
  }

  // ===== キャラクター（段階と表情） =====
  function kinkaSVG(mood, stage) {
    var d = now(), h = d.getHours() % 12, m = d.getMinutes(), ha = (h + m / 60) * 30, ma = m * 6;
    var ring = ["#8fa3b3", "#e0713e", "#d8602f", "#d6a21e"][stage], dark = ["#6f8494", "#c55a24", "#b34a1f", "#b88412"][stage];
    var o = '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="キンカくん（' + STAGES[stage].name + '）">';
    if (stage === 3) o += '<circle cx="60" cy="60" r="58" fill="#fff6d8"/>';
    o += '<ellipse cx="60" cy="114" rx="30" ry="5" fill="#e3dccf"/>';
    if (stage >= 1) o += '<circle cx="28" cy="20" r="11" fill="' + ring + '"/><circle cx="92" cy="20" r="11" fill="' + ring + '"/>';
    if (stage >= 2) o += '<path d="M14 12l-6-4M12 22h-7M106 12l6-4M108 22h7" stroke="' + dark + '" stroke-width="2.5" stroke-linecap="round"/><rect x="55" y="2" width="10" height="7" rx="2" fill="' + dark + '"/>';
    o += '<rect x="56" y="6" width="8" height="10" rx="3" fill="' + dark + '"/>';
    o += '<rect x="34" y="100" width="10" height="12" rx="4" fill="' + dark + '" transform="rotate(20 39 106)"/><rect x="76" y="100" width="10" height="12" rx="4" fill="' + dark + '" transform="rotate(-20 81 106)"/>';
    var r = stage === 0 ? 40 : 46, ri = stage === 0 ? 33 : 38;
    o += '<circle cx="60" cy="60" r="' + r + '" fill="' + ring + '"/><circle cx="60" cy="60" r="' + ri + '" fill="#fffaf2"/>';
    o += [0, 1, 2, 3].map(function (k) { return '<rect x="58.5" y="' + (60 - ri + 3) + '" width="3" height="6" rx="1.5" fill="#d9cfbf" transform="rotate(' + k * 90 + ' 60 60)"/>'; }).join("");
    o += '<line x1="60" y1="60" x2="60" y2="42" stroke="#b8ad9c" stroke-width="3" stroke-linecap="round" transform="rotate(' + ha + ' 60 60)"/><line x1="60" y1="60" x2="60" y2="34" stroke="#d2c8b8" stroke-width="2" stroke-linecap="round" transform="rotate(' + ma + ' 60 60)"/><circle cx="60" cy="60" r="3" fill="#b8ad9c"/>';
    var eyes = mood === "sleepy" ? '<path d="M38 56q6 5 12 0M70 56q6 5 12 0" stroke="#2f2d2a" stroke-width="3.2" fill="none" stroke-linecap="round"/>'
      : mood === "worry" ? '<circle cx="44" cy="57" r="5" fill="#2f2d2a"/><circle cx="76" cy="57" r="5" fill="#2f2d2a"/><path d="M37 47l12 4M83 47l-12 4" stroke="#2f2d2a" stroke-width="2.6" stroke-linecap="round"/>'
      : '<circle cx="44" cy="56" r="5.5" fill="#2f2d2a"/><circle cx="76" cy="56" r="5.5" fill="#2f2d2a"/><circle cx="46" cy="54" r="1.9" fill="#fff"/><circle cx="78" cy="54" r="1.9" fill="#fff"/>';
    var mouth = mood === "happy" ? '<path d="M52 68q8 12 16 0z" fill="#2f2d2a"/>' : mood === "worry" ? '<path d="M53 73q7 -6 14 0" stroke="#2f2d2a" stroke-width="3" fill="none" stroke-linecap="round"/>' : '<path d="M53 68q7 6 14 0" stroke="#2f2d2a" stroke-width="3" fill="none" stroke-linecap="round"/>';
    o += eyes + '<ellipse cx="34" cy="68" rx="6" ry="3.8" fill="#f4a9a0" opacity=".8"/><ellipse cx="86" cy="68" rx="6" ry="3.8" fill="#f4a9a0" opacity=".8"/>' + mouth;
    if (mood === "worry") o += '<path d="M95 40q4 7 0 10q-4 -3 0 -10z" fill="#8cc4e8"/>';
    if (stage >= 2) o += '<path d="M52 92l8 5 8-5-8 9z" fill="' + dark + '"/>';
    if (stage === 3) o += '<path d="M44 8l6 9 10-11 10 11 6-9 2 14H42z" fill="#f2c14e" stroke="#c99a1c" stroke-width="1.5"/><path d="M104 34l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM14 70l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" fill="#f2c14e"/>';
    else if (mood === "happy") o += '<path d="M104 30l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#f2c14e"/>';
    return o + "</svg>";
  }
  function say(t, jump) {
    $("kSay").textContent = t;
    $("kPic").innerHTML = kinkaSVG(moodNow(), curStage());
    if (jump) { var k = $("kPic"); k.classList.remove("jump"); void k.offsetWidth; k.classList.add("jump"); }
  }
  function greet() {
    var t = today(), d = day(t), al = alertsList(), p = dp(d), m = nowMin();
    if (al.length) return say("出していない申請が " + al.length + " 件。今日のうちに出そう。");
    if (!d.pat && d.in == null) return say(LIVE && !synced ? "勤革時から読み込み中…" : "今日はお休み。ゆっくりしてね。");
    if (d.in == null) return say("今日の予定は " + schedLabel(d) + "。着いたら出勤ボタンを押してね。");
    if (d.out == null && p && p.kind === "shift" && p.s != null && m >= workWindow(p, d.half).e - 45 && !hasReq(t, "時間外勤務申請", "予定後時間外勤務")) return say("残業になりそうなら、退勤の前に申請すると「事前」になるよ。");
    if (d.out == null) return say("帰るときは退勤ボタンを押してね。");
    say("今日はおつかれさま。");
  }
  function checkEvolve() {
    var s = stageOf(points().pts);
    if (s > (S.best || 0)) {
      var from = S.best || 0; S.best = s; save();
      $("mbox").innerHTML = '<div class="bigpic evo">' + kinkaSVG("happy", s) + '</div><h3>「' + STAGES[s].name + "」に育った！</h3>" +
        '<p class="d center">事前の申請が増えてきました（' + STAGES[from].name + " → " + STAGES[s].name + "）</p>" +
        '<button class="btn primary" type="button" data-close="1">やったね</button>';
      $("modal").classList.add("on");
      return true;
    }
    return false;
  }

  // ===== 描画 =====
  var viewPeriod = null, showAllReq = false, tab = "punch", role = "emp";
  function renderPunch() {
    var d = now(), t = today(), dd = day(t), m = nowMin(), p = dp(dd);
    $("clock").innerHTML = pad(d.getHours()) + ":" + pad(d.getMinutes()) + "<small>" + (d.getMonth() + 1) + "月" + d.getDate() + "日（" + WD[d.getDay()] + "）" + (clockOverride != null ? "・デモの時刻" : "") + (LIVE ? syncLabel() : "") + "</small>";
    var st = dd.in == null ? (dd.pat || LIVE ? ["pre", "勤務前"] : ["off", "休日"]) : dd.out == null ? ["on", "勤務中"] : ["done", "退勤済み"];
    $("hStat").innerHTML = '<i class="dot ' + st[0] + '"></i>' + st[1] + (st[0] === "on" ? '<span>' + dur(Math.max(0, m - dd.in)) + " 経過</span>" : "");
    $("kotPill").innerHTML = kotPill(); $("kotPill").classList.toggle("on", LIVE);
    $("tl").innerHTML = timeline(dd, m);
    $("tSched").textContent = (schedLabel(dd) || "休日").replace("（基本9-18）", "");
    $("tIn").textContent = dd.in != null ? hm(dd.in) : "–";
    $("tOut").textContent = dd.out != null ? hm(dd.out) : "–";
    var b = $("punchBtn"), w = p && p.kind === "shift" && p.s != null ? workWindow(p, dd.half) : null;
    if (dd.in == null) { b.className = "punch"; b.innerHTML = "出勤する" + (w ? "<small>予定 " + hm(w.s) + "〜</small>" : ""); b.disabled = !dd.pat && !LIVE; }
    else if (dd.out == null) { b.className = "punch out"; b.innerHTML = "退勤する" + (w ? "<small>予定 〜" + hm(w.e) + "</small>" : ""); b.disabled = false; }
    else if (LIVE) { b.className = "punch out"; b.innerHTML = "退勤を打ち直す<small>" + hm(dd.in) + "〜" + hm(dd.out) + "</small>"; b.disabled = false; }
    else { b.className = "punch done"; b.innerHTML = "本日の勤務は終了<small>" + hm(dd.in) + "〜" + hm(dd.out) + "</small>"; b.disabled = true; }
    var al = alertsList();
    $("alerts").innerHTML = al.length ? al.slice(0, 3).map(function (a, i) {
      var fix = a.kind === "fix";
      return '<div class="alert' + (fix ? " red" : "") + '"><i class="ic ' + (fix ? "b" : "o") + '">' + (fix ? '<svg viewBox="0 0 24 24"><path d="M5 19h4l10-10-4-4L5 15v4z"/></svg>' : '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>') + '</i><div><b>' + esc(a.text) + "</b>" + "<small>" + esc(a.sub) + '</small></div><button type="button" class="go" data-alert="' + i + '">' + (fix ? "打刻申請" : "時間外申請") + "</button></div>";
    }).join("") : '<p class="okline"><i class="dot done"></i>出していない申請はありません</p>';
    $("alertCnt").textContent = al.length; $("alertCnt").classList.toggle("hide", !al.length);
    $("bulkReq").classList.toggle("hide", al.length < 2); $("bulkReq").textContent = "まとめて申請（" + al.length + "件）";
    $("kRing").classList.toggle("on", !!al.length || dd.in == null);
    $("alertBadge").textContent = al.length; $("alertBadge").classList.toggle("hide", !al.length);
    renderWeek();
    greet();
  }
  // 今日の予定と実績を1本の帯で見せる
  function timeline(dd, m) {
    var p = dp(dd), w = p && p.kind === "shift" && p.s != null ? workWindow(p, dd.half) : null, pts = [m];
    if (w) pts.push(w.s, w.e);
    if (dd.in != null) pts.push(dd.in);
    if (dd.out != null) pts.push(dd.out);
    var a = Math.max(0, Math.floor((Math.min.apply(null, pts) - 60) / 60) * 60), b = Math.ceil((Math.max.apply(null, pts) + 60) / 60) * 60;
    if (b - a < 600) b = a + 600;
    var pos = function (x) { return ((x - a) / (b - a) * 100).toFixed(2) + "%"; }, wid = function (x, y) { return (Math.max(0, y - x) / (b - a) * 100).toFixed(2) + "%"; };
    var h = '<div class="tlbar">';
    if (w) h += '<i class="tl-s" style="left:' + pos(w.s) + ";width:" + wid(w.s, w.e) + '"></i>';
    if (dd.in != null) { var e = dd.out != null ? dd.out : Math.max(m, dd.in); h += '<i class="tl-w' + (dd.out == null ? " live" : "") + '" style="left:' + pos(dd.in) + ";width:" + wid(dd.in, e) + '"></i>'; }
    if (w && dd.out != null && dd.out > w.e) h += '<i class="tl-x" style="left:' + pos(w.e) + ";width:" + wid(w.e, dd.out) + '"></i>';
    if (dd.out == null) h += '<i class="tl-now" style="left:' + pos(Math.min(m, b)) + '"></i>';
    h += '</div><div class="tlax">';
    var step = b - a > 720 ? 240 : 180;
    for (var x = Math.ceil(a / step) * step; x <= b; x += step) h += '<span style="left:' + pos(x) + '">' + (x / 60 % 24) + "時</span>";
    return h + '</div><div class="tlleg"><span><i class="lg-s"></i>予定</span><span><i class="lg-w"></i>勤務</span><span><i class="lg-x"></i>予定外の残業</span><span><i class="lg-n"></i>いま</span></div>';
  }
  function renderWeek() {
    var t = today(), td = toDate(t), mon = addDays(td, -((td.getDay() + 6) % 7)), al = alertsList().map(function (a) { return a.ds; }), h = '<table class="wk"><tr><th></th><th>予定</th><th>出勤</th><th>退勤</th><th>労働</th></tr>';
    for (var i = 0; i < 7; i++) {
      var ds = dstr(addDays(mon, i)), dd = S.days[ds] || (ds <= t ? null : blankDay(ds)), c = dd ? calc(ds) : null, wd = addDays(mon, i).getDay();
      var lbl = dd && dd.pat ? (schedLabel(dd) || "").replace("（基本9-18）", "") : "休日";
      h += '<tr class="' + (ds === t ? "tdy " : "") + (wd === 0 ? "sun " : wd === 6 ? "sat " : "") + (al.indexOf(ds) >= 0 ? "bad" : "") + '"><td class="dt">' + jp(ds) + "</td><td>" + esc(lbl) + "</td><td>" + (dd && dd.in != null ? hm(dd.in) : "") + "</td><td>" + (dd && dd.out != null ? hm(dd.out) : (dd && dd.in != null && ds < t ? '<b class="warn">なし</b>' : "")) + "</td><td>" + (c && c.total ? h2(c.total) + "h" : "") + "</td></tr>";
    }
    $("week").innerHTML = h + "</table>";
  }
  function stLabel(s) { var c = s === "承認" ? "a" : s === "却下" ? "r" : s === "確認中" ? "q" : "p"; return '<span class="st ' + c + '"><i></i>' + esc(s) + "</span>"; }
  function reqDetail(r) {
    if (r.type === "時間外勤務申請") return (r.sub === "予定前時間外勤務" ? "早出 " : "残業 ") + hm(r.from) + "〜" + hm(r.to);
    if (r.type === "打刻申請") return r.rows.map(function (x) { return x.kind + " " + hm(x.t); }).join("、");
    if (r.type === "シフト申請") return r.items.map(function (it) { return it.half ? it.pat.replace("（基本9-18）", "") + "＋" + it.half : it.pat; }).join("、");
    return "";
  }
  function dateBox(ds) { var d = toDate(ds), w = d.getDay(); return '<span class="dbox' + (w === 0 ? " sun" : w === 6 ? " sat" : "") + '"><b>' + (d.getMonth() + 1) + "/" + d.getDate() + "</b>" + WD[w] + "</span>"; }
  function renderReq() {
    var mine = S.reqs.filter(function (r) { return r.who === EMP.name; }).sort(function (a, b) { return (b.made || "") + b.date > (a.made || "") + a.date ? 1 : -1; });
    var lim = innerWidth >= 900 ? 8 : innerHeight < 700 ? 3 : 4, list = showAllReq ? mine : mine.slice(0, lim);
    $("myReq").innerHTML = (list.length ? list.map(function (r) {
      return "<li>" + dateBox(r.date) + '<div class="rbody"><div class="row"><span class="ttl">' + esc(r.type) + "</span>" + (r.timing ? '<span class="tm ' + (r.timing === "事前" ? "pre" : "post") + '">' + r.timing + "</span>" : "") + '</div><div class="sub">' + esc(reqDetail(r)) + "</div></div>" + stLabel(r.status) + "</li>";
    }).join("") : '<li class="sub">申請はまだありません。</li>') + (mine.length > lim ? '<li class="morerow"><button type="button" class="more" id="moreReq">' + (showAllReq ? "閉じる" : "すべて見る（" + mine.length + "件）") + "</button></li>" : "");
  }
  // 締め期間に入って3日以内は、締めたばかりの前の期間を先に見せる
  function defaultPeriod() { var c = periodOf(today()); return Math.round((toDate(today()) - toDate(c.s)) / 86400000) < 3 ? periodOf(dstr(addDays(toDate(c.s), -1))) : c; }
  function renderSum() {
    var p = viewPeriod || defaultPeriod(), t = periodTotals(p), cur = periodOf(today());
    $("pLabel").innerHTML = periodLabel(p) + "<small>" + (p.s === cur.s ? "今の締め期間" : p.s < cur.s ? "締め済み" : "これから") + "</small>";
    $("pSum").innerHTML = [["労働時間", h2(t.total), "h"], ["残業", h2(t.ot), "h"], ["出勤", t.days, "日"]].map(function (x) { return "<div><b>" + x[1] + "<small>" + x[2] + "</small></b><span>" + x[0] + "</span></div>"; }).join("");
    var lim = 45 * 60, a = Math.min(100, t.ot / lim * 100);
    $("otA").style.width = a + "%"; $("otC").style.width = Math.min(100 - a, t.cand / lim * 100) + "%";
    $("otVal").innerHTML = dur(t.ot) + (t.cand ? '<small>＋未申請 ' + dur(t.cand) + "</small>" : "");
    $("bal").innerHTML = [["有休", S.bal["有休"], "日"], ["振休", S.bal["振休"], "日"], ["シーズン休暇", S.bal["シーズン休暇"], "日"], ["看護休暇", LIVE ? null : "0", "時間"]].map(function (x) { return "<div><span>" + x[0] + "</span><b>" + (x[1] == null ? "—" : x[1] + "<small>" + x[2] + "</small>") + "</b></div>"; }).join("");
    var g = points(), s = curStage(), nx = STAGES[s + 1];
    $("gPic").innerHTML = kinkaSVG(moodNow(), s);
    $("gName").textContent = STAGES[s].name;
    $("gNext").textContent = nx ? "次の「" + nx.name + "」まで あと " + Math.max(0, nx.min - g.pts) + " ポイント" : "いちばん上まで育ちました";
    $("gSteps").innerHTML = STAGES.map(function (x, i) { return '<li class="' + (i < s ? "done" : i === s ? "now" : "") + '"><i></i><span>' + esc(x.name) + "</span><small>" + x.min + "pt</small></li>"; }).join("");
    $("gPre").textContent = g.pre; $("gPost").textContent = g.post; $("gPt").textContent = g.pts;
  }
  function renderOk() {
    var pend = (LIVE ? S.appr || [] : S.reqs).filter(function (r) { return r.status === "申請中"; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var waitIds = (S.queue || []).map(function (q) { return q.id; });
    $("pending").innerHTML = pend.length ? pend.map(function (r) {
      var w = waitIds.indexOf(r.id) >= 0, nm = String(r.who || "");
      return '<li><span class="av">' + esc(nm.replace(/^メンバー/, "").slice(0, 1)) + '</span><div class="abody"><div class="row"><b>' + esc(nm) + '</b><span class="atype">' + esc(r.type) + "</span>" + (w ? '<span class="st q"><i></i>送信待ち</span>' : "") + '</div><div class="sub"><b>' + jp(r.date) + "</b>　" + esc(reqDetail(r)) + "</div>" + (r.msg ? '<div class="msg">' + esc(r.msg) + "</div>" : "") +
        (w ? '<p class="d" style="margin:6px 0 0;">勤革時の混雑時間帯が明けたら送ります</p>' : "") + "</div>" +
        (w ? "" : '<div class="ap"><button type="button" class="y" data-ok="' + esc(r.id) + '">承認</button><button type="button" class="n" data-ng="' + esc(r.id) + '">却下</button></div>') + "</li>";
    }).join("") : '<li class="empty">承認待ちはありません</li>';
    pend = pend.filter(function (r) { return waitIds.indexOf(r.id) < 0; });
    $("bulkOk").disabled = !pend.length;
    $("bulkOk").textContent = pend.length > 1 ? "すべて承認（" + pend.length + "件）" : "すべて承認";
    $("okCnt").textContent = pend.length ? pend.length + "件" : "";
    $("okBadge").textContent = pend.length; $("okBadge").classList.toggle("hide", !pend.length || role !== "mgr");
  }
  function renderAll() { day(today()); renderPunch(); renderReq(); renderSum(); renderOk(); }

  // ===== タブ・役割 =====
  function showTab(n) {
    tab = n;
    Array.prototype.forEach.call($("nav").children, function (b) { b.classList.toggle("on", b.getAttribute("data-tab") === n); });
    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (s) { s.classList.toggle("on", s.id === "tab-" + n); });
    window.scrollTo(0, 0);
  }
  $("nav").addEventListener("click", function (e) { var b = e.target.closest("[data-tab]"); if (b) showTab(b.getAttribute("data-tab")); });
  $("role").addEventListener("click", function (e) {
    var b = e.target.closest("[data-role]"); if (!b) return;
    role = b.getAttribute("data-role");
    Array.prototype.forEach.call(this.children, function (x) { x.classList.toggle("on", x === b); });
    $("navOk").classList.toggle("hide", role !== "mgr");
    renderOk(); showTab(role === "mgr" ? "ok" : "punch");
  });
  $("pPrev").addEventListener("click", function () { var p = viewPeriod || defaultPeriod(); viewPeriod = periodOf(dstr(addDays(toDate(p.s), -1))); renderSum(); });
  $("pNext").addEventListener("click", function () { var p = viewPeriod || defaultPeriod(); viewPeriod = nextPeriod(p); renderSum(); });
  $("myReq").addEventListener("click", function (e) { if (e.target.closest("#moreReq")) { showAllReq = !showAllReq; renderReq(); } });

  // ===== 打刻 =====
  $("punchBtn").addEventListener("click", function () {
    var t = today(), dd = day(t), m = nowMin(), p = dp(dd);
    if (LIVE) return livePunch(this);
    if (dd.in == null) {
      dd.in = m; save(); renderAll(); kotLog("POST", "/daily-workings/timerecord/{employeeKey}", "出勤 " + hm(m) + " を打刻");
      say(p && p.kind === "shift" && p.s != null && m > p.s ? "出勤 " + hm(m) + "。予定（" + hm(p.s) + "）より少しおそめ。" : "出勤 " + hm(m) + "。いってらっしゃい。", true);
      toast("出勤 " + hm(m) + " を打刻しました"); return;
    }
    if (dd.out == null) {
      dd.out = Math.max(m, dd.in + 1); save(); renderAll(); say("おつかれさまでした。", true); kotLog("POST", "/daily-workings/timerecord/{employeeKey}", "退勤 " + hm(dd.out) + " を打刻");
      if (!otPrompt(t)) toast("退勤 " + hm(dd.out) + " を打刻しました");
    }
  });
  // 退勤が予定より遅く、時間外勤務の申請が出ていなければ申請をすすめる
  function otPrompt(t) {
    var dd = day(t), p = dp(dd), c = calc(t);
    if (!p || p.kind !== "shift" || p.s == null || dd.out == null) return false;
    var after = Math.max(0, dd.out - workWindow(p, dd.half).e);
    if (after < (S.th || 10) || hasReq(t, "時間外勤務申請", "予定後時間外勤務")) return false;
    $("mbox").innerHTML = '<h3>時間外勤務の申請が必要です</h3><p class="d center">予定（' + hm(workWindow(p, dd.half).e) + "）より " + dur(after) + " 遅く退勤しました。<br>いま出すと「事後」の申請になります。</p>" +
      '<button class="btn warm" type="button" id="sumOt">申請する</button><button class="btn" type="button" data-close="1" style="margin-top:8px;">あとで</button>';
    $("modal").classList.add("on");
    $("sumOt").onclick = function () { $("modal").classList.remove("on"); openOT(t, "予定後時間外勤務"); };
    return true;
  }
  $("alerts").addEventListener("click", function (e) { var b = e.target.closest("[data-alert]"); if (!b) return; var a = alertsList()[+b.getAttribute("data-alert")]; if (!a) return; if (a.kind === "ot") openOT(a.ds, a.sub2, true); else openFix(a.ds, "退勤", true); });

  // ===== シート共通 =====
  function openSheet(html) { $("sheetBody").innerHTML = html; $("backdrop").classList.add("on"); $("sheet").classList.add("on"); $("sheet").scrollTop = 0; }
  function closeSheet() { $("backdrop").classList.remove("on"); $("sheet").classList.remove("on"); }
  $("closeSheet").addEventListener("click", closeSheet); $("backdrop").addEventListener("click", closeSheet);
  $("modal").addEventListener("click", function (e) { if (e.target === this || e.target.closest("[data-close]")) this.classList.remove("on"); });
  // よく使う理由：前回の理由を最初から選び、自分で書いた理由は次から候補に出す
  function msgsFor(type, base) { var mine = (S.myMsgs && S.myMsgs[type]) || []; return mine.concat(base.filter(function (m) { return mine.indexOf(m) < 0; })).slice(0, 7); }
  function defMsg(type, base) { return (S.prefs && S.prefs[type]) || base; }
  function rememberMsg(type, msg, base) {
    S.prefs = S.prefs || {}; S.myMsgs = S.myMsgs || {}; S.prefs[type] = msg;
    if (base.indexOf(msg) < 0) { var l = (S.myMsgs[type] || []).filter(function (m) { return m !== msg; }); l.unshift(msg); S.myMsgs[type] = l.slice(0, 4); }
  }
  function msgBlock(type, base, st) {
    var list = msgsFor(type, base); if (list.indexOf(st.msg) < 0) list.unshift(st.msg);
    return '<span class="grp">理由<small>前回の理由を選んでいます</small></span>' + chipsHTML("msg", list.map(function (m) { return { v: m, l: esc(m) }; }), st.msg) +
      '<input class="tin" id="msgIn" maxlength="40" placeholder="自分で書く（次から候補に出ます）" style="margin-top:8px;">';
  }
  function bindMsgIn(st) { $("msgIn").addEventListener("input", function () { var v = this.value.trim(); if (!v) return; st.msg = v; Array.prototype.forEach.call(document.querySelectorAll('[data-group="msg"] [data-v]'), function (c) { c.classList.remove("on"); }); }); }
  // 勤革時ではどの申請になるか
  function kotMap(name) { return '<p class="kmap">勤革時では<b>「' + name + '」</b>として出します</p>'; }
  // 申請内容の確認だけの画面（知らせから開いたとき）
  function quickView(rows, goId) {
    return '<div id="qSum"><div class="qcard">' + rows.map(function (r) { return '<div><span>' + r[0] + '</span><b id="' + (r[2] || "") + '">' + r[1] + "</b></div>"; }).join("") + '</div><button class="btn warm" type="button" id="qGo">この内容で申請する</button><button class="lnk qedit" type="button" id="qEdit">内容を変える</button></div>';
  }
  function chipsHTML(name, items, sel) { return '<div class="chips" data-group="' + name + '">' + items.map(function (it) { return '<button type="button" class="chip' + (it.cls ? " " + it.cls : "") + (String(it.v) === String(sel) ? " on" : "") + '" data-v="' + esc(it.v) + '">' + it.l + "</button>"; }).join("") + "</div>"; }
  function bindChips(root, state) {
    Array.prototype.forEach.call(root.querySelectorAll("[data-group]"), function (g) {
      g.addEventListener("click", function (e) {
        var b = e.target.closest("[data-v]"); if (!b) return; var name = g.getAttribute("data-group"); state[name] = b.getAttribute("data-v");
        Array.prototype.forEach.call(root.querySelectorAll('[data-group="' + name + '"] [data-v]'), function (c) { c.classList.toggle("on", c.getAttribute("data-v") === state[name]); });
        if (state.onChange) state.onChange(name);
      });
    });
  }
  function workDays(fromOffset, n, dir) { var out = [], d = toDate(today()); for (var i = fromOffset; out.length < n && Math.abs(i) < 40; i += dir) { var ds = dstr(addDays(d, i)); if (!isOffDay(ds)) out.push(ds); } return out; }
  function copyText(text) { return new Promise(function (ok, ng) { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, ng); else ng(); }); }
  function timingNote(type, date) { var tm = timingFor(type, date); return '<p class="tmnote ' + (tm === "事前" ? "pre" : "post") + '" id="tmNote">この申請は「' + tm + "」になります</p>"; }
  // 勤革時で出す申請：内容をコピー（本番は勤革時の画面へ）。デモでは数秒後に「申請中」になる
  function submitReq(r, text, keepOpen) {
    if (LIVE) return liveSubmit(r, text, keepOpen);
    r.made = today(); r.timing = timingFor(r.type, r.date); r.status = "確認中";
    S.reqs.push(r); save(); kotLog("COPY", "勤革時の申請画面", r.type + "の文面をコピー（申請は API で作れない）");
    copyText(text).catch(function () {});
    if (keepOpen) keepOpen(); else closeSheet();
    renderAll();
    toast((r.timing === "事前" ? "事前の申請です。" : "") + "内容をコピーしました（デモでは数秒後に「申請中」になります）");
    var grew = checkEvolve();
    if (!grew) say(r.timing === "事前" ? "事前の申請、ありがとう！" : "申請ありがとう。次は事前にできるといいね。", true);
    setTimeout(function () { if (r.status !== "確認中") return; r.status = "申請中"; save(); renderAll(); if (keepOpen && $("sheet").classList.contains("on") && $("cal")) keepOpen(); }, 3000);
  }

  // ===== シフト申請（カレンダー） =====
  function shortPat(id, half) {
    if (!id) return "";
    if (/^翌?\d\d:\d\d-/.test(id)) return id.replace(/-.*$/, "").replace(/^0/, "");
    var s = id === "在宅勤務（基本9-18）" ? "在宅" : id === "基本（9-18）" ? "基本" : /^[A-R]（/.test(id) ? id.charAt(0) : id.replace(/（.*$/, "").slice(0, 3);
    return half ? s + (half === "午前半休" ? "・前休" : "・後休") : s;
  }
  function patTime(x) { return x && x.kind === "shift" ? hm(x.s) + "-" + hm(x.e) : ""; }
  function openShiftCal(preDate, mode) {
    var base = toDate(preDate || today()), leave = mode === "leave";
    var st = { y: base.getFullYear(), m: base.getMonth(), sel: preDate && preDate >= today() && !isOffDay(preDate) ? preDate : "", pick: leave && preDate ? "有休" : "", half: "" };
    function favs() {
      var cnt = {}; Object.keys(S.days).forEach(function (ds) { var x = S.days[ds].pat; if (x && pat(x) && pat(x).kind === "shift") cnt[x] = (cnt[x] || 0) + 1; });
      var arr = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; });
      ["基本（9-18）", "在宅勤務（基本9-18）"].forEach(function (x) { if (arr.indexOf(x) < 0) arr.push(x); });
      return arr.slice(0, 5);
    }
    function cal() {
      var first = new Date(st.y, st.m, 1), lead = (first.getDay() + 6) % 7, days = new Date(st.y, st.m + 1, 0).getDate(), t = today(), h = "";
      h += ["月", "火", "水", "木", "金", "土", "日"].map(function (w, i) { return '<div class="cw' + (i === 5 ? " sat" : i === 6 ? " sun" : "") + '">' + w + "</div>"; }).join("");
      for (var i = 0; i < lead; i++) h += '<div class="cd blank"></div>';
      for (var d = 1; d <= days; d++) {
        var ds = dstr(new Date(st.y, st.m, d)), off = isOffDay(ds), past = ds < t, cur = S.days[ds] || blankDay(ds), pend = pendingSchedFor(ds);
        var cls = "cd" + (off ? " off" : "") + (past ? " past" : "") + (ds === t ? " tdy" : "") + (ds === st.sel ? " sel" : "") + (pend ? " pend" : "");
        var lab = pend ? "→" + shortPat(pend.pat, pend.half) : off ? "" : shortPat(cur.pat, cur.half);
        h += '<button type="button" class="' + cls + '" data-cd="' + ds + '"' + (off || past || pend ? " disabled" : "") + "><b>" + d + "</b><span>" + esc(lab) + "</span></button>";
      }
      return h;
    }
    function panel() {
      if (!st.sel) return '<p class="d center" style="margin:10px 0 0;">' + (leave ? "休みたい日をタップしてください" : "変えたい日をタップしてください") + "</p>";
      var cur = S.days[st.sel] || blankDay(st.sel), f = favs(), h = "";
      var base = st.pick || cur.pat, hb = base === "有休" ? cur.pat : base, bp = pat(hb) || dp(cur), canHalf = !!(bp && bp.kind === "shift" && bp.s != null);
      if (!canHalf) st.half = "";
      if (f.indexOf(base) < 0 && pat(base) && pat(base).kind === "shift") f = [base].concat(f).slice(0, 6);
      h += '<div class="cpanel"><div class="cphead"><b>' + jp(st.sel) + "</b><span>いま：" + esc(schedLabel(cur) || "なし") + "</span></div>";
      h += '<div class="grp">勤務パターン</div><div class="chips">' + f.map(function (id) { return '<button type="button" class="chip' + (base === id ? " on" : "") + '" data-pk="' + esc(id) + '">' + esc(shortPat(id)) + "<small>" + patTime(pat(id)) + "</small></button>"; }).join("") + "</div>";
      h += '<select class="tin" id="calOther" style="margin-top:10px;"><option value="">ほかのパターン・休暇…</option>' + PATTERNS.filter(function (x) { return f.indexOf(x.id) < 0 && x.id !== "有休"; }).map(function (x) { return '<option value="' + esc(x.id) + '"' + (st.pick === x.id ? " selected" : "") + ">" + esc(x.name) + (x.kind === "shift" ? "（" + patTime(x) + "）" : "") + "</option>"; }).join("") + "</select>";
      h += '<div class="grp">休み<small>パターンと組み合わせて半日休めます</small></div><div class="chips">' +
        '<button type="button" class="chip leave' + (st.pick === "有休" ? " on" : "") + '" data-pk="有休">1日休む（有休）<small>' + (S.bal["有休"] != null ? "残 " + S.bal["有休"] + "日" : "勤革時で確認") + "</small></button>" +
        ["午前半休", "午後半休"].map(function (hf) { var w = canHalf ? workWindow(bp, hf) : null; return '<button type="button" class="chip leave' + (st.half === hf ? " on" : "") + '" data-hf="' + hf + '"' + (canHalf ? "" : " disabled") + ">" + (hf === "午前半休" ? "午前休" : "午後休") + "<small>" + (w ? "勤務 " + hm(w.s) + "〜" + hm(w.e) : "パターンを選ぶと") + "</small></button>"; }).join("") + "</div>";
      var to = st.pick === "有休" ? "有休" : shortPat(base) + (st.half ? "＋" + (st.half === "午前半休" ? "午前休" : "午後休") : "");
      var ok = st.pick === "有休" || st.half || (st.pick && st.pick !== cur.pat);
      if (ok && canHalf && st.pick !== "有休") { var ww = workWindow(bp, st.half); h += '<p class="calres">' + esc(to) + "　勤務 " + hm(ww.s) + "〜" + hm(ww.e) + "</p>"; }
      h += timingNote("シフト申請", st.sel);
      h += '<button class="btn primary" type="button" id="calGo"' + (ok ? "" : " disabled") + ">" + (ok ? jp(st.sel) + " を「" + esc(to) + "」で申請" : "パターンか休みを選んでください") + "</button></div>";
      return h;
    }
    function draw() { $("calTitle").textContent = st.y + "年" + (st.m + 1) + "月"; $("cal").innerHTML = cal(); $("calPanel").innerHTML = panel(); }
    openSheet('<h3>' + (leave ? "休みたい" : "勤務日・時間を変えたい") + "</h3>" + kotMap("スケジュール申請") + '<div class="period" style="margin-top:4px;"><button type="button" id="calPrev" aria-label="前の月">‹</button><b id="calTitle"></b><button type="button" id="calNext" aria-label="次の月">›</button></div><div class="cal" id="cal"></div><div id="calPanel"></div>');
    var root = $("sheetBody");
    root.addEventListener("click", function (e) {
      var d = e.target.closest("[data-cd]"), k = e.target.closest("[data-pk]"), hf = e.target.closest("[data-hf]");
      if (d && !d.disabled) { st.sel = d.getAttribute("data-cd"); st.pick = leave ? "有休" : ""; st.half = ""; draw(); setTimeout(function () { var pn = $("calPanel"); if (pn && pn.scrollIntoView) pn.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, 30); return; }
      if (k) { st.pick = k.getAttribute("data-pk"); if (st.pick === "有休") st.half = ""; draw(); return; }
      if (hf && !hf.disabled) { var v = hf.getAttribute("data-hf"); st.half = st.half === v ? "" : v; if (st.pick === "有休") st.pick = ""; draw(); return; }
      if (e.target.closest("#calGo")) submit();
    });
    root.addEventListener("change", function (e) { if (e.target.id === "calOther" && e.target.value) { st.pick = e.target.value; if (!pat(st.pick) || pat(st.pick).kind !== "shift") st.half = ""; draw(); } });
    $("calPrev").onclick = function () { st.m--; if (st.m < 0) { st.m = 11; st.y--; } draw(); };
    $("calNext").onclick = function () { st.m++; if (st.m > 11) { st.m = 0; st.y++; } draw(); };
    function submit() {
      var ds = st.sel, cur = S.days[ds] || blankDay(ds), it = st.half ? { date: ds, pat: st.pick || cur.pat, half: st.half, halfType: "有休" } : { date: ds, pat: st.pick };
      var need = it.half ? 0.5 : it.pat === "有休" ? 1 : 0, held = 0;
      S.reqs.forEach(function (r) { if (r.who === EMP.name && r.type === "シフト申請" && (r.status === "申請中" || r.status === "確認中")) r.items.forEach(function (x) { held += x.half ? 0.5 : x.pat === "有休" ? 1 : 0; }); });
      if (need && S.bal["有休"] != null && need + held > S.bal["有休"]) { toast("有休が足りません（残り " + S.bal["有休"] + "日、うち申請中 " + held + "日）"); return; }
      var x = pat(it.pat);
      var text = "【スケジュール申請】" + ds.replace(/-/g, "/") + "\n" + ("パターン：" + it.pat + (x && x.kind === "shift" ? "（" + hhmm(x.s) + "-" + hhmm(x.e) + "）" : "") + (it.half ? "\n半休種別：" + it.half + "（有休）" : "")) + "\n申請メッセージ：" + MSG;
      submitReq({ id: uid(), type: "シフト申請", who: EMP.name, date: ds, items: [it], msg: MSG }, text, function () { st.sel = ""; st.pick = ""; st.half = ""; draw(); });
    }
    draw();
  }

  // ===== 時間外勤務申請 =====
  function openOT(date, sub, quick) {
    var days = workDays(0, 6, -1), t = today(); date = date || days[0]; if (days.indexOf(date) < 0) days.unshift(date);
    var st = { date: date, sub: sub || "予定後時間外勤務", end: "", msg: defMsg("時間外勤務申請", MSG) };
    function info() { var d = S.days[st.date] || {}, p = dp(d); if (!p || p.kind !== "shift" || p.s == null) return null; return { p: p, d: d, w: workWindow(p, d.half) }; }
    function opts() {
      var x = info(); if (!x) return []; var o = [];
      if (st.sub === "予定後時間外勤務") { if (x.d.out != null && x.d.out > x.w.e) o.push({ v: x.d.out, l: hm(x.d.out) + "<small>退勤どおり</small>" }); [30, 60, 90, 120].forEach(function (m) { if (!o.some(function (y) { return +y.v === x.w.e + m; })) o.push({ v: x.w.e + m, l: hm(x.w.e + m) + "<small>+" + dur(m) + "</small>" }); }); }
      else { if (x.d.in != null && x.d.in < x.w.s) o.push({ v: x.d.in, l: hm(x.d.in) + "<small>出勤どおり</small>" }); [30, 60].forEach(function (m) { o.push({ v: x.w.s - m, l: hm(x.w.s - m) + "<small>-" + dur(m) + "</small>" }); }); }
      return o;
    }
    // 残業・早出の長さを表示
    function showDur() { var r = range(); $("otDur").textContent = r ? (st.sub === "予定後時間外勤務" ? "残業 " : "早出 ") + hm(r[0]) + "〜" + hm(r[1]) + "（" + dur(r[1] - r[0]) + "）" : ""; if ($("qSum") && r) $("qT").textContent = $("otDur").textContent; }
    function range() { var x = info(); if (!x || st.end === "") return null; return st.sub === "予定後時間外勤務" ? [x.w.e, +st.end] : [+st.end, x.w.s]; }
    function draw() {
      var o = opts(); if (st.end === "" && o.length) st.end = String(o[0].v);
      var x = info();
      $("otFixed").textContent = !x ? "この日は勤務の予定がありません" : (st.sub === "予定後時間外勤務" ? "開始 " + hm(x.w.e) + "（退勤予定）" : "終了 " + hm(x.w.s) + "（出勤予定）") + "　予定 " + schedLabel(x.d).replace("（基本9-18）", "");
      $("otEnd").innerHTML = chipsHTML("end", o, st.end);
      var g = $("otEnd").querySelector("[data-group]");
      if (g) g.addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b) return; st.end = b.getAttribute("data-v"); $("otIn").value = ""; Array.prototype.forEach.call(g.children, function (c) { c.classList.toggle("on", c === b); }); showDur(); });
      if ($("otIn").value === "" && st.end !== "" && !o.some(function (y) { return String(y.v) === st.end; })) $("otIn").value = hhmmColon(+st.end);
      showDur();
      $("otLbl").textContent = st.sub === "予定前時間外勤務" ? "始まりの時刻（早出）" : "終わりの時刻（残業）";
      $("tmWrap").innerHTML = timingNote("時間外勤務申請", st.date);
      if ($("qSum")) { var r = range(); $("qD").textContent = jp(st.date); $("qT").textContent = r ? (st.sub === "予定後時間外勤務" ? "残業 " : "早出 ") + hm(r[0]) + "〜" + hm(r[1]) : "—"; $("qM").textContent = st.msg; }
    }
    st.onChange = function (name) { if (name === "date" || name === "sub") { st.end = ""; $("otIn").value = ""; } if (name === "msg" && $("msgIn")) $("msgIn").value = ""; draw(); };
    var dl = days.slice(0, 6).map(function (d) { return { v: d, l: d === t ? "今日" : jp(d) }; });
    openSheet('<h3>' + (st.sub === "予定前時間外勤務" ? "早く来る・来た" : "残業する・した") + "</h3>" + kotMap("時間外勤務申請") +
      (quick ? quickView([["日付", "", "qD"], ["時間", "", "qT"], ["理由", "", "qM"]]) : "") +
      '<div id="qForm"' + (quick ? ' class="hide"' : "") + '><span class="grp">日付</span>' + chipsHTML("date", dl, st.date) +
      '<span class="grp">種別</span>' + chipsHTML("sub", [{ v: "予定後時間外勤務", l: "残業（予定のあと）" }, { v: "予定前時間外勤務", l: "早出（予定のまえ）" }], st.sub) +
      '<div class="fixed" id="otFixed" style="margin-top:10px;"></div><span class="grp" id="otLbl"></span><div id="otEnd"></div>' +
      '<label class="tpick"><span>時刻を自分で選ぶ</span><input type="time" id="otIn" step="300"></label><p class="otdur" id="otDur"></p>' +
      msgBlock("時間外勤務申請", OT_MSGS, st) +
      '<button class="btn warm" type="button" id="otGo" style="margin-top:12px;">申請する</button></div><div id="tmWrap"></div>');
    bindChips($("sheetBody"), st); bindMsgIn(st); draw();
    $("otIn").addEventListener("change", function () {
      var v = this.value, x = info(); if (!v || !x) return;
      var m = +v.slice(0, 2) * 60 + +v.slice(3, 5);
      if (st.sub === "予定後時間外勤務") {
        if (m <= x.w.e && m + 1440 - x.w.e <= 720) m += 1440; // 日をまたぐ残業
        if (m <= x.w.e || m - x.w.e > 720) { toast("予定の終わり（" + hm(x.w.e) + "）より後の時刻を選んでください"); this.value = ""; return; }
      } else if (m >= x.w.s || x.w.s - m > 360) { toast("予定の始まり（" + hm(x.w.s) + "）より前の時刻を選んでください"); this.value = ""; return; }
      st.end = String(m);
      Array.prototype.forEach.call(document.querySelectorAll("#otEnd [data-v]"), function (c) { c.classList.toggle("on", c.getAttribute("data-v") === st.end); });
      showDur();
    });
    if (quick) { $("qGo").onclick = function () { $("otGo").onclick(); }; $("qEdit").onclick = function () { $("qSum").classList.add("hide"); $("qForm").classList.remove("hide"); }; }
    $("otGo").onclick = function () {
      var r = range(); if (!r) { toast("日付と時刻を選んでください"); return; }
      rememberMsg("時間外勤務申請", st.msg, OT_MSGS);
      var text = "【時間外勤務申請】" + st.date.replace(/-/g, "/") + "\n時間外勤務：" + st.sub + "\n開始時刻：" + hhmm(r[0]) + "\n終了時刻：" + hhmm(r[1]) + "\n申請メッセージ：" + st.msg;
      submitReq({ id: uid(), type: "時間外勤務申請", who: EMP.name, date: st.date, sub: st.sub, from: r[0], to: r[1], msg: st.msg }, text);
    };
  }

  // ===== 打刻申請 =====
  function openFix(date, kind, quick) {
    var days = workDays(0, 6, -1), t = today(); date = date || days[0]; if (days.indexOf(date) < 0) days.unshift(date);
    var st = { date: date, kind: kind || "退勤", t: "", msg: defMsg("打刻申請", FIX_MSGS[1]) };
    function opts() {
      var d = S.days[st.date] || {}, p = dp(d), o = [];
      if (p && p.kind === "shift" && p.s != null) { var w = workWindow(p, d.half), base = st.kind === "出勤" ? w.s : w.e; o.push({ v: base, l: hm(base) + "<small>予定どおり</small>" }); [15, 30, 60].forEach(function (m) { var v = base + (st.kind === "出勤" ? -m : m); o.push({ v: v, l: hm(v) }); }); }
      return o;
    }
    function draw() {
      var d = S.days[st.date] || {};
      $("fxDay").textContent = "予定 " + ((schedLabel(d) || "なし").replace("（基本9-18）", "")) + "／出勤 " + (d.in != null ? hm(d.in) : "なし") + "／退勤 " + (d.out != null ? hm(d.out) : "なし");
      var o = opts(); if (st.t === "" && o.length) st.t = String(o[0].v);
      $("fxT").innerHTML = chipsHTML("t", o, st.t);
      var g = $("fxT").querySelector("[data-group]");
      if (g) g.addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b) return; st.t = b.getAttribute("data-v"); $("fxIn").value = ""; Array.prototype.forEach.call(g.children, function (c) { c.classList.toggle("on", c === b); }); });
      if ($("qSum")) { $("qD").textContent = jp(st.date); $("qT").textContent = st.kind + " " + (st.t !== "" ? hm(+st.t) : "—"); $("qM").textContent = st.msg; }
    }
    st.onChange = function (name) { if (name === "date" || name === "kind") st.t = ""; if (name === "msg" && $("msgIn")) $("msgIn").value = ""; draw(); };
    var dl = days.slice(0, 6).map(function (d) { return { v: d, l: d === t ? "今日" : jp(d) }; });
    openSheet('<h3>打刻を忘れた・間違えた</h3>' + kotMap("打刻申請") +
      (quick ? quickView([["日付", "", "qD"], ["打刻", "", "qT"], ["理由", "", "qM"]]) : "") +
      '<div id="qForm"' + (quick ? ' class="hide"' : "") + '><span class="grp">日付</span>' + chipsHTML("date", dl, st.date) + '<p class="d" id="fxDay" style="margin:6px 0 0;"></p>' +
      '<span class="grp">種類</span>' + chipsHTML("kind", ["出勤", "退勤"].map(function (x) { return { v: x, l: x }; }), st.kind) +
      '<span class="grp">時刻</span><div id="fxT"></div><label class="tpick"><span>時刻を自分で選ぶ</span><input type="time" id="fxIn" step="60"></label>' +
      msgBlock("打刻申請", FIX_MSGS, st) +
      '<button class="btn warm" type="button" id="fxGo" style="margin-top:12px;">申請する</button></div>' + timingNote("打刻申請", st.date));
    bindChips($("sheetBody"), st); bindMsgIn(st); draw();
    if (quick) { $("qGo").onclick = function () { $("fxGo").onclick(); }; $("qEdit").onclick = function () { $("qSum").classList.add("hide"); $("qForm").classList.remove("hide"); }; }
    $("fxIn").addEventListener("change", function () { var v = this.value; if (!v) return; st.t = String(+v.slice(0, 2) * 60 + +v.slice(3, 5)); Array.prototype.forEach.call(document.querySelectorAll("#fxT [data-v]"), function (c) { c.classList.toggle("on", c.getAttribute("data-v") === st.t); }); if ($("qSum")) $("qT").textContent = st.kind + " " + hm(+st.t); });
    $("fxGo").onclick = function () {
      if (st.t === "") { toast("時刻を選んでください"); return; }
      rememberMsg("打刻申請", st.msg, FIX_MSGS);
      var text = "【打刻申請】" + st.date.replace(/-/g, "/") + "\n打刻種別：" + st.kind + "\n打刻時刻：" + hhmm(+st.t) + "\n打刻所属：" + DIV + "\n申請メッセージ：" + st.msg;
      submitReq({ id: uid(), type: "打刻申請", who: EMP.name, date: st.date, rows: [{ kind: st.kind, t: +st.t }], msg: st.msg }, text);
    };
  }
  // ===== 出していない申請をまとめて出す =====
  function hhmmColon(m) { m = ((m % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ":" + pad(m % 60); }
  function otText(date, sub, from, to, msg) { return "【時間外勤務申請】" + date.replace(/-/g, "/") + "\n時間外勤務：" + sub + "\n開始時刻：" + hhmm(from) + "\n終了時刻：" + hhmm(to) + "\n申請メッセージ：" + msg; }
  function fixText(date, kind, t, msg) { return "【打刻申請】" + date.replace(/-/g, "/") + "\n打刻種別：" + kind + "\n打刻時刻：" + hhmm(t) + "\n打刻所属：" + DIV + "\n申請メッセージ：" + msg; }
  function alertDraft(a) {
    var d = S.days[a.ds] || {}, p = dp(d); if (!p || p.kind !== "shift" || p.s == null) return null;
    var w = workWindow(p, d.half), msg;
    if (a.kind === "fix") { msg = defMsg("打刻申請", FIX_MSGS[1]); return { r: { id: uid(), type: "打刻申請", who: EMP.name, date: a.ds, rows: [{ kind: "退勤", t: w.e }], msg: msg }, text: fixText(a.ds, "退勤", w.e, msg), label: "打刻申請", detail: jp(a.ds) + "　退勤 " + hm(w.e) + "（予定どおり）" }; }
    var after = a.sub2 === "予定後時間外勤務", from = after ? w.e : d.in, to = after ? d.out : w.s; if (from == null || to == null) return null;
    msg = defMsg("時間外勤務申請", MSG);
    return { r: { id: uid(), type: "時間外勤務申請", who: EMP.name, date: a.ds, sub: a.sub2, from: from, to: to, msg: msg }, text: otText(a.ds, a.sub2, from, to, msg), label: "時間外勤務申請", detail: jp(a.ds) + "　" + (after ? "残業 " : "早出 ") + hm(from) + "〜" + hm(to) };
  }
  function openBulk() {
    var list = alertsList().map(alertDraft).filter(Boolean); if (!list.length) return;
    $("mbox").innerHTML = '<h3>' + list.length + "件をまとめて申請</h3><p class=\"d center\">打刻と時刻から、内容を入れておきました</p><ul class=\"blist\">" + list.map(function (x) { return "<li><b>" + x.label + "</b><span>" + esc(x.detail) + "</span><small>理由：" + esc(x.r.msg) + "</small></li>"; }).join("") + "</ul>" +
      '<button class="btn warm" type="button" id="bulkGo">' + list.length + '件まとめて申請する</button><button class="btn" type="button" data-close="1" style="margin-top:8px;">1件ずつ確認する</button>';
    $("modal").classList.add("on");
    $("bulkGo").onclick = function () { submitMany(list); };
  }
  function submitMany(list) {
    list.forEach(function (x) { x.r.made = today(); x.r.timing = timingFor(x.r.type, x.r.date); x.r.status = "確認中"; if (LIVE) { x.r.local = true; x.r.at = Date.now(); } S.reqs.push(x.r); kotLog("COPY", "勤革時の申請画面", x.r.type + "の文面をコピー（申請は API で作れない）"); });
    save(); copyText(list.map(function (x) { return x.text; }).join("\n\n")).catch(function () {});
    if (LIVE && CFG.kotRequestUrl) { try { window.open(CFG.kotRequestUrl, "_blank", "noopener"); } catch (e) {} }
    $("modal").classList.remove("on"); renderAll();
    toast(list.length + "件の申請文をまとめてコピーしました" + (LIVE ? "。勤革時で出してください" : "（デモでは数秒後に「申請中」）"));
    if (!checkEvolve()) say("まとめて出せたね。おつかれさま！", true);
    if (!LIVE) setTimeout(function () { list.forEach(function (x) { if (x.r.status === "確認中") x.r.status = "申請中"; }); save(); renderAll(); }, 3000);
  }
  function openReq(k) { if (k === "ot") openOT(); else if (k === "early") openOT(null, "予定前時間外勤務"); else if (k === "leave") openShiftCal(null, "leave"); else if (k === "shift") openShiftCal(); else openFix(); }
  Array.prototype.forEach.call(document.querySelectorAll("[data-open]"), function (b) { b.addEventListener("click", function () { openReq(b.getAttribute("data-open")); }); });

  // ===== 日別のタイムカード =====
  $("tcBtn").addEventListener("click", function () {
    var p = viewPeriod || periodOf(today()), rows = ['<tr><th>日付</th><th>予定</th><th>出勤〜退勤</th><th>労働</th></tr>'], tdy = today();
    for (var d = toDate(p.s); dstr(d) <= p.e; d = addDays(d, 1)) {
      var ds = dstr(d), dd = S.days[ds] || blankDay(ds), pp = dp(dd), c = calc(ds), w = d.getDay();
      var cls = (w === 6 ? "sat" : w === 0 ? "sun" : "") + (ds === tdy ? " tdy" : "");
      var outTxt = dd.out != null ? hm(dd.out) : (dd.in != null && ds < tdy ? '<span class="warn">なし</span>' : "");
      var flag = c.after >= (S.th || 10) && !hasReq(ds, "時間外勤務申請", "予定後時間外勤務") ? ' <span class="warn">●</span>' : "";
      var label = pp ? shortPat(dd.pat, dd.half) : "休";
      rows.push('<tr class="' + cls + '"><td class="dt">' + (d.getMonth() + 1) + "/" + d.getDate() + "（" + WD[w] + '）</td><td><span class="pt ' + (!pp ? "none" : pp.kind === "leave" ? "leave" : "") + '">' + esc(label) + "</span></td><td>" + (dd.in != null ? hm(dd.in) + "〜" + outTxt : "") + flag + "</td><td>" + (c.total ? h2(c.total) + (c.ot ? "<br><small>残" + h2(c.ot) + "</small>" : "") : "") + "</td></tr>");
    }
    openSheet('<h3>タイムカード ' + periodLabel(p) + '</h3><div class="tcwrap"><table class="tc">' + rows.join("") + "</table></div>");
  });

  // ===== 承認（上長） =====
  function applyApproved(r) {
    if (r.who !== EMP.name) return;
    if (r.type === "打刻申請") r.rows.forEach(function (x) { var d = day(r.date); if (x.kind === "退勤") d.out = x.t; if (x.kind === "出勤") d.in = x.t; });
    if (r.type === "シフト申請") r.items.forEach(function (it) {
      var d = day(it.date);
      if (it.half) { d.pat = it.pat || d.pat; d.half = it.half; S.bal["有休"] = Math.max(0, Math.round((S.bal["有休"] - 0.5) * 10) / 10); }
      else { d.pat = it.pat; d.half = null; var p = pat(it.pat); if (p && p.bal && S.bal[p.bal] != null) S.bal[p.bal] = Math.max(0, Math.round((S.bal[p.bal] - 1) * 10) / 10); }
    });
  }
  function decide(id, ok) {
    var r = null; S.reqs.forEach(function (x) { if (x.id === id) r = x; }); if (!r || r.status !== "申請中") return;
    r.status = ok ? "承認" : "却下"; if (ok) applyApproved(r);
    kotLog("PUT", "/requests/{requestKey}", r.who + "の" + r.type + "を" + (ok ? "承認" : "却下"));
  }
  $("pending").addEventListener("click", function (e) {
    var y = e.target.closest("[data-ok]"), n = e.target.closest("[data-ng]"); if (!y && !n) return;
    if (LIVE) return liveDecide([(y || n).getAttribute(y ? "data-ok" : "data-ng")], !!y);
    decide((y || n).getAttribute(y ? "data-ok" : "data-ng"), !!y); save(); renderAll(); toast(y ? "承認しました" : "却下しました");
  });
  $("bulkOk").addEventListener("click", function () {
    if (LIVE) { var w = (S.queue || []).map(function (q) { return q.id; }); return liveDecide((S.appr || []).filter(function (r) { return r.status === "申請中" && w.indexOf(r.id) < 0; }).map(function (r) { return r.id; }), true); }
    var ids = S.reqs.filter(function (r) { return r.status === "申請中"; }).map(function (r) { return r.id; }); ids.forEach(function (id) { decide(id, true); }); save(); renderAll(); toast(ids.length + "件を承認しました"); });

  // ===== メニュー（デモの設定） =====
  var PRESETS = [[null, "いま"], [540, "9:00"], [1110, "18:30"], [1140, "19:00"], [1170, "19:30"]];
  function openMenu() {
    if (LIVE) return openLiveMenu();
    openSheet('<h3>メニュー</h3>' +
      '<div class="mrow"><button class="btn" type="button" id="kotBtn">勤革時（KING OF TIME）との連携</button></div>' +
      '<div class="mrow"><span class="grp">デモの時計（打刻の時刻を動かす）</span><div class="timebar" id="timebar">' + PRESETS.map(function (p, i) { return '<button type="button" data-preset="' + i + '" class="' + (p[0] === clockOverride ? "on" : "") + '">' + p[1] + "</button>"; }).join("") + "</div></div>" +
      '<div class="mrow"><span class="grp">「出していない申請」として知らせる目安（予定との差）</span><div class="seg" id="thSeg">' + [1, 10, 15, 30].map(function (x) { return '<button type="button" data-th="' + x + '" class="' + ((S.th || 10) === x ? "on" : "") + '">' + x + "分</button>"; }).join("") + "</div></div>" +
      '<div class="mrow"><span class="grp">ほかの端末で使う</span>' + shareHTML() + "</div>" +
      '<div class="mrow"><button class="btn danger" type="button" id="resetBtn">デモを最初に戻す</button></div>' +
      (CFG.relayUrl ? '<div class="mrow"><button class="btn primary" type="button" id="toLive">勤革時につないで使う（ログイン）</button></div>' : "") +
      '<p class="note">デモです。打刻・申請・承認はこの端末の中だけで動き、勤革時（KING OF TIME）には送りません。' + (CFG.relayUrl ? "" : "勤革時との接続は準備中です。") + "</p>");
    if ($("toLive")) $("toLive").onclick = function () { setMode("live"); };
    $("kotBtn").onclick = openKot;
    $("timebar").onclick = function (e) { var b = e.target.closest("[data-preset]"); if (!b) return; clockOverride = PRESETS[+b.getAttribute("data-preset")][0]; Array.prototype.forEach.call(this.children, function (x) { x.classList.toggle("on", x === b); }); renderAll(); toast("時刻を " + (clockOverride == null ? "いま" : hm(clockOverride)) + " にしました"); };
    $("thSeg").onclick = function (e) { var b = e.target.closest("[data-th]"); if (!b) return; S.th = +b.getAttribute("data-th"); save(); Array.prototype.forEach.call(this.children, function (x) { x.classList.toggle("on", x === b); }); renderAll(); };
    bindShare();
    $("resetBtn").onclick = function () { S = seed(); save(); clockOverride = null; viewPeriod = null; showAllReq = false; closeSheet(); renderAll(); showTab(role === "mgr" ? "ok" : "punch"); toast("デモを最初に戻しました"); };
  }
  $("menuBtn").addEventListener("click", openMenu);
  $("kotPill").addEventListener("click", openKot);
  $("bulkReq").addEventListener("click", openBulk);
  // ホーム画面のアイコン長押しなどから直接開く（?go=leave など）
  (function () { var m = /[?&]go=(leave|ot|early|fix|shift)/.exec(location.search); if (m) setTimeout(function () { if (S && !$("gate") || ($("gate") && !$("gate").classList.contains("on"))) { showTab("req"); openReq(m[1]); } }, 400); })();


  // ===== ほかの端末で使う（スマホは QR、PC はインストール／ショートカット／リンク） =====
  var APP_URL = location.origin + location.pathname.replace(/index\.html$/, "");
  var deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferredPrompt = e; });
  window.addEventListener("appinstalled", function () { deferredPrompt = null; toast("アプリとして追加しました"); });
  function isIOS() { return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  function isMobile() { return isIOS() || /Android/.test(navigator.userAgent); }
  function isMac() { return /Mac/.test(navigator.platform) && !isIOS(); }
  function standalone() { return (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true; }
  function shareHTML() {
    var h = '<div class="share">';
    if (!isMobile()) {
      h += '<div class="sh-pc"><b>このPCで使う</b>' +
        (standalone() ? '<p class="d">アプリとして開いています。</p>'
          : '<button class="btn primary" type="button" id="instBtn">アプリとしてインストール</button>' +
            '<p class="d" id="instNote" style="margin:6px 0 0;"></p>') +
        '<button class="btn" type="button" id="scBtn" style="margin-top:8px;">デスクトップにショートカットを置く</button>' +
        '</div><div class="sh-qr"><b>スマホで使う</b><img src="qr.png" alt="キンカくんのQRコード" width="170" height="170"><p class="d">スマホのカメラでこの画面のQRを読み取り、開いたページで「ホーム画面に追加」。</p></div>';
    } else {
      h += '<div class="sh-pc"><b>このスマホのホーム画面に置く</b><ol class="howto">' +
        (isIOS() ? "<li>Safari でこのページを開く</li><li>共有ボタン（□に↑）→「ホーム画面に追加」</li><li>「追加」を押す</li>" : "<li>Chrome のメニュー（︙）→「ホーム画面に追加」または「アプリをインストール」</li>") + "</ol></div>";
    }
    h += '<div class="sh-link"><b>リンクを送る</b><div class="urlrow"><input class="tin" type="text" readonly value="' + esc(APP_URL) + '" aria-label="キンカくんのURL" id="urlBox"><button class="btn" type="button" id="copyUrl">コピー</button></div>' +
      (navigator.share && isMobile() ? '<button class="btn" type="button" id="shareUrl" style="margin-top:8px;">共有（メール・Teams など）</button>' : "") + "</div></div>";
    return h;
  }
  function bindShare() {
    if ($("instBtn")) {
      var note = $("instNote");
      if (!deferredPrompt) {
        var edge = /Edg\//.test(navigator.userAgent), chrome = /Chrome\//.test(navigator.userAgent) && !edge;
        note.textContent = edge ? "うまくいかないときは、Edge の右上「…」→「アプリ」→「このサイトをアプリとしてインストール」。"
          : chrome ? "うまくいかないときは、アドレスバー右の「インストール」アイコン、または Chrome の「︙」→「キャスト、保存、共有」→「ページをアプリとしてインストール」。"
          : isMac() ? "Safari では「ファイル」→「Dock に追加」。Chrome・Edge ならアプリとしてインストールできます。"
          : "Chrome か Edge で開くと、アプリとしてインストールできます。";
      }
      $("instBtn").onclick = function () {
        if (!deferredPrompt) { toast("ブラウザのメニューからインストールしてください（下の説明）"); return; }
        deferredPrompt.prompt(); deferredPrompt.userChoice.then(function () { deferredPrompt = null; }, function () {});
      };
    }
    if ($("scBtn")) $("scBtn").onclick = function () {
      var mac = isMac(), name = mac ? "キンカくん.webloc" : "キンカくん.url";
      var body = mac ? '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>URL</key><string>' + APP_URL + "</string></dict></plist>\n"
        : "[InternetShortcut]\r\nURL=" + APP_URL + "\r\nIconFile=" + APP_URL.replace(/kinka\/$/, "") + "icons/kinka.ico\r\nIconIndex=0\r\n";
      var url = URL.createObjectURL(new Blob([body], { type: "application/octet-stream" })), a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click();
      setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 3000);
      toast("「" + name + "」を保存しました。デスクトップに置くと、ダブルクリックで開けます");
    };
    $("copyUrl").onclick = function () { copyText(APP_URL).then(function () { toast("リンクをコピーしました"); }, function () { $("urlBox").select(); toast("リンクを選びました。コピーしてください"); }); };
    if ($("shareUrl")) $("shareUrl").onclick = function () { navigator.share({ title: "キンカくん", url: APP_URL }).catch(function () {}); };
  }

  // ===== 勤革時（KING OF TIME）との連携 =====
  var KLOG = "kinka-kotlog";
  function kotLog(m, path, note, ok) {
    try { var l = JSON.parse(localStorage.getItem(KLOG) || "[]"); l.unshift({ t: Date.now(), m: m, p: path, n: note || "", ok: ok !== false, live: LIVE }); localStorage.setItem(KLOG, JSON.stringify(l.slice(0, 30))); } catch (e) {}
  }
  function kotPath(m, p) {
    if (/^\/api\/punch/.test(p)) return "/daily-workings/timerecord/{employeeKey}";
    if (/^\/api\/days/.test(p)) return "/daily-workings ・ /daily-schedules";
    if (/^\/api\/requests\//.test(p)) return "/requests/{requestKey}";
    if (/^\/api\/requests/.test(p)) return "/requests/{種類}/{年月}";
    if (/^\/api\/me/.test(p)) return "/employees";
    return p;
  }
  var KOT_SPEC = [
    ["打刻（出勤・退勤）", "勤革時に登録", "POST", "/daily-workings/timerecord/{employeeKey}", "a"],
    ["予定・勤怠の表示", "勤革時から取得", "GET", "/daily-schedules ・ /daily-workings", "a"],
    ["申請の状況", "勤革時から取得", "GET", "/requests/{種類}/{年月}", "a"],
    ["承認・却下（上長）", "勤革時に記録", "PUT", "/requests/{requestKey}", "a"],
    ["申請の提出", "勤革時の画面で", "—", "API に申請を作る機能がないため、文面をコピーして貼る", "p"]
  ];
  function kotPill() {
    return LIVE ? '<i class="dot on"></i>勤革時と連携中' : '<i class="dot off"></i>勤革時：デモ（未接続）';
  }
  function openKot() {
    var log = []; try { log = JSON.parse(localStorage.getItem(KLOG) || "[]"); } catch (e) {}
    var url = CFG.relayUrl || "";
    openSheet('<h3>勤革時（KING OF TIME）との連携</h3>' +
      '<div class="kst ' + (LIVE ? "on" : "") + '">' + kotPill() + "<small>" + (LIVE ? "打刻と承認は勤革時に直接記録されます" : url ? "中継サーバーは設定済み。ログインすると連携します" : "中継サーバーのURLを入れると連携できます") + "</small></div>" +
      '<div class="kflow"><span>キンカくん</span><em>›</em><span>中継サーバー<small>固定IP・鍵を保管</small></span><em>›</em><span>勤革時<small>WebAPI</small></span></div>' +
      '<div class="grp">何がどう連携するか</div><ul class="kspec">' + KOT_SPEC.map(function (r) { return '<li><div><b>' + r[0] + '</b><span class="st ' + r[4] + '"><i></i>' + r[1] + '</span></div><code><em class="m ' + r[2].replace("—", "x") + '">' + r[2] + "</em>" + esc(r[3]) + "</code></li>"; }).join("") + "</ul>" +
      '<div class="grp">連携ログ（直近）' + (LIVE ? "" : "・デモでは送る予定の内容を表示") + '</div><ul class="klog">' + (log.length ? log.slice(0, 8).map(function (x) { var d = new Date(x.t); return '<li class="' + (x.ok ? "" : "ng") + '"><time>' + (d.getMonth() + 1) + "/" + d.getDate() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()) + '</time><em class="m ' + x.m + '">' + x.m + "</em><span>" + esc(x.n) + "<small>" + esc(x.p) + (x.live ? "" : "（デモ・未送信）") + "</small></span></li>"; }).join("") : '<li class="empty">まだありません。打刻や承認をすると記録されます</li>') + "</ul>" +
      '<div class="grp">接続設定（管理者）</div><div class="urlrow"><input class="tin" id="relayIn" type="url" inputmode="url" placeholder="https://kinka-kot-relay-…run.app" value="' + esc(url) + '"><button class="btn sm" type="button" id="relayTest">接続テスト</button></div><p class="d" id="relayMsg" style="margin-top:6px;"></p>' +
      '<div class="mrow">' + (LIVE ? '<button class="btn" type="button" id="kotDemo">デモに切り替える</button>' : '<button class="btn primary" type="button" id="kotLive">保存して勤革時につなぐ（ログイン）</button>') + "</div>" +
      '<p class="note">勤革時のアクセストークンは中継サーバーだけが持ち、このアプリには入りません。手順は docs/SETUP-KOT.md。</p>');
    var val = function () { return $("relayIn").value.trim().replace(/\/$/, ""); };
    $("relayTest").onclick = function () {
      var u = val(), m = $("relayMsg"); if (!/^https:\/\//.test(u)) { m.textContent = "https:// で始まるURLを入れてください"; return; }
      m.textContent = "確認中…";
      fetch(u + "/healthz").then(function (r) { return r.json(); }).then(function (j) { m.textContent = j && j.ok ? "つながりました（中継サーバーの時刻 " + String(j.now).slice(11, 16) + (j.busy ? "・いまは勤革時の混雑時間帯" : "") + "）" : "応答はありましたが、中継サーバーではないようです"; }, function () { m.textContent = "つながりませんでした。URLと、中継サーバーが動いているかを確認してください"; });
    };
    if ($("kotLive")) $("kotLive").onclick = function () {
      var u = val(); if (!/^https:\/\//.test(u)) { $("relayMsg").textContent = "https:// で始まるURLを入れてください"; return; }
      try { localStorage.setItem("kinka-relay", u); } catch (e) {}
      setMode("live");
    };
    if ($("kotDemo")) $("kotDemo").onclick = function () { setMode("demo"); };
  }

  // ===== 本番（勤革時）モード =====
  // 打刻と承認は中継サーバー経由で勤革時に直接登録。申請は勤革時の API で作れないので、内容をコピーして勤革時の画面で出す
  var auth = null, synced = false, syncing = false, lastSync = 0, deciding = false;
  function setMode(m) { try { localStorage.setItem(MODE_KEY, m); } catch (e) {} location.reload(); }
  function liveBlank() { return { email: "", days: {}, reqs: [], appr: [], bal: {}, th: 10, best: 0, queue: [], at: 0, stale: "", binding: "", me: null }; }
  function busyNow() { var d = new Date(), m = ((d.getUTCHours() + 9) % 24) * 60 + d.getUTCMinutes(); return m >= 510 && m < 600 ? "10:00" : m >= 1050 && m < 1110 ? "18:30" : ""; }
  function syncLabel() {
    if (!S.at) return synced ? "" : "・勤革時から読み込み中";
    var t = new Date(S.at), x = t.getHours() + ":" + pad(t.getMinutes());
    return S.stale ? "・勤革時 " + x + " 時点（" + S.stale + "に更新）" : "・勤革時 " + x;
  }
  function isoMin(iso, ds) {
    if (!iso || typeof iso !== "string" || iso.length < 16) return null;
    var dd = Math.round((toDate(iso.slice(0, 10)) - toDate(ds)) / 86400000);
    return dd * 1440 + (+iso.slice(11, 13)) * 60 + (+iso.slice(14, 16));
  }
  function holName(h) {
    if (!h) return "";
    if (Array.isArray(h)) return h.length ? (h[0].name || "休暇") : "";
    if (h.fulltimeHoliday) return h.fulltimeHoliday.name || "休暇";
    if (h.halfdayHolidays && h.halfdayHolidays.length) return (h.halfdayHolidays[0].name || "") + "半休";
    if (h.hourHolidays && h.hourHolidays.length) return (h.hourHolidays[0].name || "") + "時間休";
    return "";
  }
  function loadScript(src) { return new Promise(function (ok, ng) { var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = ng; document.head.appendChild(s); }); }
  function domainOk(email) { return !!email && String(email).toLowerCase().split("@")[1] === String(CFG.domain || "").toLowerCase(); }

  // --- ログイン画面 ---
  function gate(state, msg) {
    var g = $("gate");
    if (!g) { g = document.createElement("div"); g.id = "gate"; g.className = "gate"; document.body.appendChild(g); }
    if (state === "off") { g.classList.remove("on"); return; }
    g.classList.add("on");
    var h = '<div class="gbox"><div class="gpic">' + kinkaSVG(state === "noemp" || state === "error" ? "worry" : "idle", 1) + '</div><h2>キンカくん</h2>';
    if (state === "loading") h += '<p class="d center">読み込み中…</p>';
    else if (state === "login") {
      h += '<p class="d center">会社のメールアドレスでログイン</p>' +
        '<input class="tin" id="gEmail" type="email" autocomplete="username" inputmode="email" placeholder="name@' + esc(CFG.domain || "") + '">' +
        '<input class="tin" id="gPw" type="password" autocomplete="current-password" placeholder="パスワード（6文字以上）" style="margin-top:8px;">' +
        '<p class="gerr" id="gErr">' + esc(msg || "") + '</p>' +
        '<button class="btn primary" type="button" id="gLogin">ログイン</button>' +
        '<button class="btn" type="button" id="gSignup" style="margin-top:8px;">はじめての人は登録</button>' +
        '<div class="glinks"><button type="button" class="lnk" id="gReset">パスワードを忘れた</button><button type="button" class="lnk" id="gDemo">デモを見る</button></div>';
    } else if (state === "verify") {
      h += '<p class="d center">' + esc(msg) + '</p><p class="gerr" id="gErr"></p>' +
        '<button class="btn primary" type="button" id="gDone">確認しました</button><button class="btn" type="button" id="gResend" style="margin-top:8px;">確認メールをもう一度送る</button>' +
        '<div class="glinks"><button type="button" class="lnk" id="gOut">ほかのアドレスでログイン</button></div>';
    } else {
      h += '<p class="d center">' + esc(msg || "うまく読み込めませんでした。") + '</p>' +
        '<button class="btn primary" type="button" id="gRetry">もう一度</button>' +
        '<div class="glinks"><button type="button" class="lnk" id="gOut">ログアウト</button><button type="button" class="lnk" id="gDemo">デモを見る</button></div>';
    }
    g.innerHTML = h + "</div>";
    var err = function (t) { if ($("gErr")) $("gErr").textContent = t; };
    var busy = function (on) { Array.prototype.forEach.call(g.querySelectorAll("button"), function (b) { b.disabled = on; }); };
    var creds = function () { var e = $("gEmail").value.trim().toLowerCase(), p = $("gPw").value; if (!domainOk(e)) { err("@" + CFG.domain + " のメールアドレスを入れてください"); return null; } if (p.length < 6) { err("パスワードは6文字以上です"); return null; } return [e, p]; };
    if ($("gLogin")) $("gLogin").onclick = function () { var c = creds(); if (!c) return; busy(true); auth.signInWithEmailAndPassword(c[0], c[1]).catch(function (e) { busy(false); err(authMsg(e)); }); };
    if ($("gPw")) $("gPw").onkeydown = function (e) { if (e.key === "Enter") $("gLogin").click(); };
    if ($("gSignup")) $("gSignup").onclick = function () { var c = creds(); if (!c) return; busy(true); auth.createUserWithEmailAndPassword(c[0], c[1]).then(function (r) { return r.user.sendEmailVerification(); }).catch(function (e) { busy(false); err(authMsg(e)); }); };
    if ($("gReset")) $("gReset").onclick = function () { var e = $("gEmail").value.trim().toLowerCase(); if (!domainOk(e)) { err("上にメールアドレスを入れてから押してください"); return; } auth.sendPasswordResetEmail(e).then(function () { err("パスワード再設定のメールを送りました"); }, function (x) { err(authMsg(x)); }); };
    if ($("gDemo")) $("gDemo").onclick = function () { setMode("demo"); };
    if ($("gOut")) $("gOut").onclick = function () { liveLogout(); };
    if ($("gRetry")) $("gRetry").onclick = function () { gate("loading"); liveSync(true); };
    if ($("gResend")) $("gResend").onclick = function () { auth.currentUser.sendEmailVerification().then(function () { err("送りました。メールを確認してください"); }, function (x) { err(authMsg(x)); }); };
    if ($("gDone")) $("gDone").onclick = function () { busy(true); auth.currentUser.reload().then(function () { busy(false); if (auth.currentUser.emailVerified) liveStart(auth.currentUser); else err("まだ確認できていません。メールのリンクを押してください"); }, function () { busy(false); }); };
  }
  function authMsg(e) {
    var c = (e && e.code) || "";
    if (/wrong-password|invalid-credential|user-not-found|invalid-login/.test(c)) return "メールアドレスかパスワードが違います";
    if (/email-already-in-use/.test(c)) return "このメールアドレスは登録済みです。ログインしてください";
    if (/weak-password/.test(c)) return "パスワードは6文字以上にしてください";
    if (/too-many-requests/.test(c)) return "回数が多すぎます。少し待ってください";
    if (/network/.test(c)) return "つながりません。電波を確認してください";
    return "うまくいきませんでした（" + c + "）";
  }

  // --- 中継サーバー ---
  function api(method, path, body) {
    return auth.currentUser.getIdToken().then(function (tok) {
      return fetch(CFG.relayUrl.replace(/\/$/, "") + path, { method: method, headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json", "X-Kinka-Binding": S.binding || "" }, body: body ? JSON.stringify(body) : undefined });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) {
        kotLog(method, kotPath(method, path), res.ok ? "OK" : (j.message || "エラー " + res.status), res.ok);
        if (!res.ok) { var e = new Error(j.message || "エラー（" + res.status + "）"); e.code = j.error || "http_" + res.status; e.until = j.until; throw e; }
        return j;
      });
    }, function (e) { if (e && e.code && !/^auth\//.test(e.code)) throw e; var x = new Error("中継サーバーにつながりません"); x.code = "offline"; throw x; });
  }
  function soft(e) { return e && (e.code === "busy_window" || e.code === "rate_limited" || e.code === "offline"); }

  function liveBoot() {
    S = liveBlank();
    try { var raw = localStorage.getItem(LKEY); if (raw) { var x = JSON.parse(raw); if (x && x.days) S = Object.assign(liveBlank(), x); } } catch (e) {}
    document.body.classList.add("live");
    $("role").classList.add("hide");
    gate("loading");
    loadScript("../js/vendor/firebase-app-compat.js").then(function () { return loadScript("../js/vendor/firebase-auth-compat.js"); }).then(function () {
      var F = CFG.firebase || {};
      if (!window.firebase.apps.length) window.firebase.initializeApp({ apiKey: F.apiKey, authDomain: F.authDomain || F.projectId + ".firebaseapp.com", projectId: F.projectId, appId: F.appId });
      auth = window.firebase.auth();
      if (CFG.emulatorAuth) auth.useEmulator(CFG.emulatorAuth, { disableWarnings: true });
      auth.onAuthStateChanged(function (u) {
        if (!u) { gate("login"); return; }
        if (!domainOk(u.email)) { auth.signOut(); gate("login", "会社のメールアドレスでログインしてください"); return; }
        if (!u.emailVerified) { gate("verify", u.email + " に確認メールを送りました。メールのリンクを押してから「確認しました」を押してください。"); return; }
        liveStart(u);
      });
    }).catch(function () { gate("error", "読み込めませんでした。電波を確認して、もう一度開いてください。"); });
  }
  function applyMe(me) {
    EMP.key = me.employee.key; EMP.name = me.employee.name;
    var adm = !!me.admin;
    $("role").classList.toggle("hide", !adm);
    if (!adm && role === "mgr") { role = "emp"; $("navOk").classList.add("hide"); showTab("punch"); }
  }
  function liveStart(u) {
    if (S.email && S.email !== u.email) S = liveBlank();
    S.email = u.email;
    if (S.me) applyMe(S.me);
    gate("off"); renderAll();
    liveSync(true);
  }
  function liveLogout() {
    try { localStorage.removeItem(LKEY); } catch (e) {}
    S = liveBlank(); synced = false;
    if (auth) auth.signOut(); closeSheet(); renderAll(); gate("login");
  }
  function liveSync(force) {
    if (!auth || !auth.currentUser || syncing) return Promise.resolve();
    if (!force && Date.now() - lastSync < 60000) return Promise.resolve();
    syncing = true; lastSync = Date.now();
    var t = today(), p = periodOf(t), s = dstr(addDays(toDate(t), -20)); if (p.s < s) s = p.s;
    var e = dstr(addDays(toDate(s), 61)), np = nextPeriod(p); if (np.e < e) e = np.e;
    var months = [s.slice(0, 7), t.slice(0, 7), e.slice(0, 7)].filter(function (m, i, a) { return a.indexOf(m) === i; });
    var first = !S.at, note = "";
    return api("GET", "/api/me").then(function (me) {
      S.me = { employee: me.employee, admin: me.admin }; S.binding = me.binding || S.binding; applyMe(S.me);
      var keep = function (x) { return function (err) { if (!soft(err)) throw err; if (err.code === "busy_window") note = err.until || busyNow(); return x; }; };
      return Promise.all([api("GET", "/api/days?start=" + s + "&end=" + e).catch(keep(null)), api("GET", "/api/requests?months=" + months.join(",")).catch(keep(null))]);
    }).then(function (r) {
      if (r[0]) { buildDays(r[0], s, e); S.at = r[0].at || Date.now(); if (r[0].stale) note = r[0].until || note; }
      if (r[1]) { buildReqs(r[1]); if (r[1].stale) note = r[1].until || note; }
      S.stale = note;
      if (first && S.at) S.best = Math.max(S.best || 0, stageOf(points().pts));
      synced = true; gate("off"); save(); renderAll();
      if (!first) checkEvolve();
      flushQueue();
    }).catch(function (err) {
      if (err.code === "no_employee" || err.code === "bad_domain" || err.code === "unverified") gate("noemp", err.message);
      else if (!S.me) gate("error", err.code === "busy_window" ? "はじめての接続は、勤革時の混雑時間帯（8:30〜10:00・17:30〜18:30）を避けてください。" + (err.until ? err.until + " 以降にもう一度開いてください。" : "") : err.message);
      else { if (err.code === "busy_window") S.stale = err.until || busyNow(); else toast(err.message); renderAll(); }
    }).then(function () { syncing = false; });
  }
  function buildDays(r, s, e) {
    var recs = {}, works = {}, scs = null;
    (r.records || []).forEach(function (x) { recs[x.date] = x.timeRecord || []; });
    (r.workings || []).forEach(function (x) { works[x.date] = x; });
    if (r.schedules) { scs = {}; r.schedules.forEach(function (x) { scs[x.date] = x; }); }
    for (var d = toDate(s); dstr(d) <= e; d = addDays(d, 1)) {
      var ds = dstr(d), old = S.days[ds] || {}, n = { pat: null, sched: null, leave: false, in: null, out: null, kot: null };
      (recs[ds] || []).forEach(function (x) { var m = isoMin(x.time, ds), c = +x.code; if (m == null) return; if (c === 1 && n.in == null) n.in = m; if (c === 2) n.out = m; });
      if (r.stale) { if (n.in == null) n.in = old.in; if (n.out == null) n.out = old.out; }
      if (scs) {
        var sc = scs[ds], si = sc ? isoMin(sc.clockInSchedule, ds) : null, so = sc ? isoMin(sc.clockOutSchedule, ds) : null, hol = sc ? holName(sc.holidaysObtained) : "";
        if (si != null && so != null) { n.sched = { s: si, e: so }; n.pat = patLabel(si, so); if (hol) n.half = hol; }
        else if (hol) { n.pat = hol; n.leave = true; }
        else if (sc && (sc.scheduleTypeName || sc.workDayTypeName) && !/休/.test(sc.workDayTypeName || "")) n.pat = sc.scheduleTypeName || sc.workDayTypeName;
      } else if (!isOffDay(ds)) n.pat = "勤務日";
      var w = works[ds];
      if (w && (w.totalWork || w.assigned || w.overtime)) n.kot = { assigned: w.assigned || 0, overtime: w.overtime || 0, totalWork: w.totalWork || 0, breakTime: w.breakTime || 0 };
      S.days[ds] = n;
    }
  }
  var KST = { applying: "申請中", approved: "承認", rejected: "却下" };
  function mapReq(x, who) {
    var q = x.requested || {}, made = String(x.requestedDate || "").slice(0, 10) || x.date;
    var r = { id: x.requestKey, kot: true, who: who, date: x.date, made: made, status: KST[x.status] || x.status, msg: x.message || "" };
    if (x.type === "overtime") { r.type = "時間外勤務申請"; r.sub = q.isBeforeSchedule ? "予定前時間外勤務" : "予定後時間外勤務"; r.from = isoMin(q.start, x.date); r.to = isoMin(q.end, x.date); }
    else if (x.type === "timerecord") { r.type = "打刻申請"; r.rows = [{ kind: (q.isDelete ? "削除 " : "") + (q.name || (+q.code === 2 ? "退勤" : "出勤")), t: isoMin(q.time, x.date) }]; }
    else { var si = isoMin(q.clockInSchedule, x.date), so = isoMin(q.clockOutSchedule, x.date); r.type = "シフト申請"; r.items = [{ date: x.date, pat: holName(q.holidaysObtained) || (si != null && so != null ? patLabel(si, so) : q.scheduleTypeName || q.workDayTypeName || "スケジュール変更") }]; }
    if (r.type === "打刻申請") r.timing = "事後";
    else if (made < x.date) r.timing = "事前";
    else if (made === x.date && r.type === "時間外勤務申請" && r.sub === "予定後時間外勤務" && r.from != null && isoMin(x.requestedDate, x.date) != null && isoMin(x.requestedDate, x.date) < r.from) r.timing = "事前";
    else r.timing = "事後";
    return r;
  }
  function buildReqs(r) {
    var mine = (r.mine || []).map(function (x) { return mapReq(x, EMP.name); });
    var locals = S.reqs.filter(function (l) { return l.local && Date.now() - (l.at || 0) < 2 * 86400000 && !mine.some(function (m) { return m.type === l.type && m.date === l.date && m.made >= l.made; }); });
    S.reqs = mine.concat(locals);
    S.appr = (r.approvals || []).map(function (x) { return mapReq(x, x.employeeName || "（名前なし）"); });
    var open = S.appr.map(function (a) { return a.id; });
    S.queue = (S.queue || []).filter(function (q) { return open.indexOf(q.id) >= 0; });
  }
  function livePunch(btn) {
    var t = today(), dd = day(t), y = dstr(addDays(toDate(t), -1)), yd = S.days[y], kind = dd.in == null ? "in" : "out", date = t;
    // 日をまたぐ勤務（前日に出勤・退勤なし・予定が翌日まで）の退勤は前日の勤務として登録
    if (dd.in == null && yd && yd.in != null && yd.out == null && yd.sched && yd.sched.e > 1440 && nowMin() < 720) { kind = "out"; date = y; }
    btn.disabled = true; btn.classList.add("wait");
    api("POST", "/api/punch", { kind: kind, date: date }).then(function (r) {
      var m = isoMin(r.record && r.record.time, r.date), d = day(r.date);
      if (m == null) m = nowMin();
      if (kind === "in") d.in = m; else d.out = m;
      save(); btn.classList.remove("wait"); renderAll();
      if (kind === "in") { var p = dp(d); say("出勤 " + hm(m) + "。勤革時に打刻したよ。" + (p && p.kind === "shift" && p.s != null && m > p.s ? "予定（" + hm(p.s) + "）より少しおそめ。" : "いってらっしゃい。"), true); }
      else say("おつかれさまでした。勤革時に打刻したよ。", true);
      if (!(kind === "out" && otPrompt(r.date))) toast((kind === "in" ? "出勤 " : "退勤 ") + hm(m) + " を勤革時に打刻しました");
    }, function (e) {
      btn.classList.remove("wait"); renderPunch();
      toast(e.code === "offline" ? "つながりません。電波を確認して、もう一度押してください" : e.message);
    });
  }
  function liveSubmit(r, text, keepOpen) {
    r.made = today(); r.timing = timingFor(r.type, r.date); r.status = "確認中"; r.local = true; r.at = Date.now(); r.who = EMP.name;
    S.reqs.push(r); save();
    copyText(text).catch(function () {});
    if (CFG.kotRequestUrl) { try { window.open(CFG.kotRequestUrl, "_blank", "noopener"); } catch (e) {} }
    if (keepOpen) keepOpen(); else closeSheet();
    renderAll();
    toast("内容をコピーしました。勤革時の申請画面に貼って出してください");
    var grew = checkEvolve();
    if (!grew) say(r.timing === "事前" ? "事前の申請、ありがとう！勤革時で出したら完了だよ。" : "勤革時で出したら完了。次は事前にできるといいね。", true);
  }
  function putDecision(id, ok) { var r = null; (S.appr || []).forEach(function (x) { if (x.id === id) r = x; }); return api("PUT", "/api/requests/" + encodeURIComponent(id), { approve: ok, month: r ? r.date.slice(0, 7) : undefined }).then(function () { if (r) r.status = ok ? "承認" : "却下"; }); }
  function liveDecide(ids, ok) {
    if (!ids.length || deciding) return;
    deciding = true;
    var done = 0, queued = 0, i = 0;
    Array.prototype.forEach.call(document.querySelectorAll("#pending button, #bulkOk"), function (b) { b.disabled = true; });
    (function next() {
      if (i >= ids.length) return finish("");
      var id = ids[i++];
      putDecision(id, ok).then(function () { done++; next(); }, function (e) {
        if (soft(e)) { S.queue.push({ id: id, ok: ok }); queued++; next(); }
        else if (e.code === "not_approvable" || e.code === "no_request") { (S.appr || []).forEach(function (x) { if (x.id === id) x.status = "処理済み"; }); next(); }
        else finish(e.message);
      });
    })();
    function finish(msg) {
      deciding = false; save(); renderAll();
      var word = ok ? "承認" : "却下";
      toast(msg || ((done ? done + "件を" + word + "しました（勤革時に記録）" : "") + (queued ? (done ? "。" : "") + queued + "件は勤革時の混雑時間帯が明けたら送ります" : "")) || "処理済みでした");
    }
  }
  function flushQueue() {
    if (!S.queue || !S.queue.length || busyNow() || deciding || !auth || !auth.currentUser) return;
    var q = S.queue.slice(), sent = 0; S.queue = [];
    (function next() {
      if (!q.length) { save(); renderAll(); if (sent) toast("待っていた " + sent + " 件を勤革時に送りました"); return; }
      var x = q.shift();
      putDecision(x.id, x.ok).then(function () { sent++; next(); }, function (e) { if (soft(e)) { S.queue.push(x); S.queue = S.queue.concat(q); q = []; } next(); });
    })();
  }
  function openLiveMenu() {
    var at = S.at ? new Date(S.at) : null;
    openSheet('<h3>メニュー</h3>' +
      '<div class="mrow"><button class="btn" type="button" id="kotBtn">勤革時（KING OF TIME）との連携</button></div>' +
      '<div class="mrow"><span class="grp">ログイン中</span><p class="acct"><b>' + esc(EMP.name) + "</b>" + (S.me && S.me.admin ? '<span class="st a">上長</span>' : "") + '<br><span class="d">' + esc(S.email) + "</span></p></div>" +
      '<div class="mrow"><span class="grp">勤革時との同期</span><p class="d" style="margin:0 0 8px;">' + (at ? "最終 " + (at.getMonth() + 1) + "/" + at.getDate() + " " + at.getHours() + ":" + pad(at.getMinutes()) : "まだ同期していません") + (S.stale ? "（混雑時間帯のため " + S.stale + " に更新）" : "") + '</p><button class="btn" type="button" id="syncBtn">いま更新する</button></div>' +
      '<div class="mrow"><span class="grp">「出していない申請」として知らせる目安（予定との差）</span><div class="seg" id="thSeg">' + [1, 10, 15, 30].map(function (x) { return '<button type="button" data-th="' + x + '" class="' + ((S.th || 10) === x ? "on" : "") + '">' + x + "分</button>"; }).join("") + "</div></div>" +
      '<div class="mrow"><span class="grp">ほかの端末で使う</span>' + shareHTML() + "</div>" +
      '<div class="mrow"><button class="btn" type="button" id="toDemo">デモに切り替える</button><button class="btn danger" type="button" id="logoutBtn" style="margin-top:8px;">ログアウト</button></div>' +
      '<p class="note">打刻と承認は勤革時に直接記録されます。申請は内容をコピーして勤革時の画面で出します（勤革時の API では申請を作れないため）。8:30〜10:00・17:30〜18:30 は勤革時の混雑時間帯で、打刻以外は時間帯が明けてから反映されます。</p>');
    $("thSeg").onclick = function (e) { var b = e.target.closest("[data-th]"); if (!b) return; S.th = +b.getAttribute("data-th"); save(); Array.prototype.forEach.call(this.children, function (x) { x.classList.toggle("on", x === b); }); renderAll(); };
    $("syncBtn").onclick = function () { var b = this; b.disabled = true; b.textContent = "更新中…"; liveSync(true).then(function () { b.disabled = false; b.textContent = "いま更新する"; toast(S.stale ? "混雑時間帯のため、" + S.stale + " 以降に最新になります" : "勤革時と同期しました"); }); };
    $("toDemo").onclick = function () { setMode("demo"); };
    $("kotBtn").onclick = openKot;
    $("logoutBtn").onclick = function () { liveLogout(); toast("ログアウトしました"); };
    bindShare();
  }
  if (LIVE) {
    setInterval(function () { if (S && auth && auth.currentUser) { flushQueue(); if (Date.now() - lastSync > 5 * 60000) liveSync(false); } }, 60000);
    window.addEventListener("online", function () { if (S && auth && auth.currentUser) liveSync(true); });
  }

  // ===== その他 =====
  function toast(msg) { var t = $("toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("on"); }, 2600); }
  document.addEventListener("keydown", function (e) { if (e.key !== "Escape") return; if ($("modal").classList.contains("on")) $("modal").classList.remove("on"); else closeSheet(); });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState !== "visible" || !S) return; renderAll(); if (LIVE) liveSync(false); });
  setInterval(function () { if (S) renderPunch(); }, 20000);
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) { try { navigator.serviceWorker.register("sw.js"); } catch (e) {} }

  if (LIVE) liveBoot(); else { load(); renderAll(); }
  window.KinkaDemo = { svg: kinkaSVG, points: points, stage: curStage, alerts: alertsList };
})();
