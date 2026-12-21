/* キンカくん v3 — 1画面のカードをスワイプして打刻・申請・承認。
   きちんとした操作は最高に楽に、もれ・事後は手間をかけて、事前の修正はふつうに。データはこの端末だけ（デモ） */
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
  // デモは日勤（昼）と夜勤（夜）の2人分。データは別々に持つ
  var PERSONAS = {
    day: { key: "kinka-demo-v32-day", name: "デモ（日勤）", label: "日勤（昼）", short: "日勤", base: "基本（9-18）", today: "A（10-19）", alt: "在宅勤務（基本9-18）",
      plan: ["A（10-19）", "在宅勤務（基本9-18）", "基本（9-18）", "A（10-19）", "Q（8-17）", "基本（9-18）", "在宅勤務（基本9-18）", "R（8:30-17:30）"],
      favs: ["基本（9-18）", "A（10-19）", "在宅勤務（基本9-18）", "Q（8-17）", "R（8:30-17:30）"],
      presets: [[null, "いま"], [{ d: 0, m: 530 }, "8:50 出勤前"], [{ d: 0, m: 1110 }, "18:30 退勤前"], [{ d: 0, m: 1140 }, "19:00"], [{ d: 0, m: 1180 }, "19:40"]] },
    night: { key: "kinka-demo-v32-night", name: "デモ（夜勤）", label: "夜勤（夜）", short: "夜勤", base: "M（22-7）", today: "M（22-7）", alt: "L（21-6）",
      plan: ["M（22-7）", "L（21-6）", "M（22-7）", "N（23-8）", "M（22-7）", "K（20-5）"],
      favs: ["M（22-7）", "L（21-6）", "N（23-8）", "K（20-5）", "J（19-4）"],
      presets: [[null, "いま"], [{ d: 0, m: 1310 }, "21:50 出勤前"], [{ d: 1, m: 360 }, "翌6:00 退勤前"], [{ d: 1, m: 420 }, "翌7:00"], [{ d: 1, m: 460 }, "翌7:40"]] }
  };
  var PKEY = "kinka-persona", PER = PERSONAS.day;
  try { PER = PERSONAS[localStorage.getItem(PKEY)] || PERSONAS.day; } catch (e) {}
  KEY = PER.key; EMP.name = PER.name;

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

  var clockOverride = null; // デモの時計 { d: 何日後, m: 分 }
  function now() { var d = new Date(); if (clockOverride) { d.setDate(d.getDate() + clockOverride.d); d.setHours(Math.floor(clockOverride.m / 60), clockOverride.m % 60, 0, 0); } return d; }
  function nowMin() { var d = now(); return d.getHours() * 60 + d.getMinutes(); }
  function today() { return dstr(now()); }
  // いまの勤務の日：夜勤で日付をまたいだら、退勤するまでは前日の勤務
  function shiftDay() {
    var t = today(), y = dstr(addDays(toDate(t), -1)), yd = S && S.days[y], p = dp(yd);
    if (yd && yd.in != null && yd.out == null && p && p.kind === "shift" && p.e > 1440 && nowMin() < p.e - 1440 + 360) return y;
    return t;
  }
  function shiftMin(ds) { return nowMin() + (ds < today() ? 1440 : 0); }

  // ===== デモデータ（「申請が必要かも」はちょうど2件になるように作る） =====
  function blankDay(ds) { if (LIVE) return { pat: null, in: null, out: null }; return { pat: isOffDay(ds) ? null : PER.base, in: null, out: null }; }
  function seed() {
    var st = { days: {}, reqs: [], bal: { "有休": 4.5, "振休": 0, "シーズン休暇": 3.0 }, th: 10, best: 0 };
    var t = dstr(new Date()), p = periodOf(dstr(addDays(toDate(periodOf(t).s), -1))), np = nextPeriod(periodOf(t));
    var plan = PER.plan;
    var past = [], k = 0;
    for (var d = toDate(p.s); dstr(d) <= np.e; d = addDays(d, 1)) {
      var ds = dstr(d);
      st.days[ds] = blankDay(ds);
      if (isOffDay(ds)) continue;
      if (ds < t) {
        var pp = pat(plan[k % plan.length]);
        st.days[ds] = { pat: pp.id, in: pp.s - (k * 3) % 9, out: pp.e + (k * 2) % 6 };
        past.push(ds); k++;
      } else if (ds === t) st.days[ds].pat = PER.today;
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
      var s1 = past[n - 6], ap = pat(PER.alt); st.days[s1] = { pat: PER.alt, in: ap.s - 4, out: ap.e + 3 };
      R({ type: "シフト申請", date: s1, made: past[n - 8], timing: "事前", items: [{ date: s1, pat: PER.alt }], status: "承認" });
      var o1 = past[n - 7], d1 = st.days[o1], e1 = pat(d1.pat).e; d1.out = e1 + 60;
      R({ type: "時間外勤務申請", date: o1, made: o1, timing: "事前", sub: "予定後時間外勤務", from: e1, to: e1 + 60, msg: "納品前の確認のため", status: "承認" });
      var f1 = past[n - 5], fd = st.days[f1];
      R({ type: "打刻申請", date: f1, made: past[n - 3], timing: "事後", rows: [{ kind: "退勤", t: fd.out }], msg: "打刻を忘れたため", status: "承認" });
      var o2 = past[n - 8], d2 = st.days[o2], e2 = pat(d2.pat).e; d2.out = e2 + 40;
      R({ type: "時間外勤務申請", date: o2, made: past[n - 6], timing: "事後", sub: "予定後時間外勤務", from: e2, to: e2 + 40, msg: "クライアント対応のため", status: "承認" });
    }
    // 申請が必要かも③：休日に打刻（休日出勤の申請なし）
    var offs = Object.keys(st.days).filter(function (x) { return x < t && isOffDay(x); }).sort();
    if (offs.length) { var hp = pat(PER.base); st.days[offs[offs.length - 1]] = { pat: null, in: hp.s + 2, out: hp.s + 242 }; }
    if (fut.length > 4) R({ type: "シフト申請", date: fut[3], made: t, timing: "事前", items: [{ date: fut[3], pat: "有休" }], status: "申請中" });
    var ref = past[past.length - 1] || t;
    var te = pat(PER.today).e;
    R({ type: "時間外勤務申請", who: "メンバーA", date: ref, made: ref, timing: "事前", sub: "予定後時間外勤務", from: te, to: te + 90, status: "申請中" });
    R({ type: "打刻申請", who: "メンバーB", date: ref, made: t, timing: "事後", rows: [{ kind: "退勤", t: te + 5 }], msg: "打刻を忘れた：現場から直帰し、そのまま打刻を忘れていました", status: "申請中" });
    if (fut.length > 2) R({ type: "シフト申請", who: "メンバーC", date: fut[1], made: t, timing: "事前", items: [{ date: fut[1], pat: PER.alt }], status: "申請中" });
    st.best = stageOf(points(st).pts);
    return st;
  }
  var S;
  function load() { S = null; try { var raw = localStorage.getItem(KEY); if (raw) { S = JSON.parse(raw); if (S && S.days) return; } } catch (e) {} S = seed(); save(); }
  function day(ds) { if (!S.days[ds]) S.days[ds] = blankDay(ds); return S.days[ds]; }
  function save() { try { localStorage.setItem(LIVE ? LKEY : KEY, JSON.stringify(S)); } catch (e) {} }

  // ===== 計算 =====
  // 半休は休憩なしで4時間：午前休は終わりから4時間前に出勤、午後休は始まりから4時間で退勤
  function workWindow(p, half) {
    var s = p.s, e = p.e;
    if (half === "午前半休") s = Math.max(s, e - 240);
    if (half === "午後半休") e = Math.min(e, s + 240);
    return { s: s, e: e };
  }
  // 休憩：13〜14時が勤務の中にあればそこ、なければ始業から4時間後の1時間（夜勤など）
  // 休憩は1時間：日勤は13:00〜14:00、夜勤など13時台にかからない勤務は出勤の4時間後から1時間。半休の日は休憩なし
  function brkWin(p) { return p.s <= 780 && p.e >= 840 ? [780, 840] : [p.s + 240, p.s + 300]; }
  function schedLabel(d) { if (!d || !d.pat) return ""; return d.pat + (d.half ? "＋" + d.half : ""); }
  function approvedOT(ds) { return S.reqs.filter(function (r) { return r.who === EMP.name && r.date === ds && r.type === "時間外勤務申請" && r.status === "承認"; }).reduce(function (a, r) { return a + Math.max(0, r.to - r.from); }, 0); }
  function hasReq(ds, type, sub) { return S.reqs.some(function (r) { return r.who === EMP.name && r.date === ds && r.type === type && (!sub || r.sub === sub) && r.status !== "却下" && r.status !== "取り下げ"; }); }
  function holReq(ds) { var hit = null; S.reqs.forEach(function (r) { if (r.who === EMP.name && r.type === "シフト申請" && r.status !== "却下" && r.status !== "取り下げ") (r.items || []).forEach(function (it) { if (it.date === ds && it.pat === "休日出勤") hit = it; }); }); return hit; }
  function itemLabel(it) { return it.pat === "休日出勤" && it.s != null ? "休日出勤 " + hm(it.s) + "-" + hm(it.e) : shortPat(it.pat, it.half); }
  function pendingSchedFor(ds) { var hit = null; S.reqs.forEach(function (r) { if (r.who === EMP.name && r.type === "シフト申請" && (r.status === "申請中" || r.status === "確認中")) r.items.forEach(function (it) { if (it.date === ds) hit = it; }); }); return hit; }
  function calc(ds) {
    var d = S.days[ds] || {}, p = dp(d), r = { shotei: 0, ot: 0, brk: 0, total: 0, late: 0, early: 0, after: 0, before: 0 };
    if (!p || p.kind !== "shift" || p.s == null || d.in == null || d.out == null) return kotNums(d, r);
    var ww = workWindow(p, d.half), s = ww.s, e = ww.e, a = Math.max(d.in, s), b = Math.min(d.out, e), span = Math.max(0, b - a);
    var bw = brkWin(p), brk = d.half ? 0 : Math.max(0, Math.min(b, bw[1]) - Math.max(a, bw[0])); if (!d.half && brk === 0 && span > 360) brk = 60;
    r.brk = brk; r.shotei = Math.min(d.half ? 240 : 480, Math.max(0, span - brk));
    r.late = Math.max(0, d.in - s); r.early = Math.max(0, e - d.out); r.after = Math.max(0, d.out - e); r.before = Math.max(0, s - d.in);
    r.ot = approvedOT(ds); r.total = r.shotei + r.ot; return kotNums(d, r);
  }
  // 本番は勤革時が計算した時間（分）をそのまま使う
  function kotNums(d, r) { if (d && d.kot) { r.shotei = d.kot.assigned || 0; r.ot = d.kot.overtime || 0; r.brk = d.kot.breakTime || 0; r.total = d.kot.totalWork || 0; } return r; }
  function alertsList() {
    var out = [], sd = shiftDay(), th = S.th || 10;
    Object.keys(S.days).sort().reverse().forEach(function (ds) {
      if (ds >= sd) return;
      var d = S.days[ds], p = dp(d);
      if (d.in != null && d.out == null && !hasReq(ds, "打刻申請") && !(p && p.kind === "leave")) out.push({ kind: "fix", ds: ds, text: "退勤の打刻がありません", sub: jp(ds) + "の勤務" });
      if (d.in != null && !d.pat && !holReq(ds)) out.push({ kind: "hol", ds: ds, text: "休日出勤の申請がありません", sub: jp(ds) + "・休日に打刻があります" });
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
    (st || S).reqs.forEach(function (r) { if (r.who !== EMP.name || r.status === "却下" || r.status === "取り下げ") return; if (r.timing === "事前") P++; else if (r.timing === "事後") Q++; });
    return { pre: P, post: Q, pts: Math.max(0, P * 2 - Q) };
  }
  function stageOf(pts) { var s = 0; STAGES.forEach(function (x, i) { if (pts >= x.min) s = i; }); return s; }
  function curStage() { return Math.max(S.best || 0, stageOf(points().pts)); }
  function moodNow() {
    var t = shiftDay(), d = S.days[t];
    if (alertsList().length) return "worry";
    if (!d || !d.pat) return "sleepy";
    var g = points(); if (g.pre + g.post === 0) return "idle";
    return g.pre / (g.pre + g.post) >= 0.7 ? "happy" : "idle";
  }
  function timingFor(type, date) {
    if (type === "打刻申請") return "事後";
    var t = shiftDay();
    if (date > t) return "事前";
    if (date === t && type === "時間外勤務申請" && day(t).out == null) return "事前";
    if (date === t && type === "シフト申請" && day(t).in == null) return "事前";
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
  // キンカくんのひとこと（カードの「くわしく」で見せる）
  var lastSay = "";
  function say(t, jump) {
    lastSay = t;
    if (jump) { var k = document.querySelector("#swcard .cpic"); if (k) { k.classList.remove("jump"); void k.offsetWidth; k.classList.add("jump"); } }
  }
  function greet() {
    var t = shiftDay(), d = day(t), al = alertsList(), p = dp(d), m = shiftMin(t);
    if (role === "mgr") return say("右へフリックで承認、左で却下。");
    if (al.length) return say("打刻もれ・未申請が " + al.length + " 件。1件ずつ事情を書いて出してね。");
    if (!d.pat && d.in == null) return say(LIVE && !synced ? "勤革時から読み込み中…" : "今日はお休み。ゆっくりしてね。");
    if (d.in == null) return say("着いたら、右へフリックして出勤。");
    if (d.out == null && p && p.kind === "shift" && p.s != null && m >= workWindow(p, d.half).e - 60 && !hasReq(t, "時間外勤務申請", "予定後時間外勤務")) return say("残業しそう？ 退勤の前に申請すると「事前」になるよ。");
    if (d.out == null) return say("帰るときは右へフリックして退勤。");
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

  // =====================================================================
  //  画面：1枚のカードだけ。左右の端をタップで前後のカード、フリックで実行、まん中タップで切り替え・くわしく
  //  きちんとした操作（時間どおりの打刻・事前の申請）は最高に楽に。もれ・事後は手間を。事前の修正はふつうに
  // =====================================================================
  var viewPeriod = null, role = "emp", mode = "main", cur = 0, wk = null, otT = null, lv = null, dragging = false, flying = false, CARD = null, LIST = [];
  function renderPunch() { renderAll(); }
  function showTab() { renderAll(); }
  function renderAll() {
    if (!S) return;
    var sd = shiftDay(); day(sd); day(today());
    greet();
    if (!dragging && !flying) renderDeck();
    renderHead();
  }
  function softRender() { if (!S) return; if (mode === "main" && !dragging && !flying) renderAll(); else renderHead(); }
  function renderHead() {
    if ($("personaBtn")) $("personaBtn").textContent = role === "mgr" ? "上長" : PER.short;
    var n = alertsList().length; $("recDot").classList.toggle("hide", !n);
  }

  // --- 時計・予定の帯（くわしく） ---
  function clockHTML() {
    var d = now();
    return '<div class="clock">' + pad(d.getHours()) + ":" + pad(d.getMinutes()) + "<small>" + (d.getMonth() + 1) + "月" + d.getDate() + "日（" + WD[d.getDay()] + "）" + (clockOverride ? "・デモの時刻" : "") + (LIVE ? syncLabel() : "") + "</small></div>";
  }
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
    if (dd.in != null) { var e = dd.out != null ? dd.out : Math.max(m, dd.in); h += '<i class="tl-w" style="left:' + pos(dd.in) + ";width:" + wid(dd.in, e) + '"></i>'; }
    if (w && dd.out != null && dd.out > w.e) h += '<i class="tl-x" style="left:' + pos(w.e) + ";width:" + wid(w.e, dd.out) + '"></i>';
    if (dd.out == null && m >= a && m <= b) h += '<i class="tl-now" style="left:' + pos(m) + '"></i>';
    h += '</div><div class="tlax">';
    var step = b - a > 720 ? 240 : 180;
    for (var x = Math.ceil(a / step) * step; x <= b; x += step) h += '<span style="left:' + pos(x) + '">' + (x / 60 % 24) + "時</span>";
    return '<div class="tl">' + h + "</div></div>";
  }
  function weekTable() {
    var t = today(), td = toDate(t), mon = addDays(td, -((td.getDay() + 6) % 7)), al = alertsList().map(function (a) { return a.ds; }), h = '<table class="wk"><tr><th></th><th>予定</th><th>出勤</th><th>退勤</th><th>労働</th></tr>';
    for (var i = 0; i < 7; i++) {
      var ds = dstr(addDays(mon, i)), dd = S.days[ds] || (ds <= t ? null : blankDay(ds)), c = dd ? calc(ds) : null, wd = addDays(mon, i).getDay();
      h += '<tr class="' + (ds === t ? "tdy " : "") + (wd === 0 ? "sun " : wd === 6 ? "sat " : "") + (al.indexOf(ds) >= 0 ? "bad" : "") + '"><td class="dt">' + jp(ds) + "</td><td>" + esc(dd && dd.pat ? shortPat(dd.pat, dd.half) : "休日") + "</td><td>" + (dd && dd.in != null ? hm(dd.in) : "") + "</td><td>" + (dd && dd.out != null ? hm(dd.out) : (dd && dd.in != null && ds < shiftDay() ? '<b class="warn">なし</b>' : "")) + "</td><td>" + (c && c.total ? h2(c.total) + "h" : "") + "</td></tr>";
    }
    return h + "</table>";
  }
  function stLabel(s) { var c = s === "承認" ? "a" : s === "却下" || s === "取り下げ" ? "r" : s === "確認中" ? "q" : "p"; return '<span class="st ' + c + '"><i></i>' + esc(s) + "</span>"; }
  function reqDetail(r) {
    if (r.type === "時間外勤務申請") return (r.sub === "予定前時間外勤務" ? "早出 " : "残業 ") + hm(r.from) + "〜" + hm(r.to);
    if (r.type === "打刻申請") return r.rows.map(function (x) { return x.kind + " " + hm(x.t); }).join("、");
    if (r.type === "シフト申請") return r.items.map(function (it) { return (r.items.length > 1 ? jp(it.date) + " " : "") + itemLabel(it); }).join("、");
    return "";
  }
  function dateBox(ds) { var d = toDate(ds), w = d.getDay(); return '<span class="dbox' + (w === 0 ? " sun" : w === 6 ? " sat" : "") + '"><b>' + (d.getMonth() + 1) + "/" + d.getDate() + "</b>" + WD[w] + "</span>"; }
  function kinkaFace(mood) { return kinkaSVG(mood || moodNow(), curStage()); }

  // =====================================================================
  //  カードの並び
  //  社員：今日の打刻 → 打刻もれ（1件ずつ） → 残業（事前） → 1週間のシフト → 休み
  //  上長：承認待ち（1件ずつ）
  // =====================================================================
  function cards() {
    if (role === "mgr") { var pl = pendingList(); return pl.length ? pl.map(apprCard) : [emptyAppr()]; }
    if (mode === "week") return weekCards();
    // ふだん使う順に並べ、打刻もれ（事後）は最後にまとめる
    var out = [todayCard()];
    var oc = otCard(); if (oc) out.push(oc);
    out.push(weekEntryCard());
    out.push(leaveCard());
    var al = alertsList(); al.forEach(function (a, i) { var c = lapseCard(a); if (al.length > 1) c.short = "もれ" + (i + 1); out.push(c); });
    return out;
  }
  // card: { key, label, theme, pic, title, big, sub, right:{label,icon,stamp,fn}, left:{...}, center:{label,icon,fn}, info:function }
  function renderDeck() {
    LIST = cards(); if (cur >= LIST.length) cur = LIST.length - 1; if (cur < 0) cur = 0;
    var c = LIST[cur]; CARD = c;
    // 道のり：どこまで進めば終わりかを、最初から見せる
    $("route").className = "route" + (mode === "week" ? " wk" : "") + (role === "mgr" ? " mg" : "");
    $("route").innerHTML = (mode === "week" ? '<button type="button" class="rback" id="rBack" aria-label="1週間のシフトをやめる">✕</button><button type="button" class="rback rcal" id="rCal" aria-label="カレンダーで選ぶ">▦</button>' : "") + LIST.map(function (x, i) {
      return '<button type="button" data-go="' + i + '" class="rt' + (i === cur ? " on" : i < cur ? " past" : "") + (x.theme === "lapse" ? " red" : "") + (x.mark ? " mk" : "") + '"><i></i><span>' + (x.short || "") + "</span></button>";
    }).join("");
    $("barLabel").textContent = (c.label || "") + (LIST.length > 1 ? "　" + (cur + 1) + " / " + LIST.length : "") + (LIVE && c.key === "today" ? "　" + syncLabel().replace(/^・/, "") : "");
    var nx = LIST[cur + 1], pv = LIST[cur - 1];
    $("deck").innerHTML =
      (nx ? '<div class="swnext t-' + nx.theme + '"><div class="chead"><b>' + esc(nx.label || "") + "</b></div></div>" : "") +
      '<div class="swcard t-' + c.theme + '" id="swcard" tabindex="0" role="group" aria-label="' + esc((c.label || "") + " " + (c.title || "").replace(/<[^>]+>/g, "")) + '">' +
      '<div class="chead"><i class="hole"></i><b>' + esc(c.label || "") + "</b>" + (LIST.length > 1 ? "<span>" + (cur + 1) + " / " + LIST.length + "</span>" : "") + "</div>" +
      '<div class="cpic">' + (c.pic || "") + "</div>" +
      '<div class="cfoot"><p class="ctitle">' + (c.title || "") + "</p>" + (c.big ? '<p class="cbig">' + c.big + "</p>" : "") + (c.sub ? '<p class="csub">' + c.sub + "</p>" : "") + "</div>" +
      (c.info ? '<span class="cinfo" aria-hidden="true">i</span>' : "") +
      (c.right ? '<i class="stamp r"><span>' + (c.right.stamp || c.right.label) + "</span></i>" : "") + (c.left ? '<i class="stamp l"><span>' + (c.left.stamp || c.left.label) + "</span></i>" : "") +
      '<span class="edge l" aria-hidden="true">' + (pv ? "‹ " + plain(pv.short) : "") + '</span><span class="edge r" aria-hidden="true">' + (nx ? plain(nx.short) + " ›" : LIST.length > 1 ? "おわり" : "") + "</span></div>";
    var mid = c.center || (c.info ? { label: "くわしく", fn: function () { openInfo(c); } } : null);
    $("acts").innerHTML =
      btnL(c.left) + '<button type="button" class="act mid kk" id="actC"' + (mid ? "" : " disabled") + '><i>' + kinkaSVG(c.theme === "lapse" ? "worry" : "happy", curStage()) + "</i><span>" + (mid ? mid.label : "") + "</span></button>" + btnR(c.right);
    function btnL(a) { return a ? '<button type="button" class="act pill no" id="actL"><b>‹</b>' + a.label + "</button>" : '<span class="act pill ph"></span>'; }
    function btnR(a) { return a ? '<button type="button" class="act pill yes' + (a.tone ? " " + a.tone : "") + '" id="actR">' + a.label + "<b>›</b></button>" : '<span class="act pill ph"></span>'; }
    if ($("actL")) $("actL").onclick = function () { fly(-1); };
    if ($("actR")) $("actR").onclick = function () { fly(1); };
    $("actC").onclick = function () { if (mid) mid.fn(); };
    $("route").onclick = function (e) { if (e.target.closest("#rBack")) return endWeek(); if (e.target.closest("#rCal")) return openShiftCal(); var b = e.target.closest("[data-go]"); if (!b) return; var n = +b.getAttribute("data-go"); if (n !== cur) { var d = n > cur ? 1 : -1; cur = n; renderDeck(); $("swcard").classList.add(d > 0 ? "in-r" : "in-l"); } };
    var on = $("route").querySelector(".rt.on"); if (on && on.scrollIntoView) { var r = $("route"); r.scrollLeft = Math.max(0, on.offsetLeft - r.clientWidth / 2 + on.offsetWidth / 2); }
    bindCard($("swcard"), mid);
  }
  function plain(h) { return String(h || "").replace(/<small>/g, "（").replace(/<\/small>/g, "）").replace(/<[^>]+>/g, ""); }
  function go(d) {
    var n = cur + d; if (n < 0 || n >= LIST.length) { var el = $("swcard"); el.classList.remove("nudge-l", "nudge-r"); void el.offsetWidth; el.classList.add(d < 0 ? "nudge-l" : "nudge-r"); return; }
    cur = n; renderDeck(); var el2 = $("swcard"); el2.classList.add(d > 0 ? "in-r" : "in-l");
  }
  function bindCard(el, mid) {
    var sx = 0, sy = 0, dx = 0, dy = 0, drag = false, lock = "", t0 = 0;
    el.addEventListener("pointerdown", function (e) { drag = true; dragging = true; lock = ""; sx = e.clientX; sy = e.clientY; dx = dy = 0; t0 = Date.now(); el.style.transition = "none"; });
    el.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var x = e.clientX - sx, y = e.clientY - sy;
      if (!lock) { if (Math.abs(x) < 8 && Math.abs(y) < 8) return; lock = Math.abs(x) > Math.abs(y) ? "x" : "y"; try { el.setPointerCapture(e.pointerId); } catch (er) {} }
      if (lock === "y") { dy = y; if (y < 0) el.style.transform = "translateY(" + (y / 4) + "px)"; return; }
      if ((x > 0 && !CARD.right) || (x < 0 && !CARD.left)) x = x / 5;
      dx = x; el.style.transform = "translateX(" + dx + "px)";
      el.classList.toggle("tr", dx > 50 && !!CARD.right); el.classList.toggle("tl", dx < -50 && !!CARD.left);
    });
    function end(e) {
      if (!drag) return; drag = false; dragging = false;
      if (!lock && Date.now() - t0 < 600 && e && e.type === "pointerup") {
        // タップ：左右の端は前後のカード、まん中は切り替え・くわしく
        var r = el.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width;
        el.style.transform = "";
        if (fx < 0.28) return go(-1);
        if (fx > 0.72) return go(1);
        if (mid) mid.fn();
        return;
      }
      if (lock === "x" && dx > 100 && CARD.right) return fly(1);
      if (lock === "x" && dx < -100 && CARD.left) return fly(-1);
      if (lock === "y" && dy < -90 && CARD.info) { el.style.transform = ""; return openInfo(CARD); }
      el.style.transition = "transform .25s cubic-bezier(.2,.8,.2,1)"; el.style.transform = ""; el.classList.remove("tr", "tl");
    }
    el.addEventListener("pointerup", end); el.addEventListener("pointercancel", function () { end(null); });
  }
  function fly(dir) {
    var c = CARD, a = dir > 0 ? c.right : c.left, el = $("swcard"); if (!a || flying) return;
    if (a.check && !a.check()) { el.style.transition = "transform .25s"; el.style.transform = ""; el.classList.remove("tr", "tl"); return; }
    flying = true;
    // ハンコを「ポン」と押してから、カードを横へ送る
    el.classList.remove("tr", "tl"); void el.offsetWidth; el.classList.add(dir > 0 ? "tr" : "tl", "press");
    el.style.transition = "transform .12s"; el.style.transform = "translateX(" + dir * 12 + "px)";
    setTimeout(function () { el.style.transition = "transform .22s ease-in, opacity .22s"; el.style.transform = "translateX(" + dir * (innerWidth + 120) + "px)"; el.style.opacity = "0"; }, 200);
    setTimeout(function () { flying = false; a.fn(); }, 400);
  }
  document.addEventListener("keydown", function (e) {
    if ($("sheet").classList.contains("on") || $("modal").classList.contains("on") || /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || "")) return;
    if (e.key === "ArrowRight") fly(1); else if (e.key === "ArrowLeft") fly(-1);
    else if (e.key === "ArrowDown" || e.key === "PageDown") go(1); else if (e.key === "ArrowUp" || e.key === "PageUp") go(-1);
    else if (e.key === "Escape" && mode === "week") endWeek();
    else if (e.key === " " || e.key === "Enter") { if ($("actC")) { e.preventDefault(); $("actC").click(); } }
  });
  function openInfo(c) { if (c.info) openSheet('<h3>' + esc(c.label || "") + "</h3>" + c.info()); }

  // --- 今日の打刻：右で出勤 → 右で退勤。退勤前は左で残業（事前） ---
  function todayCard() {
    var sd = shiftDay(), dd = day(sd), p = dp(dd), m = shiftMin(sd), w = p && p.kind === "shift" && p.s != null ? workWindow(p, dd.half) : null, d = now();
    var hq = !dd.pat ? holReq(sd) : null;
    var clock = pad(d.getHours()) + ":" + pad(d.getMinutes()), plan = (w ? shortPat(dd.pat, dd.half) + "　" + hm(w.s) + "〜" + hm(w.e) : hq ? "休日出勤（申請中）" + hm(hq.s) + "〜" + hm(hq.e) : esc(schedLabel(dd) || "予定なし"));
    var info = function () {
      return '<p class="isay">' + esc(lastSay) + "</p>" + clockHTML() + '<div class="cmeta"><span>' + jp(sd) + (sd < today() ? "（前日からの勤務）" : "") + "</span><b>" + esc(schedLabel(dd) || "予定なし") + "</b></div>" + timeline(dd, m) + (w && p && !dd.half ? '<p class="cnote">休憩 ' + hm(brkWin(p)[0]) + "〜" + hm(brkWin(p)[1]) + "（1時間）</p>" : "") +
        '<div class="today"><div><span>予定</span><b>' + (w ? hm(w.s) + "〜" + hm(w.e) : "—") + '</b></div><div><span>出勤</span><b>' + (dd.in != null ? hm(dd.in) : "–") + '</b></div><div><span>退勤</span><b>' + (dd.out != null ? hm(dd.out) : "–") + "</b></div></div>" +
        '<h4 class="sh">今週の打刻</h4>' + weekTable() + '<button class="kpill" type="button" id="kotPill2" style="margin-top:12px;">' + kotPill() + "</button>";
    };
    if (sd === today() && dd.in == null) {
      var ys = dstr(addDays(toDate(sd), -1)), yd = S.days[ys];
      if (yd && yd.in != null && yd.out != null && yd.out > 1440 && nowMin() + 1440 - yd.out < 180) { sd = ys; dd = yd; }
    }
    var base = { key: "today", label: "今日の打刻", short: "打刻", info: function () { var h = info(); setTimeout(function () { if ($("kotPill2")) $("kotPill2").onclick = openKot; }, 0); return h; } };
    if (!dd.pat && dd.in == null && !LIVE) {
      var nx = null; for (var i = 1; i < 14 && !nx; i++) { var ds = dstr(addDays(toDate(sd), i)); if (day(ds).pat) nx = ds; }
      return Object.assign(base, { theme: "off", pic: kinkaFace("sleepy"), title: "今日はお休み", big: clock, sub: nx ? "次の勤務　" + jp(nx) + "　" + esc(shortPat(day(nx).pat)) : "",
        right: { label: "休日出勤", stamp: "休日出勤", tone: "ink", fn: function () { renderDeck(); openHolWork(sd); } } });
    }
    if (dd.in == null) return Object.assign(base, { theme: "in", pic: kinkaFace("happy"), title: "出勤", big: clock, sub: plan,
      right: { label: "出勤", icon: "→", stamp: "出勤", fn: function () { doPunch("in", sd); } } });
    if (dd.out == null) {
      var hasPre = hasReq(sd, "時間外勤務申請", "予定後時間外勤務");
      return Object.assign(base, { theme: "out", pic: kinkaFace("happy"), title: "退勤", big: clock, sub: plan + (dd.in != null ? "　出勤 " + hm(dd.in) : ""),
        right: { label: "退勤", icon: "→", stamp: "退勤", tone: "ink", fn: function () { doPunch("out", sd); } },
        left: w && !hasPre ? { label: "残業", icon: "＋", stamp: "残業", fn: function () { var k = indexOfKey("ot"); if (k >= 0) { cur = k; renderDeck(); } } } : null });
    }
    var c = calc(sd);
    return Object.assign(base, { theme: "done", pic: kinkaFace("happy"), title: "おつかれさま", big: hm(dd.in) + "–" + hm(dd.out), sub: "今日の勤務 " + dur(c.total || Math.max(0, dd.out - dd.in)),
      right: LIVE ? { label: "打ち直す", icon: "↻", stamp: "退勤", tone: "ink", fn: function () { doPunch("out", sd); } } : null });
  }
  function indexOfKey(k) { for (var i = 0; i < LIST.length; i++) if (LIST[i].key === k) return i; return -1; }
  function doPunch(kind, sd) {
    if (LIVE) { livePunch($("actR") || document.createElement("button")); return; }
    var dd = day(sd), p = dp(dd), m = shiftMin(sd);
    if (kind === "in") {
      dd.in = m; save(); kotLog("POST", "/daily-workings/timerecord/{employeeKey}", "出勤 " + hm(m) + " を打刻");
      say(p && p.kind === "shift" && p.s != null && m > workWindow(p, dd.half).s ? "出勤 " + hm(m) + "。予定より少しおそめ。" : "出勤 " + hm(m) + "。いってらっしゃい。", true);
      cur = 0; renderAll(); toast("出勤 " + hm(m) + " を打刻しました"); return;
    }
    dd.out = Math.max(m, dd.in + 1); save(); kotLog("POST", "/daily-workings/timerecord/{employeeKey}", "退勤 " + hm(dd.out) + " を打刻");
    cur = 0; renderAll(); say("おつかれさまでした。", true);
    if (!otPrompt(sd)) toast("退勤 " + hm(dd.out) + " を打刻しました");
  }
  // 予定より遅い退勤で、事前の残業申請がない → 事後の申請（手間あり）へ
  function otPrompt(t) {
    var dd = day(t), p = dp(dd);
    if (!p || p.kind !== "shift" || p.s == null || dd.out == null) return false;
    var after = Math.max(0, dd.out - workWindow(p, dd.half).e);
    if (after < (S.th || 10) || hasReq(t, "時間外勤務申請", "予定後時間外勤務")) return false;
    $("mbox").innerHTML = '<div class="bigpic sm">' + kinkaSVG("worry", curStage()) + '</div><h3>残業の申請が出ていません</h3><p class="d center">予定（' + hm(workWindow(p, dd.half).e) + "）より " + dur(after) + " 遅く退勤しました。<br>退勤のあとなので「事後」の申請です。時刻と理由を書いて出してください。</p>" +
      '<button class="btn warm" type="button" id="sumOt">事後の申請を書く</button><button class="btn" type="button" data-close="1" style="margin-top:8px;">あとで（打刻もれのカードに残ります）</button>';
    $("modal").classList.add("on");
    $("sumOt").onclick = function () { $("modal").classList.remove("on"); openLapse({ kind: "ot", sub2: "予定後時間外勤務", ds: t }); };
    return true;
  }

  // --- 今日の休日出勤：勤務時間をタップ → 申請して出勤（事前・理由なし） ---
  function openHolWork(sd) {
    var opts = favPats().map(function (id) { return pat(id); }).filter(function (x) { return x && x.kind === "shift" && x.s != null; }).slice(0, 4), k = 0;
    function draw() {
      openSheet('<h3>休日出勤</h3><p class="d">今日（' + jp(sd) + '）はお休みの日です。勤務時間を選ぶと、申請（事前）と出勤の打刻をまとめて行います。理由は不要です。</p>' + kotMap("シフト申請") +
        '<div class="chips" id="hwPick">' + opts.map(function (x, i) { return '<button type="button" class="chip' + (i === k ? " on" : "") + '" data-i="' + i + '">' + hm(x.s) + "〜" + hm(x.e) + "</button>"; }).join("") + "</div>" +
        '<button class="btn warm" type="button" id="hwGo" style="margin-top:14px;">申請して出勤</button><p class="cmsg center">メッセージ：' + MSG + "</p>");
      $("hwPick").onclick = function (e) { var b = e.target.closest("[data-i]"); if (!b) return; k = +b.getAttribute("data-i"); draw(); };
      $("hwGo").onclick = function () {
        var x = opts[k], it = { date: sd, pat: "休日出勤", s: x.s, e: x.e };
        submitReq({ id: uid(), type: "シフト申請", who: EMP.name, date: sd, items: [it], msg: MSG }, shiftText([it], MSG));
        if (LIVE) livePunch(document.createElement("button")); else doPunch("in", sd);
      };
    }
    draw();
  }
  // --- 休日出勤の事後申請（手間あり：時刻2つ・理由・事情・確認） ---
  var LAPSE_HOL = ["急な対応", "締切・納品", "立会い・イベント", "その他"];
  function openLapseHol(a) {
    var ds = a.ds, dd = day(ds), st = { s: null, e: null, cat: "", txt: "", ok: false };
    function draw() {
      var h = '<h3>休日出勤（事後の申請）</h3><p class="lapsewarn"><b>事後の申請です。</b>休日に打刻があり、申請が出ていません。勤務した時間を自分で入れて、事情をくわしく書いてください。次からは前の週の「1週間のシフト」で事前に出すと、この手間はなくなります。</p>' + kotMap("シフト申請");
      h += '<div class="lstep"><span class="no">1</span><div><b>対象の日</b><p>' + jp(ds) + '</p><p class="ref">出勤 ' + (dd.in != null ? hm(dd.in) : "なし") + "　退勤 " + (dd.out != null ? hm(dd.out) : "なし") + "</p></div></div>";
      h += '<div class="lstep"><span class="no">2</span><div><b>勤務の終了<em>必須</em></b><div class="trow"><span class="tfix">' + (dd.in != null ? hm(dd.in) : "—") + '</span><span>〜</span><input type="time" class="tin" id="hE" step="60"' + (st.e != null ? ' value="' + hhmmColon(st.e) + '"' : "") + '></div><p class="ref">開始は出勤の打刻（' + (dd.in != null ? hm(dd.in) : "なし") + "）です</p></div></div>";
      h += '<div class="lstep"><span class="no">3</span><div><b>理由<em>必須</em></b><div class="chips sm" id="lCat">' + LAPSE_HOL.map(function (c) { return '<button type="button" class="chip' + (st.cat === c ? " on" : "") + '" data-c="' + c + '">' + c + "</button>"; }).join("") + "</div></div></div>";
      h += '<div class="lstep"><span class="no">4</span><div><b>くわしい事情<em>必須・15文字以上</em></b><textarea class="tin" id="lTxt" rows="3" maxlength="200" placeholder="例：取引先のシステム障害の連絡があり、復旧の対応をしました">' + esc(st.txt) + '</textarea><p class="ref" id="lCnt"></p></div></div>';
      h += '<label class="lcheck"><input type="checkbox" id="lOk"' + (st.ok ? " checked" : "") + '> 内容に間違いがないことを確認しました</label><button class="btn warm" type="button" id="lGo" disabled>事後で申請する</button>';
      openSheet(h);
      $("lCat").onclick = function (e) { var b = e.target.closest("[data-c]"); if (!b) return; st.cat = b.getAttribute("data-c"); Array.prototype.forEach.call(this.children, function (c) { c.classList.toggle("on", c === b); }); valid(); };
      ["hE", "lTxt"].forEach(function (id) { $(id).oninput = valid; $(id).onchange = valid; }); $("lOk").onchange = valid;
      $("lGo").onclick = function () {
        valid(); if (this.disabled) return;
        var it = { date: ds, pat: "休日出勤", s: st.s, e: st.e }, msg = st.cat + "：" + st.txt;
        submitReq({ id: uid(), type: "シフト申請", who: EMP.name, date: ds, items: [it], msg: msg }, shiftText([it], msg));
      };
      valid();
    }
    function tv(id) { var v = $(id).value; return v ? +v.slice(0, 2) * 60 + +v.slice(3, 5) : null; }
    function valid() {
      st.s = dd.in; st.e = tv("hE"); if (st.s != null && st.e != null && st.e <= st.s) st.e += 1440;
      st.txt = $("lTxt").value.trim(); st.ok = $("lOk").checked; var n = st.txt.length;
      $("lCnt").textContent = n + " / 15文字" + (n >= 15 ? "　OK" : ""); $("lCnt").classList.toggle("good", n >= 15);
      $("lGo").disabled = !(st.s != null && st.e != null && st.cat && n >= 15 && st.ok);
    }
    draw();
  }

  // --- 打刻もれ：右で「事後の申請を書く」（手間あり）、左で次へ ---
  function lapseCard(a) {
    var fix = a.kind === "fix";
    var hol = a.kind === "hol";
    return { key: "lapse", label: "打刻もれ・未申請", short: "もれ", theme: "lapse", pic: kinkaFace("worry"), title: hol ? "休日出勤の申請なし" : fix ? "退勤の打刻なし" : a.sub2 === "予定前時間外勤務" ? "早出の申請なし" : "残業の申請なし",
      big: jp(a.ds), sub: hol ? "シフト申請（事後）が必要です" : fix ? "打刻申請（事後）が必要です" : esc(a.text) + "・事後の申請が必要です",
      right: { label: "申請を書く", icon: "✎", stamp: "申請", fn: function () { renderDeck(); if (hol) openLapseHol(a); else openLapse(a); } },
      left: { label: "あとで", icon: "›", stamp: "あとで", fn: function () { go(1); } },
      info: function () { var dd = day(a.ds), p = dp(dd), w = p && p.s != null ? workWindow(p, dd.half) : null; return '<p class="isay">事後の申請は、時刻を自分で入れて、理由と事情を書きます。時間どおりの打刻・事前の申請なら、この手間はありません。</p><div class="today"><div><span>予定</span><b>' + (w ? hm(w.s) + "〜" + hm(w.e) : "—") + '</b></div><div><span>出勤</span><b>' + (dd.in != null ? hm(dd.in) : "–") + '</b></div><div><span>退勤</span><b>' + (dd.out != null ? hm(dd.out) : "–") + "</b></div></div>"; } };
  }

  // --- 残業（事前）：まん中タップで時刻を切り替え、右で申請（理由は不要） ---
  // 残業は何時間でも：まん中タップで30分ずつ延ばす、左で終わりの時刻を直接入れる
  var OT_MAX = 12 * 60;
  function otCard() {
    var sd = shiftDay(), dd = day(sd), p = dp(dd);
    if (dd.out != null || !p || p.kind !== "shift" || p.s == null || hasReq(sd, "時間外勤務申請", "予定後時間外勤務")) return null;
    var w = workWindow(p, dd.half);
    if (otT == null || otT <= w.e || otT > w.e + OT_MAX) otT = w.e + 60;
    return { key: "ot", label: "残業（事前）", short: "残業", theme: "ot", pic: '<div class="bignum">' + hm(otT) + "<small>まで（" + dur(otT - w.e) + "）</small></div>", title: "残業を申請", big: "", sub: jp(sd) + "　" + hm(w.e) + "〜" + hm(otT),
      center: { label: "＋30分", fn: function () { otT = otT + 30 > w.e + OT_MAX ? w.e + 30 : otT + 30; renderDeck(); } },
      right: { label: "申請", stamp: "申請", fn: function () {
        var r = { id: uid(), type: "時間外勤務申請", who: EMP.name, date: sd, sub: "予定後時間外勤務", from: w.e, to: otT, msg: MSG };
        cur = 0; submitReq(r, otText(sd, "予定後時間外勤務", w.e, otT, MSG)); otT = null;
      } },
      left: { label: "時刻を入れる", stamp: "時刻", fn: function () { renderDeck(); openOtTime(w); } },
      info: function () { return '<p class="isay">まん中をタップするたびに30分ずつ延びます（最大12時間）。左の「時刻を入れる」で終わりの時刻を直接えらべます。理由は不要です（メッセージ：' + MSG + "）。退勤のあとに出すと「事後」になり、時刻と事情を書く必要があります。</p>"; } };
  }
  function openOtTime(w) {
    var v = otT;
    function draw() {
      openSheet('<h3>残業の終わり</h3><p class="d">予定の終わり ' + hm(w.e) + ' から、何時までにしますか。</p>' +
        '<div class="otbig"><button type="button" class="stp" id="otM">−30分</button><b>' + hm(v) + "<small>" + dur(v - w.e) + "</small></b>" + '<button type="button" class="stp" id="otP">＋30分</button></div>' +
        '<div class="chips center" id="otQ" style="margin-top:12px;">' + [1, 2, 3, 4, 5, 6, 8].map(function (h) { return '<button type="button" class="chip' + (v - w.e === h * 60 ? " on" : "") + '" data-h="' + h + '">＋' + h + "時間</button>"; }).join("") + "</div>" +
        '<div class="mrow" style="margin-top:12px;"><span class="grp">時刻を直接入れる</span><input type="time" class="tin" id="otIn" step="300" value="' + hhmmColon(v) + '"></div>' +
        '<button class="btn primary" type="button" id="otOk" style="margin-top:12px;">' + hm(v) + " までで決める</button>");
      $("otM").onclick = function () { if (v - 30 > w.e) { v -= 30; draw(); } };
      $("otP").onclick = function () { if (v + 30 <= w.e + OT_MAX) { v += 30; draw(); } };
      $("otQ").onclick = function (e) { var b = e.target.closest("[data-h]"); if (!b) return; v = w.e + 60 * +b.getAttribute("data-h"); draw(); };
      $("otIn").onchange = function () { var x = this.value; if (!x) return; var m = +x.slice(0, 2) * 60 + +x.slice(3, 5); while (m <= w.e) m += 1440; if (m > w.e + OT_MAX) { toast("12時間までにしてください"); return; } v = m; draw(); };
      $("otOk").onclick = function () { otT = v; closeSheet(); renderDeck(); };
    }
    draw();
  }

  // --- 1週間のシフト：右で始める → 1日ずつ（右：このまま／左：有休／まん中：変える）→ まとめて申請 ---
  function favPats() {
    // ☆で決めた「いつものシフト」があればそれを使う（なければよく使う順）
    if (S.pins && S.pins.length) return S.pins.filter(function (id) { return !!pat(id); });
    var cnt = {}; Object.keys(S.days).forEach(function (ds) { var x = S.days[ds].pat; if (x && pat(x) && pat(x).kind === "shift") cnt[x] = (cnt[x] || 0) + 1; });
    var arr = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; });
    PER.favs.forEach(function (x) { if (arr.indexOf(x) < 0) arr.push(x); });
    return arr.slice(0, 5);
  }
  function weekEntryCard() {
    var s = dstr(addDays(toDate(shiftDay()), 1)), e = dstr(addDays(toDate(s), 6));
    return { key: "week", label: "1週間のシフト", short: "シフト", theme: "week", pic: '<div class="bignum sm">' + (toDate(s).getMonth() + 1) + "/" + toDate(s).getDate() + "<small>〜" + (toDate(e).getMonth() + 1) + "/" + toDate(e).getDate() + "</small></div>",
      title: "シフトを変える", big: "", sub: "右：1日ずつ7日分　左：カレンダーで選ぶ",
      right: { label: "はじめる", icon: "→", stamp: "はじめる", fn: function () { startWeek(); } },
      left: { label: "カレンダー", stamp: "カレンダー", fn: function () { renderDeck(); openShiftCal(); } },
      info: function () { return '<p class="isay">右で「1日ずつ」、左で「カレンダー」から選べます。どちらも最後にまとめて申請します（理由は不要）。</p>'; } };
  }
  function startWeek(from) {
    var list = [], d = toDate(from || dstr(addDays(toDate(shiftDay()), 1)));
    for (var i = 0; i < 7; i++) list.push(dstr(addDays(d, i)));
    wk = { list: list, ch: {} }; mode = "week"; cur = 0; renderAll();
  }
  function okey(o) { return (o.pat || "") + "|" + (o.half || "") + "|" + (o.s == null ? "" : o.s); }
  function weekOptions(ds) {
    var dd = day(ds), cur0 = dd.pat, o = [{ pat: cur0 || null, half: dd.half || "" }];
    if (!cur0) {
      // 休日 → 休日出勤（よく使う勤務時間で）
      favPats().slice(0, 4).forEach(function (id) { var x = pat(id); if (x && x.kind === "shift" && x.s != null) o.push({ pat: "休日出勤", half: "", s: x.s, e: x.e, base: id }); });
      return o;
    }
    favPats().forEach(function (id) { if (id !== cur0) o.push({ pat: id, half: "" }); });
    if (pat(cur0) && pat(cur0).kind === "shift") { o.push({ pat: cur0, half: "午前半休" }); o.push({ pat: cur0, half: "午後半休" }); }
    o.push({ pat: "有休", half: "" });
    return o;
  }
  function pinBadge(o, off) {
    var pins = favPats();
    if (off) return o.pat === "休日出勤" ? "" : '<p class="pinb">まん中タップで休日出勤</p>';
    var k = o.half ? -1 : pins.indexOf(o.pat);
    return '<p class="pinb">' + (k >= 0 ? "★ いつものシフト " + (k + 1) + " / " + pins.length : o.pat === "有休" || o.half ? "休み" : "一覧から選んだシフト") + "</p>";
  }
  function weekCards() {
    var out = wk.list.map(function (ds) {
      var dd = day(ds), ch = wk.ch[ds], show = ch ? ch : { pat: dd.pat || null, half: dd.half || "" }, x = pat(show.pat), hol = show.pat === "休日出勤";
      var w = hol ? { s: show.s, e: show.e } : x && x.kind === "shift" ? workWindow(x, show.half) : null;
      var off = !dd.pat, d0 = toDate(ds);
      var name = !show.pat ? "休日" : hol ? "休日出勤" : shortPat(show.pat, show.half);
      return { key: "wd", label: "1週間のシフト", short: (d0.getMonth() + 1) + "/" + d0.getDate() + "<small>" + WD[d0.getDay()] + "</small>", mark: !!ch,
        theme: ch ? (hol ? "hol" : show.pat === "有休" || show.half ? "leave" : "weekch") : off ? "off" : "week",
        pic: '<div class="bignum' + (name.length > 6 ? " md" : "") + '">' + esc(name) + "</div>" + pinBadge(show, off), title: jp(ds), big: "",
        sub: (ch ? "変更：" + esc(off ? "休日" : shortPat(dd.pat, dd.half)) + " → " + esc(name) : off ? "お休みの日（まん中で休日出勤）" : "いまの予定のまま") + (w ? "　" + hm(w.s) + "〜" + hm(w.e) : ""),
        center: { label: off ? "休日出勤" : "★いつもの", fn: function () { var o = weekOptions(ds), k = 0; o.forEach(function (y, i) { if (okey(y) === okey(show)) k = i; }); var nx = o[(k + 1) % o.length]; if (okey(nx) === okey({ pat: dd.pat || null, half: dd.half || "" })) delete wk.ch[ds]; else wk.ch[ds] = nx; renderDeck(); } },
        right: { label: ch ? "決定" : "このまま", stamp: ch ? "決定" : "OK", fn: function () { cur++; renderDeck(); } },
        left: { label: "全シフト", stamp: "一覧", fn: function () { renderDeck(); openPatPicker(ds, function (o) { if (okey(o) === okey({ pat: dd.pat || null, half: dd.half || "" })) delete wk.ch[ds]; else wk.ch[ds] = o; closeSheet(); renderDeck(); }); } } };
    });
    out.push(weekSummaryCard());
    return out;
  }
  function weekSummaryCard() {
    var ds = Object.keys(wk.ch).sort(), need = 0;
    ds.forEach(function (x) { var c = wk.ch[x]; if (c.pat === "有休") need += 1; else if (c.half) need += 0.5; });
    var short = (S.bal || {})["有休"] != null && need > S.bal["有休"];
    var list = ds.map(function (x) { return jp(x).replace(/（.*/, "") + " " + itemLabel(wk.ch[x]).replace(/^休日出勤 /, "休日出勤"); }).join("・");
    var c = { key: "wsum", label: "1週間のシフト", short: "申請", theme: ds.length ? "week" : "done", pic: ds.length ? '<div class="bignum">' + ds.length + "<small>日を変更</small></div>" : kinkaFace("happy"),
      title: ds.length ? "まとめて申請" : "変更なし", big: "", sub: ds.length ? esc(list) + (short ? "　※有休が足りません" : "") : "この1週間は予定どおり。申請はいりません",
      info: ds.length ? function () { return '<ul class="wsum">' + ds.map(function (x) { var y = wk.ch[x]; return "<li><b>" + jp(x) + "</b><span>" + esc(shortPat(day(x).pat, day(x).half) || "休日") + " → <em>" + esc(itemLabel(y)) + "</em></span></li>"; }).join("") + '</ul><p class="cmsg">メッセージ：' + MSG + "（理由は不要）</p>"; } : null,
      left: { label: ds.length ? "やり直す" : "おわる", icon: ds.length ? "↺" : "✕", stamp: ds.length ? "やり直す" : "おわる", fn: function () { if (ds.length) { cur = 0; renderDeck(); } else endWeek(); } } };
    c.right = ds.length ? { label: "申請", icon: "✓", stamp: "申請", check: function () { if (short) toast("有休の残りが足りません"); return !short; }, fn: function () {
      var items = itemsFrom(wk.ch);
      var r = { id: uid(), type: "シフト申請", who: EMP.name, date: ds[0], items: items, msg: MSG };
      endWeek(true); submitReq(r, shiftText(items, MSG));
    } } : { label: "次の週", icon: "→", stamp: "次の週", fn: function () { startWeek(dstr(addDays(toDate(wk.list[6]), 1))); } };
    return c;
  }
  function itemsFrom(ch) { return Object.keys(ch).sort().map(function (x) { var y = ch[x]; return y.half ? { date: x, pat: y.pat, half: y.half, halfType: "有休" } : y.pat === "休日出勤" ? { date: x, pat: "休日出勤", s: y.s, e: y.e } : { date: x, pat: y.pat }; }); }
  function needLeave(ch) { var n = 0; Object.keys(ch).forEach(function (x) { var c = ch[x]; if (c.pat === "有休") n += 1; else if (c.half) n += 0.5; }); return n; }
  function optLabel(o) { return !o.pat ? "休日" : o.pat === "休日出勤" ? "休日出勤" : shortPat(o.pat, o.half); }
  function optTime(o) { if (o.pat === "休日出勤") return hm(o.s) + "〜" + hm(o.e); var x = pat(o.pat); if (!x || x.kind !== "shift" || x.s == null) return ""; var w = workWindow(x, o.half); return hm(w.s) + "〜" + hm(w.e); }
  // --- シフトをカレンダーで選ぶ（1週間のカードと同じ変更を共有。最後にまとめて申請） ---
  function openShiftCal() {
    var ch = mode === "week" && wk ? wk.ch : {}, t = shiftDay(), base = toDate(dstr(addDays(toDate(t), 1)));
    var st = { y: base.getFullYear(), m: base.getMonth(), sel: "" };
    function cur0(ds) { var d = day(ds); return { pat: d.pat || null, half: d.half || "" }; }
    function cal() {
      var first = new Date(st.y, st.m, 1), lead = (first.getDay() + 6) % 7, days = new Date(st.y, st.m + 1, 0).getDate(), h = "";
      h += ["月", "火", "水", "木", "金", "土", "日"].map(function (w, i) { return '<div class="cw' + (i === 5 ? " sat" : i === 6 ? " sun" : "") + '">' + w + "</div>"; }).join("");
      for (var i = 0; i < lead; i++) h += '<div class="cd blank"></div>';
      for (var dd = 1; dd <= days; dd++) {
        var ds = dstr(new Date(st.y, st.m, dd)), d = S.days[ds] || blankDay(ds), past = ds <= t, pend = pendingSchedFor(ds), c = ch[ds];
        var cls = "cd" + (!d.pat ? " off" : "") + (past ? " past" : "") + (ds === st.sel ? " sel" : "") + (pend ? " pend" : "") + (c ? " chg" : "");
        h += '<button type="button" class="' + cls + '" data-cd="' + ds + '"' + (past || pend ? " disabled" : "") + "><b>" + dd + "</b><span>" + esc(c ? optLabel(c) : pend ? "→" + itemLabel(pend) : shortPat(d.pat, d.half) || "休") + "</span></button>";
      }
      return h;
    }
    function draw() {
      var n = Object.keys(ch).length, h = '<h3>シフトをカレンダーで選ぶ</h3>' + kotMap("スケジュール申請");
      h += '<div class="period"><button type="button" id="cPrev">‹</button><b>' + st.y + "年" + (st.m + 1) + '月</b><button type="button" id="cNext">›</button></div><div class="cal">' + cal() + "</div>";
      if (st.sel) {
        var o = weekOptions(st.sel), now0 = ch[st.sel] || cur0(st.sel);
        if (day(st.sel).pat && !o.some(function (x) { return x.pat === "有休"; })) o.push({ pat: "有休", half: "" });
        h += '<div class="cpanel"><div class="cphead"><b>' + jp(st.sel) + "</b><span>いま：" + esc(optLabel(cur0(st.sel))) + '</span></div><div class="chips center" id="scOpt" style="margin-top:10px;">' +
          o.map(function (x, i) { var t2 = optTime(x); return '<button type="button" class="chip' + (okey(x) === okey(now0) ? " on" : "") + '" data-o="' + i + '">' + (i === 0 ? "このまま" : esc(optLabel(x))) + (t2 ? "<small>" + t2 + "</small>" : "") + "</button>"; }).join("") +
          (ch[st.sel] && !o.some(function (x) { return okey(x) === okey(ch[st.sel]); }) ? '<button type="button" class="chip on" disabled>' + esc(optLabel(ch[st.sel])) + "<small>" + optTime(ch[st.sel]) + "</small></button>" : "") +
          '<button type="button" class="chip all" id="scAll">全シフト一覧 ›</button></div></div>';
        st.opts = o;
      } else h += '<p class="d center" style="margin-top:10px;">変えたい日をタップ（何日でも選べます）</p>';
      if (n) h += '<ul class="wsum" style="margin-top:12px;">' + Object.keys(ch).sort().map(function (x) { return "<li><b>" + jp(x) + "</b><span>" + esc(optLabel(cur0(x))) + " → <em>" + esc(itemLabel(itemsFrom({ x: ch[x] }).map(function (it) { it.date = x; return it; })[0])) + "</em></span></li>"; }).join("") + "</ul>";
      h += '<button class="btn warm" type="button" id="scGo" style="margin-top:12px;"' + (n ? "" : " disabled") + ">" + (n ? n + "日の変更をまとめて申請" : "日を選んでください") + '</button><p class="cmsg center">理由は不要です（メッセージ：' + MSG + "）</p>";
      openSheet(h);
      $("cPrev").onclick = function () { st.m--; if (st.m < 0) { st.m = 11; st.y--; } draw(); };
      $("cNext").onclick = function () { st.m++; if (st.m > 11) { st.m = 0; st.y++; } draw(); };
      document.querySelector(".cal").onclick = function (e) { var b = e.target.closest("[data-cd]"); if (!b || b.disabled) return; st.sel = b.getAttribute("data-cd"); draw(); };
      if ($("scAll")) $("scAll").onclick = function (e) { e.stopPropagation(); var d0 = st.sel; openPatPicker(d0, function (x) { if (okey(x) === okey(cur0(d0))) delete ch[d0]; else ch[d0] = x; draw(); if (mode === "week") renderDeck(); }, draw); };
      if ($("scOpt")) $("scOpt").onclick = function (e) { var b = e.target.closest("[data-o]"); if (!b) return; var x = st.opts[+b.getAttribute("data-o")]; if (okey(x) === okey(cur0(st.sel))) delete ch[st.sel]; else ch[st.sel] = x; draw(); if (mode === "week") renderDeck(); };
      $("scGo").onclick = function () {
        if (!Object.keys(ch).length) return;
        if ((S.bal || {})["有休"] != null && needLeave(ch) > S.bal["有休"]) { toast("有休の残りが足りません"); return; }
        var items = itemsFrom(ch);
        if (mode === "week") endWeek(true);
        submitReq({ id: uid(), type: "シフト申請", who: EMP.name, date: items[0].date, items: items, msg: MSG }, shiftText(items, MSG));
      };
    }
    draw();
  }
  // --- 全シフト一覧（☆で「いつものシフト」に固定） ---
  function openPatPicker(ds, onPick, onBack) {
    var edit = !ds, dd = edit ? {} : day(ds), off = !edit && !dd.pat;
    function opt(p) { return off ? { pat: "休日出勤", half: "", s: p.s, e: p.e } : { pat: p.id, half: "" }; }
    function row(p) {
      var pin = (S.pins || favPats()).indexOf(p.id) >= 0, t = p.kind === "shift" ? hm(p.s) + "〜" + hm(p.e) : p.bal && S.bal && S.bal[p.bal] != null ? "残 " + S.bal[p.bal] + "日" : "";
      return '<div class="prow"><button type="button" class="pp" data-p="' + esc(p.id) + '"><b>' + esc(p.name) + "</b><span>" + t + "</span></button>" + (p.kind === "shift" ? '<button type="button" class="pin' + (pin ? " on" : "") + '" data-pin="' + esc(p.id) + '" aria-label="いつものシフトに固定">' + (pin ? "★" : "☆") + "</button>" : "") + "</div>";
    }
    function draw() {
      var sh = PATTERNS.filter(function (p) { return p.kind === "shift"; }), pins = favPats();
      var g = [["いつものシフト（★）", sh.filter(function (p) { return pins.indexOf(p.id) >= 0; })],
        ["朝から（〜11時台）", sh.filter(function (p) { return !p.home && p.s < 720 && pins.indexOf(p.id) < 0; })],
        ["昼から（12時〜19時台）", sh.filter(function (p) { return !p.home && p.s >= 720 && p.s < 1200 && pins.indexOf(p.id) < 0; })],
        ["夜勤（20時〜）", sh.filter(function (p) { return !p.home && p.s >= 1200 && pins.indexOf(p.id) < 0; })],
        ["在宅", sh.filter(function (p) { return p.home && pins.indexOf(p.id) < 0; })]];
      if (!off && !edit) g.push(["休み", PATTERNS.filter(function (p) { return p.kind === "leave" && p.id !== "欠勤"; })], ["そのほか", PATTERNS.filter(function (p) { return p.kind === "other" && p.id !== "休日出勤" && p.id !== "継続（翌日）"; })]);
      var h = (onBack ? '<button type="button" class="sback" id="ppBack">‹ カレンダーへ</button>' : "") + (edit ? '<h3>いつものシフト（★）</h3><p class="d">ふだん使うシフトに★を付けてください。1週間のシフトで、まん中のキンカくんをタップすると★のシフトが順に出ます（いま ' + pins.length + " 個）。</p>" :
        "<h3>" + jp(ds) + (off ? " の休日出勤" : " のシフト") + '</h3><p class="d">' + (off ? "お休みの日です。選んだ勤務時間で「休日出勤」として申請します。" : "全 " + sh.length + " 種類から選べます。") + "　☆を押すと「いつものシフト」に固定され、まん中タップの切り替えにも出ます。</p>");
      g.forEach(function (x) { if (x[1].length) h += '<h4 class="sh">' + x[0] + '</h4><div class="plist">' + x[1].map(row).join("") + "</div>"; });
      openSheet(h);
      $("sheetBody").onclick = function (e) {
        var pn = e.target.closest("[data-pin]");
        if (pn) { var id = pn.getAttribute("data-pin"), list = (S.pins && S.pins.length ? S.pins : favPats()).slice(), k = list.indexOf(id); if (k >= 0) { if (list.length <= 1) return toast("1つは残してください"); list.splice(k, 1); } else list.push(id); S.pins = list; save(); var y = $("sheet").scrollTop; draw(); $("sheet").scrollTop = y; return; }
        var b = e.target.closest("[data-p]"); if (b && edit) { var q = $("sheetBody").querySelector('[data-pin="' + b.getAttribute("data-p") + '"]'); if (q) q.click(); return; }
        if (b) { $("sheetBody").onclick = null; var p = pat(b.getAttribute("data-p")); onPick(opt(p)); return; }
        if (e.target.closest("#ppBack")) { $("sheetBody").onclick = null; onBack(); }
      };
    }
    draw();
  }
  function endWeek(silent) { mode = "main"; wk = null; cur = indexOfKey("week"); if (cur < 0) cur = 0; if (!silent) renderAll(); }
  function shiftText(items, msg) {
    return items.map(function (it) {
      var x = pat(it.pat);
      return "【スケジュール申請】" + it.date.replace(/-/g, "/") + "\nパターン：" + it.pat + (x && x.kind === "shift" ? "（" + hhmm(x.s) + "-" + hhmm(x.e) + "）" : it.s != null ? "（" + hhmm(it.s) + "-" + hhmm(it.e) + "）" : "") + (it.half ? "\n半休種別：" + it.half + "（有休）" : "");
    }).join("\n") + "\n申請メッセージ：" + msg;
  }

  // --- 休み：まん中タップで 有休→午前休→午後休、ボタンで日付、右で申請（理由は不要） ---
  function leaveCard() {
    var days = []; for (var i = 1; days.length < 40 && i < 80; i++) { var ds = dstr(addDays(toDate(shiftDay()), i)); var d = day(ds); if (d.pat && dp(d) && dp(d).kind === "shift" && !pendingSchedFor(ds)) days.push(ds); }
    if (!days.length) return { key: "leave", label: "休み", short: "休み", theme: "leave", pic: '<div class="bignum sm">有休</div>', title: "休みを申請", big: "", sub: "カレンダーから日を選ぶ　有休の残り " + (S.bal && (S.bal || {})["有休"] != null ? S.bal["有休"] + "日" : "—"),
      right: { label: "日を選ぶ", icon: "▦", stamp: "日付", fn: function () { renderDeck(); openLeave(); } } };
    if (!lv || days.indexOf(lv.date) < 0) lv = { date: days[0], kind: "有休" };
    var dd = day(lv.date), x = dp(dd), w = lv.kind === "有休" ? null : workWindow(x, lv.kind);
    var name = lv.kind === "有休" ? "有休（1日）" : lv.kind === "午前半休" ? "午前休" : "午後休";
    return { key: "leave", label: "休み", short: "休み", theme: "leave", pic: '<div class="bignum sm">' + (toDate(lv.date).getMonth() + 1) + "/" + toDate(lv.date).getDate() + "<small>（" + WD[toDate(lv.date).getDay()] + "）</small></div>",
      title: name, big: "", sub: (w ? "勤務 " + hm(w.s) + "〜" + hm(w.e) + "　" : "") + "有休の残り " + ((S.bal || {})["有休"] != null ? S.bal["有休"] + "日" : "—"),
      center: { label: "日・種類", icon: "↻", fn: function () { var ks = ["有休", "午前半休", "午後半休"], k = ks.indexOf(lv.kind); if (k < ks.length - 1) lv.kind = ks[k + 1]; else { lv.kind = "有休"; lv.date = days[(days.indexOf(lv.date) + 1) % days.length]; } renderDeck(); } },
      right: { label: "申請", icon: "✓", stamp: "申請", check: function () { var need = lv.kind === "有休" ? 1 : 0.5; if ((S.bal || {})["有休"] != null && need > S.bal["有休"]) { toast("有休の残りが足りません"); return false; } return true; }, fn: function () {
        var it = lv.kind === "有休" ? { date: lv.date, pat: "有休" } : { date: lv.date, pat: dd.pat, half: lv.kind, halfType: "有休" };
        cur = 0; submitReq({ id: uid(), type: "シフト申請", who: EMP.name, date: lv.date, items: [it], msg: MSG }, shiftText([it], MSG)); lv = null;
      } },
      left: { label: "カレンダー", icon: "▦", stamp: "日付", fn: function () { renderDeck(); openLeave(); } },
      info: function () { return '<p class="isay">まん中をタップすると「有休 → 午前休 → 午後休 → 次の日」と切り替わります。遠い日はカレンダーから。理由は不要です。</p>'; } };
  }

  // --- 上長：右で承認、左で却下 ---
  function pendingList() { return (LIVE ? S.appr || [] : S.reqs).filter(function (r) { return r.status === "申請中" && (S.queue || []).every(function (q) { return q.id !== r.id; }); }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }); }
  function emptyAppr() { var w = (S.queue || []).length; return { key: "appr", label: "承認", short: "なし", theme: "done", pic: kinkaFace("happy"), title: "承認待ちはありません", big: "", sub: w ? w + "件は勤革時の混雑時間帯が明けたら送ります" : "" }; }
  function apprCard(r) {
    var nm = String(r.who || "");
    return { key: "appr", label: "承認", short: esc(nm.replace(/^メンバー/, "").replace(/^デモ（(.).*/, "$1").slice(0, 2)), theme: r.timing === "事後" ? "lapse" : "appr", pic: '<div class="avbig">' + esc(nm.replace(/^メンバー/, "").replace(/^デモ（/, "").slice(0, 1)) + "</div>",
      title: esc(nm) + '<span class="ttag">' + esc(r.timing || "") + "</span>", big: jp(r.date), sub: esc(r.type.replace("申請", "")) + "　" + esc(reqDetail(r)),
      right: { label: "承認", icon: "✓", stamp: "承認", fn: function () { decideOne(r.id, true); } },
      left: { label: "却下", icon: "✕", stamp: "却下", fn: function () { decideOne(r.id, false); } },
      info: function () { return '<div class="aphead"><span class="av">' + esc(nm.slice(0, 1)) + "</span><div><b>" + esc(nm) + "</b><span>" + esc(r.type) + "</span></div></div><p class=\"amsg\">" + esc(r.msg || "") + "</p>" + (r.revOf ? '<p class="cnote">事前に出した申請の変更です</p>' : "") + (r.timing === "事後" ? '<p class="cnote hot">事後の申請です</p>' : ""); } };
  }
  function decideOne(id, ok) {
    if (LIVE) return liveDecide([id], ok);
    decide(id, ok); save(); renderAll(); toast(ok ? "承認しました" : "却下しました");
  }

  // ===== 打刻もれ・未申請（1件ずつ。事後は時刻を手で入れ、理由と事情を書く） =====
  var LAPSE_FIX = ["打刻を忘れた", "打刻を間違えた", "外出先・直行直帰", "端末やアプリの不具合", "その他"];
  var LAPSE_OT = ["業務が終わらなかった", "急な依頼・対応", "会議・打合せが延びた", "その他"];
  function openLapse(a) {
    var fix = a.kind === "fix", pre = a.sub2 === "予定前時間外勤務", ds = a.ds, st = { ds: ds, kind: a.fixKind || "退勤", t: null, cat: "", txt: "", ok: false };
    var days = []; for (var i = 1; days.length < 10 && i < 30; i++) { var x = dstr(addDays(toDate(shiftDay()), -i)); if (S.days[x] && S.days[x].pat) days.push(x); }
    function info() { var dd = day(st.ds), p = dp(dd), w = p && p.kind === "shift" && p.s != null ? workWindow(p, dd.half) : null; return { dd: dd, w: w }; }
    function draw() {
      var x = info(), ref = [];
      if (x.w) ref.push("予定 " + hm(x.w.s) + "〜" + hm(x.w.e));
      ref.push("出勤 " + (x.dd.in != null ? hm(x.dd.in) : "なし")); ref.push("退勤 " + (x.dd.out != null ? hm(x.dd.out) : "なし"));
      var h = '<h3>' + (fix ? "打刻の修正" : pre ? "早出" : "残業") + '（事後の申請）</h3><p class="lapsewarn"><b>事後の申請です。</b>上長が事情を確認できるよう、時刻を自分で入れて、理由をくわしく書いてください。次からは時間どおりの打刻・事前の申請で、この手間はなくなります。</p>' + kotMap(fix ? "打刻申請" : "時間外勤務申請");
      h += '<div class="lstep"><span class="no">1</span><div><b>対象の日</b>' + (ds ? "<p>" + jp(st.ds) + "</p>" : '<select class="tin" id="lDay">' + days.map(function (d) { return '<option value="' + d + '"' + (d === st.ds ? " selected" : "") + ">" + jp(d) + "</option>"; }).join("") + "</select>") +
        '<p class="ref">' + ref.join("　") + "</p></div></div>";
      if (fix) h += '<div class="lstep"><span class="no">2</span><div><b>直す打刻</b><div class="seg sm"><button type="button" data-k="出勤" class="' + (st.kind === "出勤" ? "on" : "") + '">出勤</button><button type="button" data-k="退勤" class="' + (st.kind === "退勤" ? "on" : "") + '">退勤</button></div></div></div>';
      if (pre) h += '<div class="lstep"><span class="no">2</span><div><b>時間</b><p>' + (x.dd.in != null ? hm(x.dd.in) : "—") + "〜" + (x.w ? hm(x.w.s) : "—") + '</p><p class="ref">開始は出勤の打刻、終わりは予定の開始です（入力は不要）</p></div></div>';
      else h += '<div class="lstep"><span class="no">' + (fix ? 3 : 2) + "</span><div><b>" + (fix ? "正しい" + st.kind + "の時刻" : "残業が終わった時刻") + '<em>必須</em></b><input type="time" class="tin" id="lTime" step="60"' + (st.t != null ? ' value="' + hhmmColon(st.t) + '"' : "") + ">" + (!fix && x.w ? '<p class="ref">開始は予定の終わり（' + hm(x.w.e) + "）</p>" : "") + "</div></div>";
      h += '<div class="lstep"><span class="no">' + (fix ? 4 : 3) + '</span><div><b>理由<em>必須</em></b><div class="chips sm" id="lCat">' + (fix ? LAPSE_FIX : LAPSE_OT).map(function (c) { return '<button type="button" class="chip' + (st.cat === c ? " on" : "") + '" data-c="' + c + '">' + c + "</button>"; }).join("") + "</div></div></div>";
      h += '<div class="lstep"><span class="no">' + (fix ? 5 : 4) + '</span><div><b>くわしい事情<em>必須・15文字以上</em></b><textarea class="tin" id="lTxt" rows="3" maxlength="200" placeholder="' + (fix ? "例：朝の会議に直行し、そのまま打刻を忘れていました" : "例：納品前の最終確認で、クライアントの修正依頼に対応しました") + '">' + esc(st.txt) + '</textarea><p class="ref" id="lCnt"></p></div></div>';
      h += '<label class="lcheck"><input type="checkbox" id="lOk"' + (st.ok ? " checked" : "") + '> 内容に間違いがないことを確認しました</label>';
      h += '<button class="btn warm" type="button" id="lGo" disabled>事後で申請する</button>';
      openSheet(h); bind(); valid();
    }
    function parseT() {
      if (pre) { var y = info(); return y.dd.in; }
      var v = $("lTime").value; if (!v) return null; var m = +v.slice(0, 2) * 60 + +v.slice(3, 5), x = info();
      if (x.w) { if (x.w.e > 1440 && m < x.w.s - 360) m += 1440; if (!fix) { while (m <= x.w.e && m + 1440 - x.w.e <= 720) m += 1440; } }
      return m;
    }
    function valid() {
      st.t = parseT(); st.txt = $("lTxt").value.trim(); st.ok = $("lOk").checked;
      var x = info(), n = st.txt.length, okT = pre ? (x.w && x.dd.in != null && x.dd.in < x.w.s) : st.t != null && (fix || (x.w && st.t > x.w.e));
      $("lCnt").textContent = n + " / 15文字" + (n >= 15 ? "　OK" : "");
      $("lCnt").classList.toggle("good", n >= 15);
      $("lGo").disabled = !(okT && st.cat && n >= 15 && st.ok);
    }
    function bind() {
      if ($("lDay")) $("lDay").onchange = function () { st.ds = this.value; st.t = null; draw(); };
      Array.prototype.forEach.call(document.querySelectorAll("[data-k]"), function (b) { b.onclick = function () { st.kind = b.getAttribute("data-k"); st.t = null; st.txt = $("lTxt").value; draw(); }; });
      $("lCat").onclick = function (e) { var b = e.target.closest("[data-c]"); if (!b) return; st.cat = b.getAttribute("data-c"); Array.prototype.forEach.call(this.children, function (c) { c.classList.toggle("on", c === b); }); valid(); };
      if ($("lTime")) { $("lTime").oninput = valid; $("lTime").onchange = valid; } $("lTxt").oninput = valid; $("lOk").onchange = valid;
      $("lGo").onclick = function () {
        valid(); if (this.disabled) return;
        var x = info(), msg = st.cat + "：" + st.txt, r, text;
        if (fix) { r = { id: uid(), type: "打刻申請", who: EMP.name, date: st.ds, rows: [{ kind: st.kind, t: st.t }], msg: msg }; text = fixText(st.ds, st.kind, st.t, msg); }
        else if (pre) { r = { id: uid(), type: "時間外勤務申請", who: EMP.name, date: st.ds, sub: "予定前時間外勤務", from: x.dd.in, to: x.w.s, msg: msg }; text = otText(st.ds, "予定前時間外勤務", x.dd.in, x.w.s, msg); }
        else { r = { id: uid(), type: "時間外勤務申請", who: EMP.name, date: st.ds, sub: "予定後時間外勤務", from: x.w.e, to: st.t, msg: msg }; text = otText(st.ds, "予定後時間外勤務", x.w.e, st.t, msg); }
        submitReq(r, text);
      };
    }
    if (!st.ds) st.ds = days[0];
    draw();
  }


  // ===== 記録（概況・これまでの申請・タイムカード） =====
  function defaultPeriod() { var c = periodOf(today()); return Math.round((toDate(today()) - toDate(c.s)) / 86400000) < 3 ? periodOf(dstr(addDays(toDate(c.s), -1))) : c; }
  function openRecord() {
    var p = viewPeriod || defaultPeriod(), t = periodTotals(p), cur = periodOf(today()), g = points(), s = curStage(), nx = STAGES[s + 1], lim = 45 * 60;
    var mine = S.reqs.filter(function (r) { return r.who === EMP.name; }).sort(function (a, b) { return (b.made || "") + b.date > (a.made || "") + a.date ? 1 : -1; });
    var sd = shiftDay();
    var h = '<h3>記録</h3><div class="period"><button type="button" id="pPrev" aria-label="前の期間">‹</button><b>' + periodLabel(p) + "<small>" + (p.s === cur.s ? "今の締め期間" : p.s < cur.s ? "締め済み" : "これから") + '</small></b><button type="button" id="pNext" aria-label="次の期間">›</button></div>' +
      '<div class="phead"><div class="ring big"><div class="pic">' + kinkaFace() + '</div></div><div class="pstats">' + [["労働時間", h2(t.total), "h"], ["残業", h2(t.ot), "h"], ["出勤", t.days, "日"]].map(function (x) { return "<div><b>" + x[1] + "<small>" + x[2] + "</small></b><span>" + x[0] + "</span></div>"; }).join("") + "</div></div>" +
      '<div class="pbio"><b>' + STAGES[s].name + "</b><span>" + (nx ? "事前の申請 " + g.pre + "・事後 " + g.post + "　次の「" + nx.name + "」まであと " + Math.max(0, nx.min - g.pts) + "pt" : "いちばん上まで育ちました") + "</span></div>" +
      '<div class="otbox"><div class="othead"><span>時間外勤務</span><b>' + dur(t.ot) + (t.cand ? "<small>＋未申請 " + dur(t.cand) + "</small>" : "") + '</b></div><div class="gauge"><i style="width:' + Math.min(100, t.ot / lim * 100) + '%"></i><i class="c" style="width:' + Math.min(100 - Math.min(100, t.ot / lim * 100), t.cand / lim * 100) + '%"></i></div><div class="gscale"><span>0</span><span>15h</span><span>30h</span><span>45h（上限の目安）</span></div></div>' +
      '<div class="bal" style="margin-top:12px;">' + [["有休", S.bal["有休"], "日"], ["振休", S.bal["振休"], "日"], ["シーズン", S.bal["シーズン休暇"], "日"]].map(function (x) { return "<div><span>" + x[0] + "</span><b>" + (x[1] == null ? "—" : x[1] + "<small>" + x[2] + "</small>") + "</b></div>"; }).join("") + "</div>" +
      '<h4 class="sh">これまでの申請</h4><ul class="rlist">' + (mine.length ? mine.slice(0, 12).map(function (r) {
        var canEdit = (r.status === "申請中" || r.status === "確認中") && r.date > sd && (r.type === "シフト申請" || (r.type === "時間外勤務申請" && r.timing === "事前"));
        return "<li>" + dateBox(r.date) + '<div class="rbody"><div class="row"><span class="ttl">' + esc(r.type) + "</span>" + (r.timing ? '<span class="tm ' + (r.timing === "事前" ? "pre" : "post") + '">' + r.timing + "</span>" : "") + '</div><div class="sub">' + esc(reqDetail(r)) + "</div>" +
          (canEdit ? '<div class="redit"><button type="button" class="lnk" data-rev="' + r.id + '">変更する</button><button type="button" class="lnk" data-wd="' + r.id + '">取り下げる</button></div>' : "") + "</div>" + stLabel(r.status) + "</li>";
      }).join("") : '<li class="sub">申請はまだありません。</li>') + "</ul>" +
      '<button class="btn" type="button" id="tcBtn" style="margin-top:12px;">日別のタイムカード</button>';
    openSheet(h);
    $("pPrev").onclick = function () { viewPeriod = periodOf(dstr(addDays(toDate(p.s), -1))); openRecord(); };
    $("pNext").onclick = function () { viewPeriod = nextPeriod(p); openRecord(); };
    $("tcBtn").onclick = function () { openTimecard(p); };
    Array.prototype.forEach.call(document.querySelectorAll("[data-rev]"), function (b) { b.onclick = function () { openRevise(b.getAttribute("data-rev")); }; });
    Array.prototype.forEach.call(document.querySelectorAll("[data-wd]"), function (b) { b.onclick = function () { withdraw(b.getAttribute("data-wd")); }; });
  }
  $("recBtn").addEventListener("click", function () { viewPeriod = null; openRecord(); });
  function openTimecard(p) {
    var rows = ["<tr><th>日付</th><th>予定</th><th>出勤〜退勤</th><th>労働</th></tr>"], tdy = today();
    for (var d = toDate(p.s); dstr(d) <= p.e; d = addDays(d, 1)) {
      var ds = dstr(d), dd = S.days[ds] || blankDay(ds), pp = dp(dd), c = calc(ds), w = d.getDay();
      var cls = (w === 6 ? "sat" : w === 0 ? "sun" : "") + (ds === tdy ? " tdy" : "");
      var outTxt = dd.out != null ? hm(dd.out) : (dd.in != null && ds < shiftDay() ? '<span class="warn">なし</span>' : "");
      var flag = c.after >= (S.th || 10) && !hasReq(ds, "時間外勤務申請", "予定後時間外勤務") ? ' <span class="warn">●</span>' : "";
      rows.push('<tr class="' + cls + '"><td class="dt">' + (d.getMonth() + 1) + "/" + d.getDate() + "（" + WD[w] + '）</td><td><span class="pt ' + (!pp ? "none" : pp.kind === "leave" ? "leave" : "") + '">' + esc(pp ? shortPat(dd.pat, dd.half) : "休") + "</span></td><td>" + (dd.in != null ? hm(dd.in) + "〜" + outTxt : "") + flag + "</td><td>" + (c.total ? h2(c.total) + (c.ot ? "<br><small>残" + h2(c.ot) + "</small>" : "") : "") + "</td></tr>");
    }
    openSheet('<h3>タイムカード ' + periodLabel(p) + '</h3><div class="tcwrap"><table class="tc">' + rows.join("") + '</table></div><button class="btn" type="button" id="tcBack" style="margin-top:12px;">記録にもどる</button>');
    $("tcBack").onclick = openRecord;
  }

  // ===== 事前に出した申請の変更・取り下げ（ふつうの手間：フォームで直して1回押す） =====
  function findReq(id) { var r = null; S.reqs.forEach(function (x) { if (x.id === id) r = x; }); return r; }
  function withdraw(id) {
    var r = findReq(id); if (!r) return;
    $("mbox").innerHTML = "<h3>申請を取り下げますか？</h3><p class=\"d center\">" + jp(r.date) + "　" + esc(r.type) + "<br>" + esc(reqDetail(r)) + '</p><button class="btn danger" type="button" id="wdGo">取り下げる</button><button class="btn" type="button" data-close="1" style="margin-top:8px;">やめる</button>';
    $("modal").classList.add("on");
    $("wdGo").onclick = function () {
      r.status = "取り下げ"; save(); kotLog("COPY", "勤革時の申請画面", r.type + "を取り下げ（勤革時の画面で取り下げ）");
      if (LIVE) copyText("【取り下げ】" + r.type + " " + r.date.replace(/-/g, "/") + " " + reqDetail(r)).catch(function () {});
      $("modal").classList.remove("on"); toast(LIVE ? "取り下げの内容をコピーしました。勤革時で取り下げてください" : "取り下げました"); renderAll(); openRecord();
    };
  }
  function openRevise(id) {
    var r = findReq(id); if (!r) return;
    var st = { msg: "変更をお願いいたします。" }, f = favPats(), h = '<h3>申請の変更</h3><p class="d center">' + esc(r.type) + "　いまの内容：" + esc(reqDetail(r)) + "</p>";
    if (r.type === "シフト申請") {
      st.items = r.items.map(function (it) { return { date: it.date, pat: it.pat, half: it.half || "" }; });
      h += st.items.map(function (it, i) {
        return '<span class="grp">' + jp(it.date) + '</span><div class="chips sm" data-i="' + i + '">' + f.concat(["有休"]).map(function (id2) { return '<button type="button" class="chip' + (id2 === "有休" ? " leave" : "") + (it.pat === id2 && !it.half ? " on" : "") + '" data-p="' + esc(id2) + '">' + esc(shortPat(id2)) + "</button>"; }).join("") +
          ["午前半休", "午後半休"].map(function (hf) { return '<button type="button" class="chip leave' + (it.half === hf ? " on" : "") + '" data-h="' + hf + '">' + (hf === "午前半休" ? "午前休" : "午後休") + "</button>"; }).join("") + "</div>";
      }).join("");
    } else {
      var dd = day(r.date), w = workWindow(dp(dd), dd.half); st.from = r.from; st.to = r.to;
      h += '<span class="grp">' + jp(r.date) + " の終わりの時刻</span>" + '<label class="tpick"><span>' + (r.sub === "予定前時間外勤務" ? "始まり" : "終わり") + '</span><input type="time" id="rvT" step="300" value="' + hhmmColon(r.sub === "予定前時間外勤務" ? r.from : r.to) + '"></label>';
      st.w = w;
    }
    h += '<span class="grp">メッセージ</span><input class="tin" id="rvMsg" maxlength="60" value="' + esc(st.msg) + '">' + '<button class="btn primary" type="button" id="rvGo" style="margin-top:14px;">変更して申請する</button><button class="btn" type="button" id="rvBack" style="margin-top:8px;">記録にもどる</button>';
    openSheet(h);
    Array.prototype.forEach.call(document.querySelectorAll("[data-i]"), function (g) {
      g.onclick = function (e) {
        var it = st.items[+g.getAttribute("data-i")], b = e.target.closest("[data-p]"), hb = e.target.closest("[data-h]");
        if (b) { it.pat = b.getAttribute("data-p"); it.half = ""; } else if (hb) { if (it.pat === "有休") it.pat = day(it.date).pat; it.half = it.half === hb.getAttribute("data-h") ? "" : hb.getAttribute("data-h"); } else return;
        Array.prototype.forEach.call(g.children, function (c) { c.classList.toggle("on", (c.getAttribute("data-p") === it.pat && !it.half) || (c.getAttribute("data-h") && c.getAttribute("data-h") === it.half)); });
      };
    });
    $("rvBack").onclick = openRecord;
    $("rvGo").onclick = function () {
      var msg = $("rvMsg").value.trim() || MSG, nr, text;
      if (r.type === "シフト申請") { var items = st.items.map(function (it) { return it.half ? { date: it.date, pat: it.pat, half: it.half, halfType: "有休" } : { date: it.date, pat: it.pat }; }); nr = { id: uid(), type: "シフト申請", who: EMP.name, date: r.date, items: items, msg: msg, revOf: r.id }; text = shiftText(items, msg); }
      else {
        var v = $("rvT").value; if (!v) { toast("時刻を選んでください"); return; } var m = +v.slice(0, 2) * 60 + +v.slice(3, 5);
        if (r.sub === "予定前時間外勤務") { if (m >= st.w.s) { toast("予定の始まりより前にしてください"); return; } nr = { from: m, to: st.w.s }; }
        else { while (m <= st.w.e && m + 1440 - st.w.e <= 720) m += 1440; if (m <= st.w.e) { toast("予定の終わりより後にしてください"); return; } nr = { from: st.w.e, to: m }; }
        nr = { id: uid(), type: "時間外勤務申請", who: EMP.name, date: r.date, sub: r.sub, from: nr.from, to: nr.to, msg: msg, revOf: r.id }; text = otText(r.date, r.sub, nr.from, nr.to, msg);
      }
      r.status = "取り下げ"; submitReq(nr, "【変更】前の申請を取り下げて、次の内容で申請します\n" + text);
    };
  }

  // ===== シート共通 =====
  var APP_VER = "v3.5.1";
  function openSheet(html) { if (html.indexOf("<h3>メニュー</h3>") === 0) html += '<p class="note center" id="appVer">キンカくん ' + APP_VER + "</p>"; $("sheetBody").onclick = null; $("sheetBody").innerHTML = html; $("backdrop").classList.add("on"); $("sheet").classList.add("on"); $("sheet").scrollTop = 0; }
  function closeSheet() { $("backdrop").classList.remove("on"); $("sheet").classList.remove("on"); }
  $("closeSheet").addEventListener("click", closeSheet); $("backdrop").addEventListener("click", closeSheet);
  $("modal").addEventListener("click", function (e) { if (e.target === this || e.target.closest("[data-close]")) this.classList.remove("on"); });
  function kotMap(name) { return '<p class="kmap">勤革時では<b>「' + name + '」</b>として出します</p>'; }
  function copyText(text) { return new Promise(function (ok, ng) { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, ng); else ng(); }); }
  function hhmmColon(m) { m = ((m % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ":" + pad(m % 60); }
  function otText(date, sub, from, to, msg) { return "【時間外勤務申請】" + date.replace(/-/g, "/") + "\n時間外勤務：" + sub + "\n開始時刻：" + hhmm(from) + "\n終了時刻：" + hhmm(to) + "\n申請メッセージ：" + msg; }
  function fixText(date, kind, t, msg) { return "【打刻申請】" + date.replace(/-/g, "/") + "\n打刻種別：" + kind + "\n打刻時刻：" + hhmm(t) + "\n打刻所属：" + DIV + "\n申請メッセージ：" + msg; }
  // 申請：勤革時に出す文面をコピー（本番は勤革時の画面へ）。デモでは数秒後に「申請中」になる
  function submitReq(r, text) {
    if (LIVE) return liveSubmit(r, text);
    r.made = today(); r.timing = r.revOf ? "事前" : timingFor(r.type, r.date); r.status = "確認中";
    S.reqs.push(r); save(); kotLog("COPY", "勤革時の申請画面", r.type + "の文面をコピー（申請は API で作れない）");
    copyText(text).catch(function () {});
    closeSheet(); renderAll();
    toast((r.timing === "事前" ? "事前の申請です。" : "") + "内容をコピーしました（デモでは数秒後に「申請中」）");
    var grew = checkEvolve();
    if (!grew) say(r.timing === "事前" ? "事前の申請、ありがとう！" : "申請ありがとう。次は時間どおり・事前にできるといいね。", true);
    setTimeout(function () { if (r.status !== "確認中") return; r.status = "申請中"; save(); softRender(); }, 3000);
  }

  // ===== 休みを取る（カレンダー：日付と休みをタップ。理由は不要） =====
  function shortPat(id, half) {
    if (!id) return "";
    if (/^翌?\d\d:\d\d-/.test(id)) return id.replace(/-.*$/, "").replace(/^0/, "");
    var s = id === "在宅勤務（基本9-18）" ? "在宅" : id === "基本（9-18）" ? "基本" : /^[A-R]（/.test(id) ? id.replace(/（(.*)）/, "（$1）") : id.replace(/（.*$/, "").slice(0, 4);
    return half ? s + "＋" + (half === "午前半休" ? "午前休" : "午後休") : s;
  }
  function patTime(x) { return x && x.kind === "shift" ? hm(x.s) + "-" + hm(x.e) : ""; }
  function openLeave() {
    var base = toDate(dstr(addDays(toDate(shiftDay()), 1)));
    var st = { y: base.getFullYear(), m: base.getMonth(), sel: "", pick: "有休" };
    function cal() {
      var first = new Date(st.y, st.m, 1), lead = (first.getDay() + 6) % 7, days = new Date(st.y, st.m + 1, 0).getDate(), t = shiftDay(), h = "";
      h += ["月", "火", "水", "木", "金", "土", "日"].map(function (w, i) { return '<div class="cw' + (i === 5 ? " sat" : i === 6 ? " sun" : "") + '">' + w + "</div>"; }).join("");
      for (var i = 0; i < lead; i++) h += '<div class="cd blank"></div>';
      for (var dd = 1; dd <= days; dd++) {
        var ds = dstr(new Date(st.y, st.m, dd)), d = S.days[ds] || blankDay(ds), off = !d.pat, past = ds <= t, pend = pendingSchedFor(ds);
        var cls = "cd" + (off ? " off" : "") + (past ? " past" : "") + (ds === st.sel ? " sel" : "") + (pend ? " pend" : "");
        h += '<button type="button" class="' + cls + '" data-cd="' + ds + '"' + (past || off ? " disabled" : "") + "><b>" + dd + "</b><span>" + (pend ? "→" + esc(shortPat(pend.pat, pend.half)) : esc(shortPat(d.pat, d.half))) + "</span></button>";
      }
      return h;
    }
    function draw() {
      var d = st.sel ? day(st.sel) : null, bp = d ? dp(d) : null, canHalf = bp && bp.kind === "shift" && bp.s != null, h = "";
      h += '<div class="period"><button type="button" id="cPrev">‹</button><b>' + st.y + "年" + (st.m + 1) + '月</b><button type="button" id="cNext">›</button></div><div class="cal">' + cal() + "</div>";
      if (st.sel) {
        h += '<div class="cpanel"><div class="cphead"><b>' + jp(st.sel) + "</b><span>予定：" + esc(shortPat(d.pat, d.half)) + '</span></div><div class="chips center" style="margin-top:10px;">' +
          [["有休", "1日"], ["午前半休", "午前休"], ["午後半休", "午後休"]].map(function (x) { return '<button type="button" class="chip leave' + (st.pick === x[0] ? " on" : "") + '" data-k="' + x[0] + '"' + (x[0] !== "有休" && !canHalf ? " disabled" : "") + ">" + x[1] + (x[0] !== "有休" && canHalf ? "<small>勤務 " + hm(workWindow(bp, x[0]).s) + "〜" + hm(workWindow(bp, x[0]).e) + "</small>" : "<small>残 " + ((S.bal || {})["有休"] != null ? S.bal["有休"] + "日" : "—") + "</small>") + "</button>"; }).join("") +
          '</div><button class="btn warm" type="button" id="lvGo" style="margin-top:12px;">' + jp(st.sel) + " を「" + (st.pick === "有休" ? "有休" : st.pick === "午前半休" ? "午前休" : "午後休") + "」で申請</button>" + '<p class="cmsg center">理由は不要です（メッセージ：' + MSG + "）</p></div>";
      } else h += '<p class="d center" style="margin-top:10px;">休みたい日をタップしてください</p>';
      openSheet("<h3>休みを取る</h3>" + kotMap("スケジュール申請") + h);
      $("cPrev").onclick = function () { st.m--; if (st.m < 0) { st.m = 11; st.y--; } draw(); };
      $("cNext").onclick = function () { st.m++; if (st.m > 11) { st.m = 0; st.y++; } draw(); };
      document.querySelector(".cal").onclick = function (e) { var b = e.target.closest("[data-cd]"); if (!b || b.disabled) return; st.sel = b.getAttribute("data-cd"); st.pick = "有休"; draw(); };
      Array.prototype.forEach.call(document.querySelectorAll("[data-k]"), function (b) { b.onclick = function () { if (b.disabled) return; st.pick = b.getAttribute("data-k"); draw(); }; });
      if ($("lvGo")) $("lvGo").onclick = function () {
        var need = st.pick === "有休" ? 1 : 0.5;
        if ((S.bal || {})["有休"] != null && need > S.bal["有休"]) { toast("有休の残りが足りません"); return; }
        var it = st.pick === "有休" ? { date: st.sel, pat: "有休" } : { date: st.sel, pat: d.pat, half: st.pick, halfType: "有休" };
        submitReq({ id: uid(), type: "シフト申請", who: EMP.name, date: st.sel, items: [it], msg: MSG }, shiftText([it], MSG));
      };
    }
    draw();
  }

  // ===== 役割（社員／上長） =====
  function setRole(r) { role = r; mode = "main"; cur = 0; wk = null; document.body.classList.toggle("mgr", role === "mgr"); renderAll(); }
  function mgrAll() {
    var ids = pendingList().map(function (r) { return r.id; }); if (!ids.length) return;
    if (LIVE) return liveDecide(ids, true);
    ids.forEach(function (id) { decide(id, true); }); save(); renderAll(); toast(ids.length + "件を承認しました");
  }

  // ===== 承認（上長） =====
  function applyApproved(r) {
    if (r.who !== EMP.name) return;
    if (r.type === "打刻申請") r.rows.forEach(function (x) { var d = day(r.date); if (x.kind === "退勤") d.out = x.t; if (x.kind === "出勤") d.in = x.t; });
    if (r.type === "シフト申請") r.items.forEach(function (it) {
      var d = day(it.date);
      if (it.half) { d.pat = it.pat || d.pat; d.half = it.half; S.bal["有休"] = Math.max(0, Math.round((S.bal["有休"] - 0.5) * 10) / 10); }
      else if (it.pat === "休日出勤" && it.s != null) { d.pat = "休日出勤"; d.half = null; d.sched = { s: it.s, e: it.e }; }
      else { d.pat = it.pat; d.half = null; var p = pat(it.pat); if (p && p.bal && S.bal[p.bal] != null) S.bal[p.bal] = Math.max(0, Math.round((S.bal[p.bal] - 1) * 10) / 10); }
    });
  }
  function decide(id, ok) {
    var r = findReq(id); if (!r || r.status !== "申請中") return;
    r.status = ok ? "承認" : "却下"; if (ok) applyApproved(r);
    kotLog("PUT", "/requests/{requestKey}", r.who + "の" + r.type + "を" + (ok ? "承認" : "却下"));
  }

  // ===== メニュー（デモの設定） =====
  function openMenu() {
    if (LIVE) return openLiveMenu();
    var key = function (p) { return p ? p.d + ":" + p.m : ""; }, curKey = key(clockOverride);
    openSheet('<h3>メニュー</h3>' + roleRow() +
      '<div class="mrow"><button class="btn" type="button" id="fixBtn">打刻を直す（事後の申請）</button><button class="btn" type="button" id="pinBtn" style="margin-top:8px;">いつものシフト（★）を決める</button></div>' +
      '<div class="mrow"><span class="grp">デモの人</span><div class="seg" id="perSeg">' + Object.keys(PERSONAS).map(function (k) { return '<button type="button" data-per="' + k + '" class="' + (PERSONAS[k] === PER ? "on" : "") + '">' + PERSONAS[k].label + "</button>"; }).join("") + "</div></div>" +
      '<div class="mrow"><span class="grp">デモの時計（' + PER.short + "の1日を動かす）</span><div class=\"timebar\" id=\"timebar\">" + PER.presets.map(function (p, i) { return '<button type="button" data-preset="' + i + '" class="' + (key(p[0]) === curKey ? "on" : "") + '">' + p[1] + "</button>"; }).join("") + "</div></div>" +
      '<div class="mrow"><button class="btn" type="button" id="kotBtn">勤革時（KING OF TIME）との連携</button></div>' +
      '<div class="mrow"><span class="grp">「打刻もれ・未申請」として知らせる目安（予定との差）</span><div class="seg" id="thSeg">' + [1, 10, 15, 30].map(function (x) { return '<button type="button" data-th="' + x + '" class="' + ((S.th || 10) === x ? "on" : "") + '">' + x + "分</button>"; }).join("") + "</div></div>" +
      '<div class="mrow"><span class="grp">ほかの端末で使う</span>' + shareHTML() + "</div>" +
      '<div class="mrow"><button class="btn danger" type="button" id="resetBtn">デモを最初に戻す（' + PER.short + "）</button></div>" +
      (CFG.relayUrl ? '<div class="mrow"><button class="btn primary" type="button" id="toLive">勤革時につないで使う（ログイン）</button></div>' : "") +
      '<p class="note">デモです。打刻・申請・承認はこの端末の中だけで動き、勤革時（KING OF TIME）には送りません。</p>');
    if ($("toLive")) $("toLive").onclick = function () { setMode("live"); };
    $("kotBtn").onclick = openKot; bindRoleRow();
    $("fixBtn").onclick = function () { openLapse({ kind: "fix", ds: null }); };
    $("pinBtn").onclick = function () { openPatPicker(null, function () {}); };
    $("perSeg").onclick = function (e) { var b = e.target.closest("[data-per]"); if (b) switchPersona(b.getAttribute("data-per")); };
    $("timebar").onclick = function (e) { var b = e.target.closest("[data-preset]"); if (!b) return; var p = PER.presets[+b.getAttribute("data-preset")]; clockOverride = p[0]; Array.prototype.forEach.call(this.children, function (x) { x.classList.toggle("on", x === b); }); mode = "main"; cur = 0; renderAll(); toast("時刻を " + p[1] + " にしました"); };
    $("thSeg").onclick = function (e) { var b = e.target.closest("[data-th]"); if (!b) return; S.th = +b.getAttribute("data-th"); save(); Array.prototype.forEach.call(this.children, function (x) { x.classList.toggle("on", x === b); }); renderAll(); };
    bindShare();
    $("resetBtn").onclick = function () { S = seed(); save(); clockOverride = null; viewPeriod = null; mode = "main"; cur = 0; closeSheet(); renderAll(); toast("デモを最初に戻しました"); };
  }
  var isAdmin = false;
  function roleRow() {
    if (LIVE && !isAdmin) return "";
    return '<div class="mrow"><span class="grp">見る人</span><div class="seg" id="roleSeg"><button type="button" data-r="emp" class="' + (role === "emp" ? "on" : "") + '">社員</button><button type="button" data-r="mgr" class="' + (role === "mgr" ? "on" : "") + '">上長（承認）</button></div>' +
      (role === "mgr" && pendingList().length ? '<button class="btn" type="button" id="mgrAllBtn" style="margin-top:8px;">残り ' + pendingList().length + " 件をすべて承認</button>" : "") + "</div>";
  }
  function bindRoleRow() {
    if ($("roleSeg")) $("roleSeg").onclick = function (e) { var b = e.target.closest("[data-r]"); if (!b) return; closeSheet(); setRole(b.getAttribute("data-r")); };
    if ($("mgrAllBtn")) $("mgrAllBtn").onclick = function () { closeSheet(); mgrAll(); };
  }
  function switchPersona(k) {
    if (!PERSONAS[k] || PERSONAS[k] === PER) { closeSheet(); return; }
    try { localStorage.setItem(PKEY, k); } catch (e) {}
    PER = PERSONAS[k]; KEY = PER.key; EMP.name = PER.name; clockOverride = null; mode = "main"; cur = 0; wk = null; otT = null; lv = null;
    load(); closeSheet(); renderAll(); toast(PER.label + "のデモに切り替えました");
  }
  $("menuBtn").addEventListener("click", openMenu);
  if ($("personaBtn")) $("personaBtn").addEventListener("click", function () { if (role === "mgr") return setRole("emp"); switchPersona(PER === PERSONAS.day ? "night" : "day"); });
  // ホーム画面のアイコン長押しなどから直接開く（?go=leave など）
  (function () { var m = /[?&]go=(leave|ot|fix|week)/.exec(location.search); if (m) setTimeout(function () { if (!S || ($("gate") && $("gate").classList.contains("on"))) return; if (m[1] === "leave") { cur = indexOfKey("leave"); renderDeck(); } else if (m[1] === "week") startWeek(); else if (m[1] === "fix") openLapse({ kind: "fix", ds: null }); else { var k = indexOfKey("ot"); if (k >= 0) { cur = k; renderDeck(); } } }, 400); })();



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
    var adm = !!me.admin; isAdmin = adm;
    $("role").classList.toggle("hide", !adm);
    if (!adm && role === "mgr") setRole("emp");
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
      synced = true; gate("off"); save(); softRender();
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
    openSheet('<h3>メニュー</h3>' + roleRow() +
      '<div class="mrow"><button class="btn" type="button" id="fixBtn">打刻を直す（事後の申請）</button><button class="btn" type="button" id="pinBtn" style="margin-top:8px;">いつものシフト（★）を決める</button></div>' +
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
    $("kotBtn").onclick = openKot; bindRoleRow();
    $("fixBtn").onclick = function () { openLapse({ kind: "fix", ds: null }); };
    $("pinBtn").onclick = function () { openPatPicker(null, function () {}); };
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
  document.addEventListener("visibilitychange", function () { if (document.visibilityState !== "visible" || !S) return; softRender(); if (LIVE) liveSync(false); });
  // 時計だけ更新（カードを作り直すとスワイプや入力の途中が消えるため）
  setInterval(function () {
    if (!S || flying || dragging || $("sheet").classList.contains("on")) return;
    if (mode === "main" && role === "emp" && CARD && CARD.key === "today") renderDeck();
    renderHead();
  }, 20000);
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) { try { navigator.serviceWorker.register("sw.js"); } catch (e) {} }

  if (LIVE) { liveBoot(); if ($("personaBtn")) $("personaBtn").classList.add("hide"); } else { load(); renderAll(); }
  window.KinkaDemo = { svg: kinkaSVG, points: points, stage: curStage, alerts: alertsList };
})();
