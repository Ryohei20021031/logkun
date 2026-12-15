/* キンカくん（勤怠デモ）— 打刻／申請／概況／承認。データはこの端末だけ（デモ） */
(function () {
  "use strict";
  var KEY = "kinka-demo-v1";
  var $ = function (id) { return document.getElementById(id); };
  var WD = ["日", "月", "火", "水", "木", "金", "土"];
  var DIV = "データソリューションユニット";
  var MSG = "よろしくお願いいたします。";
  var EMP = { key: "demo-001", name: "デモ 社員" };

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
  function blankDay(ds) { return { pat: isOffDay(ds) ? null : "基本（9-18）", in: null, out: null }; }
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
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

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
    var d = S.days[ds] || {}, p = d.pat ? pat(d.pat) : null, r = { shotei: 0, ot: 0, brk: 0, total: 0, late: 0, early: 0, after: 0, before: 0 };
    if (!p || p.kind !== "shift" || d.in == null || d.out == null) return r;
    var ww = workWindow(p, d.half), s = ww.s, e = ww.e, a = Math.max(d.in, s), b = Math.min(d.out, e), span = Math.max(0, b - a);
    var brk = Math.max(0, Math.min(b, 840) - Math.max(a, 780)); if (brk === 0 && span > 360) brk = 60;
    r.brk = brk; r.shotei = Math.min(d.half ? 240 : 480, Math.max(0, span - brk));
    r.late = Math.max(0, d.in - s); r.early = Math.max(0, e - d.out); r.after = Math.max(0, d.out - e); r.before = Math.max(0, s - d.in);
    r.ot = approvedOT(ds); r.total = r.shotei + r.ot; return r;
  }
  function alertsList() {
    var out = [], t = today(), th = S.th || 10;
    Object.keys(S.days).sort().reverse().forEach(function (ds) {
      if (ds >= t) return;
      var d = S.days[ds]; if (!d.pat) return; var p = pat(d.pat); if (!p || p.kind !== "shift") return;
      if (d.in != null && d.out == null && !hasReq(ds, "打刻申請")) out.push({ kind: "fix", ds: ds, text: jp(ds) + " 退勤の打刻がありません", sub: "打刻申請が必要です" });
      var c = calc(ds);
      if (c.after >= th && !hasReq(ds, "時間外勤務申請", "予定後時間外勤務")) out.push({ kind: "ot", sub2: "予定後時間外勤務", ds: ds, text: jp(ds) + " 予定より " + dur(c.after) + " 遅く退勤", sub: "時間外勤務の申請が出ていません" });
      if (c.before >= Math.max(30, th) && !hasReq(ds, "時間外勤務申請", "予定前時間外勤務")) out.push({ kind: "ot", sub2: "予定前時間外勤務", ds: ds, text: jp(ds) + " 予定より " + dur(c.before) + " 早く出勤", sub: "早出が業務なら申請が必要です" });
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
    var t = today(), d = day(t), al = alertsList(), p = d.pat ? pat(d.pat) : null, m = nowMin();
    if (al.length) return say("申請が必要かも、が " + al.length + " 件。いまのうちに出そう。");
    if (!d.pat) return say("今日はお休み。ゆっくりしてね。");
    if (d.in == null) return say("今日は " + schedLabel(d) + "。出勤ボタンを押してね。");
    if (d.out == null && p && p.kind === "shift" && m >= workWindow(p, d.half).e - 45 && !hasReq(t, "時間外勤務申請", "予定後時間外勤務")) return say("残業しそうなら、退勤の前に申請すると「事前」になるよ。");
    if (d.out == null) return say("帰るときは退勤ボタンね。");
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
    var d = now(), t = today(), dd = day(t);
    $("clock").innerHTML = pad(d.getHours()) + ":" + pad(d.getMinutes()) + "<small>" + (d.getMonth() + 1) + "月" + d.getDate() + "日（" + WD[d.getDay()] + "）" + (clockOverride != null ? "・デモの時刻" : "") + "</small>";
    $("tSched").textContent = (schedLabel(dd) || "休日").replace("（基本9-18）", "");
    $("tIn").textContent = dd.in != null ? hm(dd.in) : "-";
    $("tOut").textContent = dd.out != null ? hm(dd.out) : "-";
    var b = $("punchBtn");
    if (dd.in == null) { b.className = "punch"; b.innerHTML = "出勤する"; b.disabled = !dd.pat; }
    else if (dd.out == null) { b.className = "punch out"; b.innerHTML = "退勤する"; b.disabled = false; }
    else { b.className = "punch done"; b.innerHTML = "おつかれさまでした<small>" + hm(dd.in) + "〜" + hm(dd.out) + "</small>"; b.disabled = true; }
    var al = alertsList();
    $("alerts").innerHTML = al.length ? al.slice(0, 3).map(function (a, i) { return '<div class="alert' + (a.kind === "fix" ? " red" : "") + '"><div><b>' + esc(a.text) + "</b>" + esc(a.sub) + '</div><button type="button" class="go" data-alert="' + i + '">申請する</button></div>'; }).join("")
      : '<p class="okline">出ていない申請はありません。</p>';
    $("alertBadge").textContent = al.length; $("alertBadge").classList.toggle("hide", !al.length);
    greet();
  }
  function stLabel(s) { var c = s === "承認" ? "a" : s === "却下" ? "r" : s === "確認中" ? "q" : "p"; return '<span class="st ' + c + '">' + esc(s) + "</span>"; }
  function reqDetail(r) {
    if (r.type === "時間外勤務申請") return (r.sub === "予定前時間外勤務" ? "早出 " : "残業 ") + hm(r.from) + "〜" + hm(r.to);
    if (r.type === "打刻申請") return r.rows.map(function (x) { return x.kind + " " + hm(x.t); }).join("、");
    if (r.type === "シフト申請") return r.items.map(function (it) { return it.half ? it.pat.replace("（基本9-18）", "") + "＋" + it.half : it.pat; }).join("、");
    return "";
  }
  function renderReq() {
    var mine = S.reqs.filter(function (r) { return r.who === EMP.name; }).sort(function (a, b) { return (b.made || "") + b.date > (a.made || "") + a.date ? 1 : -1; });
    var list = showAllReq ? mine : mine.slice(0, 5);
    $("myReq").innerHTML = (list.length ? list.map(function (r) {
      return '<li><div class="row"><span class="ttl">' + esc(r.type.replace("勤務申請", "")) + "</span>" + (r.timing ? '<span class="tm ' + (r.timing === "事前" ? "pre" : "post") + '">' + r.timing + "</span>" : "") + stLabel(r.status) + '</div><div class="sub">' + jp(r.date) + "　" + esc(reqDetail(r)) + "</div></li>";
    }).join("") : '<li class="sub">申請はまだありません。</li>') + (mine.length > 5 ? '<li style="padding:0;border:0;"><button type="button" class="more" id="moreReq">' + (showAllReq ? "閉じる" : "すべて見る（" + mine.length + "件）") + "</button></li>" : "");
  }
  function renderSum() {
    var p = viewPeriod || periodOf(today()), t = periodTotals(p);
    $("pLabel").textContent = periodLabel(p) + "（締め期間）";
    $("pSum").innerHTML = [["労働合計", h2(t.total), "h"], ["残業", h2(t.ot), "h"], ["出勤", t.days, "日"], ["未申請", h2(t.cand), "h", t.cand > 0]].map(function (x) { return '<div class="' + (x[3] ? "warnv" : "") + '"><span>' + x[0] + "</span><b>" + x[1] + "<small>" + x[2] + "</small></b></div>"; }).join("");
    var lim = 45 * 60, a = Math.min(100, t.ot / lim * 100);
    $("otA").style.width = a + "%"; $("otC").style.width = Math.min(100 - a, t.cand / lim * 100) + "%";
    $("otVal").textContent = "承認済 " + dur(t.ot) + (t.cand ? "　＋未申請 " + dur(t.cand) + "（しま模様）" : "");
    $("bal").innerHTML = [["有休", S.bal["有休"], "日"], ["振休", S.bal["振休"], "日"], ["シーズン", S.bal["シーズン休暇"], "日"], ["看護", "0", "h"]].map(function (x) { return "<div><span>" + x[0] + "</span><b>" + x[1] + "<small>" + x[2] + "</small></b></div>"; }).join("");
    var g = points(), s = curStage(), nx = STAGES[s + 1];
    $("gPic").innerHTML = kinkaSVG(moodNow(), s);
    $("gName").textContent = STAGES[s].name;
    $("gNext").textContent = nx ? "次の「" + nx.name + "」まで あと " + Math.max(0, nx.min - g.pts) + " ポイント" : "いちばん上まで育ちました";
    $("gBar").style.width = (nx ? Math.max(0, Math.min(100, (g.pts - STAGES[s].min) / (nx.min - STAGES[s].min) * 100)) : 100) + "%";
    $("gPre").textContent = g.pre; $("gPost").textContent = g.post; $("gPt").textContent = g.pts;
  }
  function renderOk() {
    var pend = S.reqs.filter(function (r) { return r.status === "申請中"; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    $("pending").innerHTML = pend.length ? pend.map(function (r) {
      return '<li><div class="row"><span class="ttl">' + esc(r.who) + "　" + esc(r.type) + '</span></div><div class="sub">' + jp(r.date) + "　" + esc(reqDetail(r)) + "　" + esc(r.msg || "") + '</div><div class="ap"><button type="button" class="y" data-ok="' + r.id + '">承認</button><button type="button" class="n" data-ng="' + r.id + '">却下</button></div></li>';
    }).join("") : '<li class="sub">承認待ちはありません。</li>';
    $("bulkOk").disabled = !pend.length;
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
  $("pPrev").addEventListener("click", function () { var p = viewPeriod || periodOf(today()); viewPeriod = periodOf(dstr(addDays(toDate(p.s), -1))); renderSum(); });
  $("pNext").addEventListener("click", function () { var p = viewPeriod || periodOf(today()); viewPeriod = nextPeriod(p); renderSum(); });
  $("myReq").addEventListener("click", function (e) { if (e.target.closest("#moreReq")) { showAllReq = !showAllReq; renderReq(); } });

  // ===== 打刻 =====
  $("punchBtn").addEventListener("click", function () {
    var t = today(), dd = day(t), m = nowMin(), p = dd.pat ? pat(dd.pat) : null;
    if (dd.in == null) {
      dd.in = m; save(); renderAll();
      say(p && p.kind === "shift" && m > p.s ? "出勤 " + hm(m) + "。予定（" + hm(p.s) + "）より少しおそめ。" : "出勤 " + hm(m) + "。いってらっしゃい。", true);
      toast("出勤 " + hm(m) + " を打刻しました"); return;
    }
    if (dd.out == null) {
      dd.out = Math.max(m, dd.in + 1); save(); renderAll(); say("おつかれさまでした。", true);
      var c = calc(t);
      if (c.after >= (S.th || 10) && !hasReq(t, "時間外勤務申請", "予定後時間外勤務")) {
        $("mbox").innerHTML = '<h3>時間外勤務の申請が必要です</h3><p class="d center">予定（' + hm(workWindow(p, dd.half).e) + "）より " + dur(c.after) + " 遅く退勤しました。<br>いま出すと「事後」の申請になります。</p>" +
          '<button class="btn warm" type="button" id="sumOt">申請する</button><button class="btn" type="button" data-close="1" style="margin-top:8px;">あとで</button>';
        $("modal").classList.add("on");
        $("sumOt").onclick = function () { $("modal").classList.remove("on"); openOT(t, "予定後時間外勤務"); };
      } else toast("退勤 " + hm(dd.out) + " を打刻しました");
    }
  });
  $("alerts").addEventListener("click", function (e) { var b = e.target.closest("[data-alert]"); if (!b) return; var a = alertsList()[+b.getAttribute("data-alert")]; if (!a) return; if (a.kind === "ot") openOT(a.ds, a.sub2); else openFix(a.ds, "退勤"); });

  // ===== シート共通 =====
  function openSheet(html) { $("sheetBody").innerHTML = html; $("backdrop").classList.add("on"); $("sheet").classList.add("on"); $("sheet").scrollTop = 0; }
  function closeSheet() { $("backdrop").classList.remove("on"); $("sheet").classList.remove("on"); }
  $("closeSheet").addEventListener("click", closeSheet); $("backdrop").addEventListener("click", closeSheet);
  $("modal").addEventListener("click", function (e) { if (e.target === this || e.target.closest("[data-close]")) this.classList.remove("on"); });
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
    r.made = today(); r.timing = timingFor(r.type, r.date); r.status = "確認中";
    S.reqs.push(r); save();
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
    var s = id === "在宅勤務（基本9-18）" ? "在宅" : id === "基本（9-18）" ? "基本" : /^[A-R]（/.test(id) ? id.charAt(0) : id.replace(/（.*$/, "").slice(0, 3);
    return half ? s + (half === "午前半休" ? "・前休" : "・後休") : s;
  }
  function patTime(x) { return x && x.kind === "shift" ? hm(x.s) + "-" + hm(x.e) : ""; }
  function openShiftCal(preDate) {
    var base = toDate(preDate || today());
    var st = { y: base.getFullYear(), m: base.getMonth(), sel: preDate && preDate >= today() && !isOffDay(preDate) ? preDate : "", pick: "", half: "" };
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
      if (!st.sel) return '<p class="d center" style="margin:10px 0 0;">変えたい日をタップしてください</p>';
      var cur = S.days[st.sel] || blankDay(st.sel), cp = pat(cur.pat), f = favs(), h = "";
      h += '<div class="cpanel"><div class="cphead"><b>' + jp(st.sel) + "</b><span>いま：" + esc(schedLabel(cur) || "なし") + "</span></div>";
      h += '<div class="grp">勤務パターン</div><div class="chips">' + f.map(function (id) { return '<button type="button" class="chip' + (st.pick === id && !st.half ? " on" : "") + '" data-pk="' + esc(id) + '">' + esc(shortPat(id)) + "<small>" + patTime(pat(id)) + "</small></button>"; }).join("") + "</div>";
      h += '<div class="grp">休み</div><div class="chips"><button type="button" class="chip leave' + (st.pick === "有休" && !st.half ? " on" : "") + '" data-pk="有休">有休<small>残 ' + S.bal["有休"] + "日</small></button>" +
        (cp && cp.kind === "shift" ? '<button type="button" class="chip leave' + (st.half === "午前半休" ? " on" : "") + '" data-hf="午前半休">午前半休<small>0.5日</small></button><button type="button" class="chip leave' + (st.half === "午後半休" ? " on" : "") + '" data-hf="午後半休">午後半休<small>0.5日</small></button>' : "") + "</div>";
      h += '<select class="tin" id="calOther" style="margin-top:10px;"><option value="">ほかのパターン・休暇…</option>' + PATTERNS.filter(function (x) { return f.indexOf(x.id) < 0 && x.id !== "有休"; }).map(function (x) { return '<option value="' + esc(x.id) + '"' + (st.pick === x.id && !st.half ? " selected" : "") + ">" + esc(x.name) + (x.kind === "shift" ? "（" + patTime(x) + "）" : "") + "</option>"; }).join("") + "</select>";
      var ok = st.half || (st.pick && st.pick !== cur.pat), to = st.half ? shortPat(cur.pat) + "＋" + st.half : st.pick;
      h += timingNote("シフト申請", st.sel);
      h += '<button class="btn primary" type="button" id="calGo"' + (ok ? "" : " disabled") + ">" + (ok ? jp(st.sel) + " を「" + esc(to) + "」で申請" : "パターンを選んでください") + "</button></div>";
      return h;
    }
    function draw() { $("calTitle").textContent = st.y + "年" + (st.m + 1) + "月"; $("cal").innerHTML = cal(); $("calPanel").innerHTML = panel(); }
    openSheet('<h3>シフト申請</h3><div class="period" style="margin-top:4px;"><button type="button" id="calPrev" aria-label="前の月">‹</button><b id="calTitle"></b><button type="button" id="calNext" aria-label="次の月">›</button></div><div class="cal" id="cal"></div><div id="calPanel"></div>');
    var root = $("sheetBody");
    root.addEventListener("click", function (e) {
      var d = e.target.closest("[data-cd]"), k = e.target.closest("[data-pk]"), hf = e.target.closest("[data-hf]");
      if (d && !d.disabled) { st.sel = d.getAttribute("data-cd"); st.pick = ""; st.half = ""; draw(); setTimeout(function () { var pn = $("calPanel"); if (pn && pn.scrollIntoView) pn.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, 30); return; }
      if (k) { st.pick = k.getAttribute("data-pk"); st.half = ""; draw(); return; }
      if (hf) { st.half = hf.getAttribute("data-hf"); st.pick = ""; draw(); return; }
      if (e.target.closest("#calGo")) submit();
    });
    root.addEventListener("change", function (e) { if (e.target.id === "calOther" && e.target.value) { st.pick = e.target.value; st.half = ""; draw(); } });
    $("calPrev").onclick = function () { st.m--; if (st.m < 0) { st.m = 11; st.y--; } draw(); };
    $("calNext").onclick = function () { st.m++; if (st.m > 11) { st.m = 0; st.y++; } draw(); };
    function submit() {
      var ds = st.sel, cur = S.days[ds] || blankDay(ds), it = st.half ? { date: ds, pat: cur.pat, half: st.half, halfType: "有休" } : { date: ds, pat: st.pick };
      var need = it.half ? 0.5 : it.pat === "有休" ? 1 : 0, held = 0;
      S.reqs.forEach(function (r) { if (r.who === EMP.name && r.type === "シフト申請" && (r.status === "申請中" || r.status === "確認中")) r.items.forEach(function (x) { held += x.half ? 0.5 : x.pat === "有休" ? 1 : 0; }); });
      if (need && need + held > (S.bal["有休"] || 0)) { toast("有休が足りません（残り " + S.bal["有休"] + "日、うち申請中 " + held + "日）"); return; }
      var x = pat(it.pat);
      var text = "【スケジュール申請】" + ds.replace(/-/g, "/") + "\n" + (it.half ? "半休種別：" + it.half + "（有休）" : "パターン：" + it.pat + (x && x.kind === "shift" ? "（" + hhmm(x.s) + "-" + hhmm(x.e) + "）" : "")) + "\n申請メッセージ：" + MSG;
      submitReq({ id: uid(), type: "シフト申請", who: EMP.name, date: ds, items: [it], msg: MSG }, text, function () { st.sel = ""; st.pick = ""; st.half = ""; draw(); });
    }
    draw();
  }

  // ===== 時間外勤務申請 =====
  function openOT(date, sub) {
    var days = workDays(0, 6, -1), t = today(); date = date || days[0]; if (days.indexOf(date) < 0) days.unshift(date);
    var st = { date: date, sub: sub || "予定後時間外勤務", end: "", msg: MSG };
    function info() { var d = S.days[st.date] || {}, p = d.pat ? pat(d.pat) : null; if (!p || p.kind !== "shift") return null; return { p: p, d: d, w: workWindow(p, d.half) }; }
    function opts() {
      var x = info(); if (!x) return []; var o = [];
      if (st.sub === "予定後時間外勤務") { if (x.d.out != null && x.d.out > x.w.e) o.push({ v: x.d.out, l: hm(x.d.out) + "<small>退勤どおり</small>" }); [30, 60, 90, 120].forEach(function (m) { if (!o.some(function (y) { return +y.v === x.w.e + m; })) o.push({ v: x.w.e + m, l: hm(x.w.e + m) + "<small>+" + dur(m) + "</small>" }); }); }
      else { if (x.d.in != null && x.d.in < x.w.s) o.push({ v: x.d.in, l: hm(x.d.in) + "<small>出勤どおり</small>" }); [30, 60].forEach(function (m) { o.push({ v: x.w.s - m, l: hm(x.w.s - m) + "<small>-" + dur(m) + "</small>" }); }); }
      return o;
    }
    function range() { var x = info(); if (!x || st.end === "") return null; return st.sub === "予定後時間外勤務" ? [x.w.e, +st.end] : [+st.end, x.w.s]; }
    function draw() {
      var o = opts(); if (st.end === "" && o.length) st.end = String(o[0].v);
      var x = info();
      $("otFixed").textContent = !x ? "この日は勤務の予定がありません" : (st.sub === "予定後時間外勤務" ? "開始 " + hm(x.w.e) + "（退勤予定）" : "終了 " + hm(x.w.s) + "（出勤予定）") + "　予定 " + schedLabel(x.d).replace("（基本9-18）", "");
      $("otEnd").innerHTML = chipsHTML("end", o, st.end);
      var g = $("otEnd").querySelector("[data-group]");
      if (g) g.addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b) return; st.end = b.getAttribute("data-v"); Array.prototype.forEach.call(g.children, function (c) { c.classList.toggle("on", c === b); }); });
      $("tmWrap").innerHTML = timingNote("時間外勤務申請", st.date);
    }
    st.onChange = function (name) { if (name === "date" || name === "sub") st.end = ""; draw(); };
    var dl = days.slice(0, 6).map(function (d) { return { v: d, l: d === t ? "今日" : jp(d) }; });
    openSheet('<h3>時間外勤務申請</h3>' +
      '<span class="grp">日付</span>' + chipsHTML("date", dl, st.date) +
      '<span class="grp">種別</span>' + chipsHTML("sub", [{ v: "予定後時間外勤務", l: "残業（予定後）" }, { v: "予定前時間外勤務", l: "早出（予定前）" }], st.sub) +
      '<div class="fixed" id="otFixed" style="margin-top:10px;"></div><span class="grp">終わり／始まりの時刻</span><div id="otEnd"></div>' +
      '<span class="grp">理由</span>' + chipsHTML("msg", OT_MSGS.map(function (m) { return { v: m, l: m }; }), st.msg) +
      '<div id="tmWrap"></div><button class="btn warm" type="button" id="otGo" style="margin-top:8px;">申請する</button>');
    bindChips($("sheetBody"), st); draw();
    $("otGo").onclick = function () {
      var r = range(); if (!r) { toast("日付と時刻を選んでください"); return; }
      var text = "【時間外勤務申請】" + st.date.replace(/-/g, "/") + "\n時間外勤務：" + st.sub + "\n開始時刻：" + hhmm(r[0]) + "\n終了時刻：" + hhmm(r[1]) + "\n申請メッセージ：" + st.msg;
      submitReq({ id: uid(), type: "時間外勤務申請", who: EMP.name, date: st.date, sub: st.sub, from: r[0], to: r[1], msg: st.msg }, text);
    };
  }

  // ===== 打刻申請 =====
  function openFix(date, kind) {
    var days = workDays(0, 6, -1), t = today(); date = date || days[0]; if (days.indexOf(date) < 0) days.unshift(date);
    var st = { date: date, kind: kind || "退勤", t: "", msg: FIX_MSGS[1] };
    function opts() {
      var d = S.days[st.date] || {}, p = d.pat ? pat(d.pat) : null, o = [];
      if (p && p.kind === "shift") { var w = workWindow(p, d.half), base = st.kind === "出勤" ? w.s : w.e; o.push({ v: base, l: hm(base) + "<small>予定どおり</small>" }); [15, 30, 60].forEach(function (m) { var v = base + (st.kind === "出勤" ? -m : m); o.push({ v: v, l: hm(v) }); }); }
      return o;
    }
    function draw() {
      var d = S.days[st.date] || {};
      $("fxDay").textContent = "予定 " + ((schedLabel(d) || "なし").replace("（基本9-18）", "")) + "／出勤 " + (d.in != null ? hm(d.in) : "なし") + "／退勤 " + (d.out != null ? hm(d.out) : "なし");
      var o = opts(); if (st.t === "" && o.length) st.t = String(o[0].v);
      $("fxT").innerHTML = chipsHTML("t", o, st.t);
      var g = $("fxT").querySelector("[data-group]");
      if (g) g.addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b) return; st.t = b.getAttribute("data-v"); $("fxIn").value = ""; Array.prototype.forEach.call(g.children, function (c) { c.classList.toggle("on", c === b); }); });
    }
    st.onChange = function (name) { if (name === "date" || name === "kind") st.t = ""; draw(); };
    var dl = days.slice(0, 6).map(function (d) { return { v: d, l: d === t ? "今日" : jp(d) }; });
    openSheet('<h3>打刻申請</h3>' +
      '<span class="grp">日付</span>' + chipsHTML("date", dl, st.date) + '<p class="d" id="fxDay" style="margin:6px 0 0;"></p>' +
      '<span class="grp">種類</span>' + chipsHTML("kind", ["出勤", "退勤"].map(function (x) { return { v: x, l: x }; }), st.kind) +
      '<span class="grp">時刻</span><div id="fxT"></div><input class="tin sm" id="fxIn" inputmode="numeric" maxlength="4" placeholder="hhmm" style="margin-top:8px;">' +
      '<span class="grp">理由</span>' + chipsHTML("msg", FIX_MSGS.map(function (m) { return { v: m, l: m }; }), st.msg) +
      timingNote("打刻申請", st.date) + '<button class="btn warm" type="button" id="fxGo" style="margin-top:8px;">申請する</button>');
    bindChips($("sheetBody"), st); draw();
    $("fxIn").addEventListener("input", function () { var v = this.value.replace(/\D/g, ""); if (v.length === 4 && +v.slice(2) < 60 && +v.slice(0, 2) < 24) { st.t = String(+v.slice(0, 2) * 60 + +v.slice(2)); Array.prototype.forEach.call(document.querySelectorAll("#fxT [data-v]"), function (c) { c.classList.remove("on"); }); } });
    $("fxGo").onclick = function () {
      if (st.t === "") { toast("時刻を選んでください"); return; }
      var text = "【打刻申請】" + st.date.replace(/-/g, "/") + "\n打刻種別：" + st.kind + "\n打刻時刻：" + hhmm(+st.t) + "\n打刻所属：" + DIV + "\n申請メッセージ：" + st.msg;
      submitReq({ id: uid(), type: "打刻申請", who: EMP.name, date: st.date, rows: [{ kind: st.kind, t: +st.t }], msg: st.msg }, text);
    };
  }
  Array.prototype.forEach.call(document.querySelectorAll("[data-open]"), function (b) { b.addEventListener("click", function () { var k = b.getAttribute("data-open"); if (k === "ot") openOT(); else if (k === "shift") openShiftCal(); else openFix(); }); });

  // ===== 日別のタイムカード =====
  $("tcBtn").addEventListener("click", function () {
    var p = viewPeriod || periodOf(today()), rows = ['<tr><th>日付</th><th>予定</th><th>出勤〜退勤</th><th>労働</th></tr>'], tdy = today();
    for (var d = toDate(p.s); dstr(d) <= p.e; d = addDays(d, 1)) {
      var ds = dstr(d), dd = S.days[ds] || blankDay(ds), pp = dd.pat ? pat(dd.pat) : null, c = calc(ds), w = d.getDay();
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
      if (it.half) { d.half = it.half; S.bal["有休"] = Math.max(0, Math.round((S.bal["有休"] - 0.5) * 10) / 10); }
      else { d.pat = it.pat; d.half = null; var p = pat(it.pat); if (p && p.bal && S.bal[p.bal] != null) S.bal[p.bal] = Math.max(0, Math.round((S.bal[p.bal] - 1) * 10) / 10); }
    });
  }
  function decide(id, ok) {
    var r = null; S.reqs.forEach(function (x) { if (x.id === id) r = x; }); if (!r || r.status !== "申請中") return;
    r.status = ok ? "承認" : "却下"; if (ok) applyApproved(r);
  }
  $("pending").addEventListener("click", function (e) {
    var y = e.target.closest("[data-ok]"), n = e.target.closest("[data-ng]"); if (!y && !n) return;
    decide((y || n).getAttribute(y ? "data-ok" : "data-ng"), !!y); save(); renderAll(); toast(y ? "承認しました" : "却下しました");
  });
  $("bulkOk").addEventListener("click", function () { var ids = S.reqs.filter(function (r) { return r.status === "申請中"; }).map(function (r) { return r.id; }); ids.forEach(function (id) { decide(id, true); }); save(); renderAll(); toast(ids.length + "件を承認しました"); });

  // ===== メニュー（デモの設定） =====
  var PRESETS = [[null, "いま"], [540, "9:00"], [1110, "18:30"], [1140, "19:00"], [1170, "19:30"]];
  function openMenu() {
    openSheet('<h3>メニュー</h3>' +
      '<div class="mrow"><span class="grp">デモの時計（打刻の時刻を動かす）</span><div class="timebar" id="timebar">' + PRESETS.map(function (p, i) { return '<button type="button" data-preset="' + i + '" class="' + (p[0] === clockOverride ? "on" : "") + '">' + p[1] + "</button>"; }).join("") + "</div></div>" +
      '<div class="mrow"><span class="grp">「申請が必要かも」と知らせる目安（予定との差）</span><div class="seg" id="thSeg">' + [1, 10, 15, 30].map(function (x) { return '<button type="button" data-th="' + x + '" class="' + ((S.th || 10) === x ? "on" : "") + '">' + x + "分</button>"; }).join("") + "</div></div>" +
      '<div class="mrow"><span class="grp">ほかの端末で使う</span>' + shareHTML() + "</div>" +
      '<div class="mrow"><button class="btn danger" type="button" id="resetBtn">デモを最初に戻す</button></div>' +
      '<p class="note">プロトタイプです。打刻・申請・承認はこの端末の中だけで動き、勤革時（KING OF TIME）には送りません。</p>');
    $("timebar").onclick = function (e) { var b = e.target.closest("[data-preset]"); if (!b) return; clockOverride = PRESETS[+b.getAttribute("data-preset")][0]; Array.prototype.forEach.call(this.children, function (x) { x.classList.toggle("on", x === b); }); renderAll(); toast("時刻を " + (clockOverride == null ? "いま" : hm(clockOverride)) + " にしました"); };
    $("thSeg").onclick = function (e) { var b = e.target.closest("[data-th]"); if (!b) return; S.th = +b.getAttribute("data-th"); save(); Array.prototype.forEach.call(this.children, function (x) { x.classList.toggle("on", x === b); }); renderAll(); };
    bindShare();
    $("resetBtn").onclick = function () { S = seed(); save(); clockOverride = null; viewPeriod = null; showAllReq = false; closeSheet(); renderAll(); showTab(role === "mgr" ? "ok" : "punch"); toast("デモを最初に戻しました"); };
  }
  $("menuBtn").addEventListener("click", openMenu);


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

  // ===== その他 =====
  function toast(msg) { var t = $("toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("on"); }, 2600); }
  document.addEventListener("keydown", function (e) { if (e.key !== "Escape") return; if ($("modal").classList.contains("on")) $("modal").classList.remove("on"); else closeSheet(); });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") renderAll(); });
  setInterval(renderPunch, 20000);
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) { try { navigator.serviceWorker.register("sw.js"); } catch (e) {} }

  load(); renderAll();
  window.KinkaDemo = { points: points, stage: curStage, alerts: alertsList };
})();
