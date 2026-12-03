/* キンカくん（勤怠・プロトタイプ）— ログくんと同じアプリの中で動く */
(function () {
  "use strict";
  var KEY = "kinka-scope-v5";
  var $ = function (id) { return document.getElementById(id); };
  var WD = ["日","月","火","水","木","金","土"];
  var DIV = "データソリューションユニット";
  var MSG = "よろしくお願いいたします。";
  var EMP = { key: "demo-001", name: "デモ 社員" };

  // ===== 御社のパターン =====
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
    { id: "育児休業", name: "育児休業", kind: "leave" }, { id: "介護休業", name: "介護休業", kind: "leave" }, { id: "産前産後休業", name: "産前産後休業", kind: "leave" }, { id: "欠勤", name: "欠勤", kind: "leave" }
  ];
  function pat(id) { for (var i = 0; i < PATTERNS.length; i++) if (PATTERNS[i].id === id) return PATTERNS[i]; return null; }
  var OT_MSGS = [MSG, "提案資料の作成のため", "クライアント対応のため", "納品前の確認のため", "会議が延びたため"];
  var FIX_MSGS = [MSG, "打刻を忘れたため", "打刻を間違えたため", "外出先で打刻できなかったため"];
  var HOLIDAYS = { "2026-11-03": 1, "2026-11-23": 1, "2027-01-01": 1, "2027-01-11": 1, "2027-02-11": 1, "2027-02-23": 1, "2027-03-22": 1 };

  // ===== 日付 =====
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function dstr(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function toDate(s) { var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function jp(s) { var d = toDate(s); return (d.getMonth() + 1) + "/" + d.getDate() + "（" + WD[d.getDay()] + "）"; }
  function hm(min) { var day = min >= 1440 ? "翌日 " : ""; min = ((min % 1440) + 1440) % 1440; return day + pad(Math.floor(min / 60)) + ":" + pad(min % 60); }
  function hhmm(min) { min = ((min % 1440) + 1440) % 1440; return pad(Math.floor(min / 60)) + pad(min % 60); }
  function h2(min) { return (Math.round(min / 60 * 100) / 100).toFixed(2); }
  function dur(min) { var h = Math.floor(min / 60), m = min % 60; return (h ? h + "時間" : "") + (m ? m + "分" : (h ? "" : "0分")); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function uid() { return "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function isOffDay(ds) { var w = toDate(ds).getDay(); return w === 0 || w === 6 || !!HOLIDAYS[ds]; }
  function periodOf(ds) { var d = toDate(ds), y = d.getFullYear(), m = d.getMonth(); if (d.getDate() < 16) m -= 1; return { s: dstr(new Date(y, m, 16)), e: dstr(new Date(y, m + 1, 15)) }; }
  function periodLabel(p) { var s = toDate(p.s), e = toDate(p.e); return s.getFullYear() + "/" + (s.getMonth() + 1) + "/" + s.getDate() + "（" + WD[s.getDay()] + "）〜 " + (e.getMonth() + 1) + "/" + e.getDate() + "（" + WD[e.getDay()] + "）"; }
  function nextPeriod(p) { return periodOf(dstr(addDays(toDate(p.e), 1))); }

  var clockOverride = null;
  function now() { var d = new Date(); if (clockOverride != null) d.setHours(Math.floor(clockOverride / 60), clockOverride % 60, 0, 0); return d; }
  function nowMin() { var d = now(); return d.getHours() * 60 + d.getMinutes(); }
  function today() { return dstr(now()); }
  function restricted() { var m = nowMin(); return (m >= 510 && m < 600) || (m >= 1050 && m < 1110); }

  // ===== デモデータ =====
  function blankDay(ds) { return { pat: isOffDay(ds) ? null : "基本（9-18）", in: null, out: null }; }
  function seed() {
    var st = { days: {}, reqs: [], log: [], queue: [], bal: { "有休": 4.5, "振休": 0, "シーズン休暇": 3.0 }, th: 10, logged: {} };
    var t = dstr(new Date()), p = periodOf(t), np = nextPeriod(p);
    var plan = [["A（10-19）", 595, 1170], ["在宅勤務（基本9-18）", 532, 1092], ["Q（8-17）", 463, 1039], ["A（10-19）", 586, 1154], ["基本（9-18）", 538, 1111], ["A（10-19）", 598, 1140], ["R（8:30-17:30）", 505, 1068], ["在宅勤務（基本9-18）", 541, 1080]];
    var k = 0;
    for (var d = toDate(p.s); dstr(d) <= np.e; d = addDays(d, 1)) {
      var ds = dstr(d);
      st.days[ds] = blankDay(ds);
      if (isOffDay(ds)) continue;
      if (ds < t) {
        var pl = plan[k % plan.length], hm0 = pat(pl[0]).home ? "位置(携帯) 在宅" : "位置(携帯) オフィス";
        st.days[ds] = { pat: pl[0], in: pl[1], out: k === 5 ? null : pl[2], inM: hm0, outM: hm0 };
        st.logged[ds] = k % 3 === 0 ? 6 : 8; k++;
      } else if (ds === t) st.days[ds].pat = "A（10-19）";
    }
    var past = Object.keys(st.days).filter(function (x) { return x < t && st.days[x].in != null; }).sort();
    if (past[0]) { var d0 = st.days[past[0]], e0 = pat(d0.pat).e; if (d0.out > e0) st.reqs.push({ id: uid(), type: "時間外勤務申請", who: EMP.name, date: past[0], sub: "予定後時間外勤務", from: e0, to: d0.out, msg: MSG, status: "承認" }); }
    var fut = Object.keys(st.days).filter(function (x) { return x > t && !isOffDay(x); }).sort();
    if (fut.length > 3) st.reqs.push({ id: uid(), type: "スケジュール申請（一括）", who: EMP.name, date: fut[1], items: [{ date: fut[1], pat: "有休" }, { date: fut[2], pat: "在宅勤務（基本9-18）" }, { date: fut[3], pat: "基本（9-18）", half: "午後半休", halfType: "有休" }], msg: MSG, status: "申請中" });
    var ref = past[past.length - 1] || t;
    st.reqs.push({ id: uid(), type: "時間外勤務申請", who: "メンバーA", date: ref, sub: "予定後時間外勤務", from: 1140, to: 1230, msg: "納品前の確認のため", status: "申請中" });
    st.reqs.push({ id: uid(), type: "打刻申請", who: "メンバーB", date: ref, rows: [{ kind: "退勤", t: 1145 }], msg: "打刻を忘れたため", status: "申請中" });
    if (fut.length > 6) st.reqs.push({ id: uid(), type: "スケジュール申請（一括）", who: "メンバーC", date: fut[4], items: [{ date: fut[4], pat: "在宅勤務（基本9-18）" }, { date: fut[5], pat: "在宅勤務（基本9-18）" }, { date: fut[6], pat: "B（11-20）" }], msg: MSG, status: "申請中" });
    return st;
  }
  var S;
  function load() { try { var raw = localStorage.getItem(KEY); if (raw) { S = JSON.parse(raw); if (S && S.days) return; } } catch (e) {} S = seed(); }
  function day(ds) { if (!S.days[ds]) S.days[ds] = blankDay(ds); return S.days[ds]; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  // ===== API（模擬） =====
  function api(method, path, desc, isPunch) {
    var t = now(), e = { t: pad(t.getHours()) + ":" + pad(t.getMinutes()), method: method, path: path, desc: desc, state: "" };
    if (!isPunch && restricted()) { e.state = "待ち（利用禁止時間帯）"; S.queue.push(e); } else e.state = "送信（デモ）";
    S.log.unshift(e); S.log = S.log.slice(0, 60);
    return e.state.indexOf("待ち") === 0 ? "queued" : "sent";
  }
  function flushQueue() {
    if (!S.queue.length || restricted()) return 0;
    var n = S.queue.length, t = now();
    S.queue.forEach(function (q) { S.log.unshift({ t: pad(t.getHours()) + ":" + pad(t.getMinutes()), method: q.method, path: q.path, desc: q.desc + "（待ちから送信）", state: "送信（デモ）" }); });
    S.queue = [];
    S.reqs.forEach(function (r) { if (r.status === "反映待ち") { r.status = "承認"; applyApproved(r); } });
    save(); return n;
  }

  // ===== 計算 =====
  function workWindow(p, half) {
    var s = p.s, e = p.e, need = 240, t, n;
    function inBreak(x) { return x >= 780 && x < 840; }
    if (half === "午前半休") { t = s; n = 0; while (n < need && t < e) { if (!inBreak(t)) n++; t++; } if (inBreak(t)) t = 840; s = t; }
    if (half === "午後半休") { t = e; n = 0; while (n < need && t > s) { if (!inBreak(t - 1)) n++; t--; } if (inBreak(t - 1)) t = 780; e = t; }
    return { s: s, e: e };
  }
  function schedLabel(d) { if (!d || !d.pat) return ""; return d.pat + (d.half ? "＋" + d.half + (d.halfType && d.halfType !== "有休" ? "（" + d.halfType + "）" : "") : ""); }
  function approvedOT(ds) { return S.reqs.filter(function (r) { return r.who === EMP.name && r.date === ds && r.type === "時間外勤務申請" && r.status === "承認"; }).reduce(function (a, r) { return a + Math.max(0, r.to - r.from); }, 0); }
  function hasReq(ds, type, sub) { return S.reqs.some(function (r) { return r.who === EMP.name && r.date === ds && r.type === type && (!sub || r.sub === sub) && r.status !== "却下"; }); }
  function pendingSchedFor(ds) { var hit = null; S.reqs.forEach(function (r) { if (r.who === EMP.name && r.type === "スケジュール申請（一括）" && (r.status === "申請中" || r.status === "確認中" || r.status === "反映待ち")) r.items.forEach(function (it) { if (it.date === ds) hit = it; }); }); return hit; }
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
    Object.keys(S.days).sort().forEach(function (ds) {
      if (ds >= t) return;
      var d = S.days[ds]; if (!d.pat) return; var p = pat(d.pat); if (!p || p.kind !== "shift") return;
      if (d.in != null && d.out == null && !hasReq(ds, "打刻申請")) out.push({ kind: "fix", ds: ds, text: jp(ds) + " 退勤の打刻がありません", sub: "打刻申請が必要です" });
      var c = calc(ds);
      if (c.after >= th && !hasReq(ds, "時間外勤務申請", "予定後時間外勤務")) out.push({ kind: "ot", sub2: "予定後時間外勤務", ds: ds, text: jp(ds) + " 予定より " + dur(c.after) + " 遅く退勤", sub: "予定後時間外勤務の申請が出ていません" });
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
  // ===== ログくんとの連動（同じサイトの localStorage で受け渡し） =====
  var BKEY = "kinka-bridge";
  function bridge() { try { return JSON.parse(localStorage.getItem(BKEY) || "{}") || {}; } catch (e) { return {}; } }
  function setBridge(b) { try { localStorage.setItem(BKEY, JSON.stringify(b)); } catch (e) {} }
  // ログくんの記録を読む（ログインしている人の分も含め、いちばん多い記録を使う）。なければデモの値
  function loggedHours(ds) {
    var best = 0;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i); if (!k || k.indexOf("logkun-v3") !== 0) continue;
        var o = JSON.parse(localStorage.getItem(k) || "null"), m = o && (o.months || {})[ds.slice(0, 7)];
        if (m && m.entries) { var h = m.entries.filter(function (e) { return e.date === ds; }).reduce(function (a, e) { return a + e.hours; }, 0); if (h > best) best = h; }
      }
    } catch (e) {}
    var f = bridge().finish; if (f && f.date === ds && f.recorded > best) best = f.recorded;
    if (best > 0) return { h: best, src: "ログくん" };
    return { h: S.logged[ds] || 0, src: "デモの値" };
  }
  function workMinOf(d) {
    var span = Math.max(0, d.out - d.in), brk = Math.max(0, Math.min(d.out, 840) - Math.max(d.in, 780));
    if (brk === 0 && span > 360) brk = 60;
    return Math.max(0, span - brk);
  }
  function hms(ms) { var s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 3600) + ":" + pad(Math.floor(s % 3600 / 60)) + ":" + pad(s % 60); }
  function renderLk() {
    var s = bridge().session, on = !!(s && s.start && s.date === today());
    $("k_lkRow").classList.toggle("hide", !on);
    if (on) $("k_lkTime").textContent = hms(Date.now() - s.start);
  }

  // ===== マスコット =====
  function kinkaSVG(mood) {
    var d = now(), h = d.getHours() % 12, m = d.getMinutes(), ha = (h + m / 60) * 30, ma = m * 6;
    var eyes = mood === "sleepy" ? '<path d="M38 56q6 5 12 0M70 56q6 5 12 0" stroke="#2f2d2a" stroke-width="3.2" fill="none" stroke-linecap="round"/>' : '<circle cx="44" cy="56" r="5.5" fill="#2f2d2a"/><circle cx="76" cy="56" r="5.5" fill="#2f2d2a"/><circle cx="46" cy="54" r="1.9" fill="#fff"/><circle cx="78" cy="54" r="1.9" fill="#fff"/>';
    var mouth = mood === "happy" ? '<path d="M52 68q8 12 16 0z" fill="#2f2d2a"/>' : mood === "worry" ? '<path d="M53 72q7 -6 14 0" stroke="#2f2d2a" stroke-width="3" fill="none" stroke-linecap="round"/>' : '<path d="M53 68q7 6 14 0" stroke="#2f2d2a" stroke-width="3" fill="none" stroke-linecap="round"/>';
    return '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="キンカくん"><ellipse cx="60" cy="114" rx="30" ry="5" fill="#e3dccf"/><circle cx="28" cy="20" r="11" fill="#e0713e"/><circle cx="92" cy="20" r="11" fill="#e0713e"/><rect x="56" y="6" width="8" height="10" rx="3" fill="#c55a24"/><rect x="34" y="100" width="10" height="12" rx="4" fill="#c55a24" transform="rotate(20 39 106)"/><rect x="76" y="100" width="10" height="12" rx="4" fill="#c55a24" transform="rotate(-20 81 106)"/><circle cx="60" cy="60" r="46" fill="#e0713e"/><circle cx="60" cy="60" r="38" fill="#fffaf2"/>' +
      [0, 1, 2, 3].map(function (k) { return '<rect x="58.5" y="25" width="3" height="6" rx="1.5" fill="#d9cfbf" transform="rotate(' + k * 90 + ' 60 60)"/>'; }).join("") +
      '<line x1="60" y1="60" x2="60" y2="40" stroke="#b8ad9c" stroke-width="3" stroke-linecap="round" transform="rotate(' + ha + ' 60 60)"/><line x1="60" y1="60" x2="60" y2="32" stroke="#d2c8b8" stroke-width="2" stroke-linecap="round" transform="rotate(' + ma + ' 60 60)"/><circle cx="60" cy="60" r="3" fill="#b8ad9c"/>' +
      eyes + '<ellipse cx="34" cy="68" rx="6" ry="3.8" fill="#f4a9a0" opacity=".8"/><ellipse cx="86" cy="68" rx="6" ry="3.8" fill="#f4a9a0" opacity=".8"/>' + mouth + (mood === "happy" ? '<path d="M104 30l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#f2c14e"/>' : "") + "</svg>";
  }
  var mood = "idle";
  function say(t, m, jump) { $("k_bubble").textContent = t; mood = m || "idle"; $("k_kinka").innerHTML = kinkaSVG(mood); if (jump) { var k = $("k_kinka"); k.classList.remove("jump"); void k.offsetWidth; k.classList.add("jump"); setTimeout(function () { k.classList.remove("jump"); }, 650); } }
  function toastOld(msg) { var t = $("toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("on"); }, 2800); }

  // ===== 描画 =====
  var viewPeriod = null;
  function renderHome() {
    var d = now(), t = today(), dd = day(t);
    $("k_clock").innerHTML = pad(d.getHours()) + ":" + pad(d.getMinutes()) + "<small>" + (d.getMonth() + 1) + "月" + d.getDate() + "日（" + WD[d.getDay()] + "）" + (clockOverride != null ? "・デモの時刻" : "") + "</small>";
    $("k_tSched").textContent = schedLabel(dd) || "休日";
    $("k_tIn").textContent = dd.in != null ? hm(dd.in) : "-"; $("k_tInM").textContent = dd.in != null ? (dd.inM || "") : "";
    $("k_tOut").textContent = dd.out != null ? hm(dd.out) : "-"; $("k_tOutM").textContent = dd.out != null ? (dd.outM || "") : "";
    var b = $("k_punchBtn");
    if (dd.in == null) { b.className = "punch"; b.innerHTML = "出勤する<small>1タップで打刻（位置(携帯)・" + DIV + "）</small>"; b.disabled = false; }
    else if (dd.out == null) { b.className = "punch out"; b.innerHTML = "退勤する<small>押したら今日のまとめを出します</small>"; b.disabled = false; }
    else { b.className = "punch done"; b.innerHTML = "今日はおつかれさま<small>出勤 " + hm(dd.in) + "／退勤 " + hm(dd.out) + "</small>"; b.disabled = true; }
    var al = alertsList();
    $("k_alertCard").classList.toggle("hide", !al.length);
    $("k_alerts").innerHTML = al.map(function (a, i) { return '<div class="alert' + (a.kind === "fix" ? " red" : "") + '"><div><b>' + esc(a.text) + "</b>" + esc(a.sub) + '</div><button type="button" class="go" data-alert="' + i + '">申請する</button></div>'; }).join("");
    var pt = periodTotals(periodOf(t)), lim = 45 * 60;
    $("k_otA").style.width = Math.min(100, pt.ot / lim * 100) + "%";
    $("k_otC").style.width = Math.min(100 - Math.min(100, pt.ot / lim * 100), pt.cand / lim * 100) + "%";
    $("k_otVal").textContent = "承認済 " + dur(pt.ot) + (pt.cand ? "＋未申請 " + dur(pt.cand) : "");
    $("k_otNote").textContent = "締め期間 " + periodLabel(periodOf(t)) + "。濃い青が承認済みの残業、しま模様が未申請の候補です。";
    $("k_balances").innerHTML = [["有休", S.bal["有休"]], ["振休", S.bal["振休"]], ["シーズン休暇", S.bal["シーズン休暇"]], ["子の看護休暇", "0/0H"]].map(function (x) { return "<div><span>" + x[0] + "</span><b>" + x[1] + (typeof x[1] === "number" ? "<small>日</small>" : "") + "</b></div>"; }).join("");
  }
  function renderTC() {
    var p = viewPeriod || periodOf(today());
    $("k_pLabel").textContent = periodLabel(p);
    var t = periodTotals(p);
    $("k_pSum").innerHTML = [["所定", h2(t.shotei)], ["残業", h2(t.ot)], ["休憩", h2(t.brk)], ["労働合計", h2(t.total)], ["出勤日数", t.days + "<small>日</small>"], ["遅刻", t.late + "<small>回</small>"], ["早退", t.early + "<small>回</small>"], ["未申請候補", h2(t.cand)]].map(function (x) { return "<div><span>" + x[0] + "</span><b>" + x[1] + "</b></div>"; }).join("");
    var rows = ['<tr><th></th><th>日付</th><th>スケジュール</th><th>出勤〜退勤</th><th>労働<br>（残業）</th></tr>'], tdy = today();
    for (var d = toDate(p.s); dstr(d) <= p.e; d = addDays(d, 1)) {
      var ds = dstr(d), dd = S.days[ds] || blankDay(ds), pp = dd.pat ? pat(dd.pat) : null, c = calc(ds), w = d.getDay();
      var cls = (w === 6 ? "sat" : w === 0 ? "sun" : "") + (ds === tdy ? " tdy" : "");
      var pk = !pp ? "none" : pp.kind === "shift" ? "" : pp.kind;
      var outTxt = dd.out != null ? hm(dd.out) : (dd.in != null && ds < tdy ? '<span class="warn">なし</span>' : "");
      var flag = (c.after >= (S.th || 10) && !hasReq(ds, "時間外勤務申請", "予定後時間外勤務")) ? ' <span class="warn">●</span>' : "";
      var pend = pendingSchedFor(ds);
      var label = pp ? schedLabel(dd).replace("（基本9-18）", "") : (w === 0 ? "法定休日" : "法定外休日");
      rows.push('<tr class="' + cls + '"><td><button type="button" class="menu" data-day="' + ds + '" aria-label="申請">≡</button></td><td class="dt">' + (d.getMonth() + 1) + "/" + d.getDate() + "（" + WD[w] + '）</td><td><span class="pt ' + pk + '">' + esc(label) + "</span>" + (pend ? '<br><small class="warn">→ ' + esc((pend.half ? pend.pat + "＋" + pend.half : pend.pat).replace("（基本9-18）", "")) + "（申請中）</small>" : "") + "</td><td>" + (dd.in != null ? hm(dd.in) + "〜" + outTxt : "") + flag + "</td><td>" + (c.total ? h2(c.total) + (c.ot ? "<br><small>（" + h2(c.ot) + "）</small>" : "") : "") + "</td></tr>");
    }
    $("k_tcTable").innerHTML = rows.join("");
    var mine = S.reqs.filter(function (r) { return r.who === EMP.name; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    $("k_myReq").innerHTML = mine.length ? mine.map(function (r) { return '<li><div class="row"><span class="ttl">' + esc(r.type) + "</span>" + stLabel(r.status) + '</div><div class="sub">' + jp(r.date) + "　" + esc(reqDetail(r)) + "</div></li>"; }).join("") : '<li class="sub">申請はまだありません。</li>';
  }
  function stLabel(s) { var c = s === "承認" ? "a" : s === "却下" ? "r" : s === "反映待ち" || s === "確認中" ? "q" : "p"; return '<span class="kst ' + c + '">' + esc(s) + "</span>"; }
  function itemLabel(it) { return jp(it.date) + " " + (it.half ? it.pat + "＋" + it.half + (it.halfType && it.halfType !== "有休" ? "（" + it.halfType + "）" : "") : it.pat); }
  function reqDetail(r) {
    if (r.type === "時間外勤務申請") return r.sub + " " + hm(r.from) + "〜" + hm(r.to) + "（" + dur(r.to - r.from) + "）";
    if (r.type === "打刻申請") return r.rows.map(function (x) { return x.kind + " " + hm(x.t); }).join("、");
    if (r.type === "スケジュール申請（一括）") return r.items.length + "日分：" + r.items.slice(0, 3).map(itemLabel).join("、") + (r.items.length > 3 ? " ほか" : "");
    return "";
  }
  function renderMgr() {
    var pend = S.reqs.filter(function (r) { return r.status === "申請中"; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    $("k_pending").innerHTML = pend.length ? pend.map(function (r) {
      var detail = r.type === "スケジュール申請（一括）" ? r.items.map(function (it) { return "<div>・" + esc(itemLabel(it)) + "</div>"; }).join("") : esc(reqDetail(r));
      return '<li><div class="row"><span class="ttl">' + esc(r.who) + "：" + esc(r.type) + '</span></div><div class="sub">' + (r.type === "スケジュール申請（一括）" ? "" : jp(r.date) + "　") + detail + "<div>" + esc(r.msg || "") + '</div></div><div class="ap"><button type="button" class="y" data-ok="' + r.id + '">承認</button><button type="button" class="n" data-ng="' + r.id + '">却下</button></div></li>';
    }).join("") : '<li class="sub">承認待ちはありません。</li>';
    $("k_bulkOk").disabled = !pend.length;
    var b = $("k_badge"); b.textContent = pend.length; b.classList.toggle("hide", !pend.length);
  }
  var PRESETS = [[null, "いま"], [540, "9:00"], [720, "12:00"], [1080, "18:00"], [1170, "19:30"]];
  function renderHow() {
    $("k_timebar").innerHTML = PRESETS.map(function (p, i) { return '<button type="button" data-preset="' + i + '" class="' + (p[0] === clockOverride ? "on" : "") + '">' + p[1] + "</button>"; }).join("");
    var r = restricted();
    $("k_win").className = "win " + (r ? "ng" : "ok");
    $("k_win").textContent = (r ? "いまはAPIの利用禁止時間帯です。打刻以外は待ち行列に入れ、明けたら送ります。" : "いまはAPIを使える時間帯です。") + (S.queue.length ? "（待ち " + S.queue.length + "件）" : "");
    $("k_log").innerHTML = S.log.length ? S.log.map(function (l) { var c = l.state.indexOf("待ち") === 0 ? "q" : "ok"; return "<li>" + l.t + ' <span class="m">' + l.method + "</span> " + esc(l.path) + '<br><span class="' + c + '">' + esc(l.state) + "</span>　" + esc(l.desc) + "</li>"; }).join("") : "<li>まだ記録はありません。</li>";
    Array.prototype.forEach.call($("k_thSeg").children, function (x) { x.classList.toggle("on", +x.getAttribute("data-th") === (S.th || 10)); });
    var C = [
      ["シフト申請（1期間分）", "日数×約7", "パターンを選んで日付を押す＋勤革時で1回", "日の≡ → スケジュール申請 → パターンを長い一覧から選ぶ → 予定を確認 → 申請メッセージ → 申請、を変える日の数だけ", "在宅・有休・半休も同じ画面で。1期間分をまとめて勤革時の一括申請で1回で出す"],
      ["時間外勤務申請", "約8", "1＋勤革時で申請", "日の≡ → 時間外勤務申請 → 種別 → 終了日 → 終了時刻を入力 → 申請メッセージ → 申請", "通知の「申請する」で中身ができる。勤革時で貼って申請。出たかは自動確認"],
      ["打刻申請", "約7", "1＋勤革時で申請", "日の≡ → 打刻申請 → 打刻種別 → 時刻を4桁で入力 → 打刻所属を確認 → 申請メッセージ → 申請", "打ち忘れの通知から。中身ができた状態で勤革時へ"],
      ["上長の承認", "―", "1", "", "キンカくんで1タップ。勤革時の承認として残る"]
    ];
    $("k_cmp").innerHTML = C.map(function (r) { return '<div class="lbl" style="margin-top:10px;">' + r[0] + '</div><div class="cmp"><div class="b"><span>いまの勤革時</span><b style="font-size:16px;">' + r[1] + '</b></div><div class="a"><span>キンカくん</span><b style="font-size:13px;">' + r[2] + "</b></div></div>" + (r[3] ? '<p class="steps">いま：' + esc(r[3]) + "</p>" : "") + '<p class="steps">キンカくん：' + esc(r[4]) + "</p>"; }).join("");
  }
  function renderAll() { day(today()); renderHome(); renderTC(); renderMgr(); renderHow(); $("k_kinka").innerHTML = kinkaSVG(mood); }

  // ===== タブ =====
  function showTab(n) {
    if (window.LKApp) window.LKApp.showTab(n === "log" ? "home" : n === "mgr" ? "admin" : n === "tc" ? "tc" : n === "how" ? "more" : "kinka");
  }
  function showTabOld(n) {
    Array.prototype.forEach.call(document.querySelectorAll("#k_nav button"), function (x) { x.classList.toggle("on", x.getAttribute("data-tab") === n); });
    if (n === "log") return;
    Array.prototype.forEach.call(document.querySelectorAll(".tabpane"), function (p) { p.classList.remove("on"); });
    $("tab-" + n).classList.add("on"); window.scrollTo(0, 0);
    if (n === "log") return;
  }
  Array.prototype.forEach.call(document.querySelectorAll(".kk [data-tabgo]"), function (b) { b.addEventListener("click", function () { showTab(b.getAttribute("data-tabgo")); }); });
  $("k_pPrev").addEventListener("click", function () { var p = viewPeriod || periodOf(today()); viewPeriod = periodOf(dstr(addDays(toDate(p.s), -1))); renderTC(); });
  $("k_pNext").addEventListener("click", function () { var p = viewPeriod || periodOf(today()); viewPeriod = nextPeriod(p); renderTC(); });

  // ===== 打刻（APIで勤革時に直接登録＝正式） =====
  $("k_punchBtn").addEventListener("click", function () {
    var t = today(), dd = day(t), m = nowMin(), p = dd.pat ? pat(dd.pat) : null, loc = p && p.home ? "位置(携帯) 在宅" : "位置(携帯) オフィス";
    if (dd.in == null) {
      dd.in = m; dd.inM = loc; api("POST", "/daily-workings/timerecord/" + EMP.key, "出勤打刻 " + hm(m) + "（code:1、打刻所属：" + DIV + "、緯度・経度つき）", true); save();
      var b0 = bridge(); b0.session = { date: t, start: Date.now(), inMin: m }; b0.finish = null; setBridge(b0);
      renderAll(); renderLk(); window.dispatchEvent(new CustomEvent("kinka:session"));
      say(p && p.kind === "shift" && m > p.s ? "出勤を記録したよ。予定（" + hm(p.s) + "）より少しおそめだね。ログくんの計測も始めたよ。" : "出勤を記録したよ。ログくんの計測も始めたよ！", "happy", true); toast("出勤 " + hm(m) + " を打刻・ログくんの計測を開始しました"); return;
    }
    if (dd.out == null) {
      dd.out = Math.max(m, dd.in + 1); dd.outM = loc; api("POST", "/daily-workings/timerecord/" + EMP.key, "退勤打刻 " + hm(dd.out) + "（code:2、打刻所属：" + DIV + "、緯度・経度つき）", true);
      var wm = workMinOf(dd);
      setBridge({ session: null, finish: { date: t, inMin: dd.in, outMin: dd.out, workMin: wm, at: Date.now(), done: false } });
      S.pendingSummary = t; save(); renderAll(); renderLk();
      say("おつかれさま！ログくんでジョブをつけよう。", "happy", true);
      handoff(wm);
    }
  });
  // 退勤 → ログくんのジョブ入力へ
  function handoff(wm) {
    toast("ログくんの計測を終了しました（勤務 " + h2(wm) + "h）。ジョブを入力しましょう");
    window.dispatchEvent(new CustomEvent("kinka:finish"));
  }
  function handoffOld(wm) {
    $("k_mbox").innerHTML = '<div class="handoff"><div class="pic">🌱</div><h3>ログくんの計測を終了しました</h3><p class="d" style="text-align:center;">今日の勤務 <b style="font-size:16px;color:#2f2d2a;">' + h2(wm) + 'h</b>（休憩を除く）<br>ジョブの入力画面へ移ります…</p><a class="big" href="./#jobs" id="k_hoGo">すぐ移る</a></div>';
    $("k_modal").classList.add("on");
  }
  function showSummary(ds) {
    var d = S.days[ds], c = calc(ds), work = Math.max(0, d.out - d.in - (c.brk || 0)), lg = loggedHours(ds), th = S.th || 10;
    var html = '<h3>今日のまとめ</h3>' + (work / 60 - lg.h < 0.5 && lg.src === "ログくん" ? '<p class="d" style="text-align:center;">🌱 ジョブログの入力も完了しています</p>' : "") + '<div class="diff"><div><span>勤怠（休憩除く）</span><b>' + h2(work) + 'h</b></div><div><span>ジョブログ（' + lg.src + '）</span><b>' + lg.h.toFixed(2) + "h</b></div></div>";
    if (work / 60 - lg.h >= 0.5) html += '<div class="alert"><div><b>ジョブログが ' + (Math.round((work / 60 - lg.h) * 100) / 100) + "h 少ないです</b>ログくんで残りをつけましょう</div></div>";
    if (c.after >= th) html += '<div class="alert"><div><b>予定（' + hm(workWindow(pat(d.pat), d.half).e) + "）より " + dur(c.after) + " 遅く退勤しました</b>業務なら予定後時間外勤務の申請が必要です</div></div>";
    html += '<div style="height:12px;"></div>';
    if (c.after >= th) html += '<button class="big warm" type="button" id="k_sumOt">時間外勤務を申請する</button><div style="height:8px;"></div>';
    if (work / 60 - lg.h >= 0.5) html += '<button class="big" type="button" id="k_sumLog">🌱 ログくんでジョブログをつける</button><div style="height:8px;"></div>';
    html += '<button class="mini" type="button" id="k_sumClose" style="width:100%;">' + (work / 60 - lg.h >= 0.5 ? "あとで" : "とじる") + "</button>";
    $("k_mbox").innerHTML = html; $("k_modal").classList.add("on");
    $("k_sumClose").onclick = function () { $("k_modal").classList.remove("on"); };
    if ($("k_sumLog")) $("k_sumLog").onclick = function () { $("k_modal").classList.remove("on"); window.dispatchEvent(new CustomEvent("kinka:jobs")); };
    if ($("k_sumOt")) $("k_sumOt").onclick = function () { $("k_modal").classList.remove("on"); openOT(ds, "予定後時間外勤務"); };
  }

  // ===== シート共通 =====
  function openSheet(html) { $("k_sheetBody").innerHTML = html; $("k_backdrop").classList.add("on"); $("k_sheet").classList.add("on"); $("k_sheet").scrollTop = 0; }
  function closeSheet() { $("k_backdrop").classList.remove("on"); $("k_sheet").classList.remove("on"); }
  $("k_closeSheet").addEventListener("click", closeSheet); $("k_backdrop").addEventListener("click", closeSheet);
  $("k_modal").addEventListener("click", function (e) { if (e.target === this) this.classList.remove("on"); });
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
  function dayChips(days) { return days.map(function (d) { return { v: d, l: jp(d) }; }); }
  // 勤革時で出す申請：コピーして（本番は勤革時の該当画面を開く）、出たかはAPIで自動確認
  function sendToKot(r, text, kindPath) {
    copyText(text).then(function () { toast("内容をコピーしました。勤革時で貼って申請してください（デモでは開かず、数秒後に申請が出た扱いにします）"); }, function () { toast("勤革時で申請してください（デモでは数秒後に申請が出た扱いにします）"); });
    r.status = "確認中"; S.reqs.push(r); save(); closeSheet(); renderAll();
    setTimeout(function () {
      if (r.status !== "確認中") return;
      r.status = "申請中";
      api("GET", "/requests/" + kindPath + "/" + r.date.slice(0, 7), r.type + "が勤革時に出ていることを確認", false);
      save(); renderAll(); toast("勤革時に" + r.type + "が出たのを確認しました");
    }, 3500);
  }

  // ===== シフト申請（一括）：在宅・有休・半休もパターンの一つとして =====
  function openBulk(preDate) {
    var p = periodOf(preDate || today());
    if (!preDate && toDate(p.e) - toDate(today()) < 7 * 86400000) p = nextPeriod(p);
    var st = { p: p, brush: "在宅勤務（基本9-18）", half: "", draft: {}, msg: MSG };
    function quick() {
      var cnt = {}; Object.keys(S.days).forEach(function (ds) { var x = S.days[ds].pat; if (x && pat(x) && pat(x).kind === "shift") cnt[x] = (cnt[x] || 0) + 1; });
      var arr = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; });
      ["基本（9-18）", "在宅勤務（基本9-18）"].forEach(function (x) { if (arr.indexOf(x) < 0) arr.push(x); });
      return arr.slice(0, 5).concat(["有休"]);
    }
    function brushChips() {
      var q = quick();
      var h = '<div class="grp">よく使う</div><div class="chips" data-brush-group="1">' + q.map(function (id) { var x = pat(id); return '<button type="button" class="chip ' + (x.kind === "shift" ? "shift" : x.kind) + (st.brush === id && !st.half ? " on" : "") + '" data-brush="' + esc(id) + '">' + esc(id) + (x.bal && S.bal[x.bal] != null ? "<small>残 " + S.bal[x.bal] + "日</small>" : "") + "</button>"; }).join("") +
        '<button type="button" class="chip leave' + (st.half === "午前半休" ? " on" : "") + '" data-half="午前半休">午前半休<small>有休0.5日</small></button><button type="button" class="chip leave' + (st.half === "午後半休" ? " on" : "") + '" data-half="午後半休">午後半休<small>有休0.5日</small></button></div>';
      h += '<div class="grp">ほかのパターン</div><select class="tin" id="k_brushSel"><option value="">一覧から選ぶ…</option>' + PATTERNS.filter(function (x) { return q.indexOf(x.id) < 0; }).map(function (x) { return '<option value="' + esc(x.id) + '"' + (st.brush === x.id && !st.half ? " selected" : "") + ">" + esc(x.name) + (x.kind === "shift" ? "（" + hm(x.s) + "-" + hm(x.e) + "）" : "") + "</option>"; }).join("") + "</select>";
      return h;
    }
    function rowsHTML() {
      var out = [];
      for (var d = toDate(st.p.s); dstr(d) <= st.p.e; d = addDays(d, 1)) {
        var ds = dstr(d); if (isOffDay(ds)) continue;
        var cur = S.days[ds] || blankDay(ds), dr = st.draft[ds], pend = pendingSchedFor(ds), past = ds < today() || !!pend;
        var curL = (schedLabel(cur) || "なし").replace("（基本9-18）", ""), newL = dr ? (dr.half ? (cur.pat || "基本（9-18）").replace("（基本9-18）", "") + "＋" + dr.half : dr.pat.replace("（基本9-18）", "")) : "";
        out.push('<button type="button" class="brow' + (dr ? " chg" : "") + (past ? " past" : "") + '" data-ds="' + ds + '"' + (past ? " disabled" : "") + '><span class="bd">' + jp(ds) + '</span><span class="bc">' + esc(curL) + "</span>" + (pend ? '<span class="bn">申請中 → ' + esc((pend.half ? pend.pat + "＋" + pend.half : pend.pat).replace("（基本9-18）", "")) + "</span>" : "") + (dr ? '<span class="bn">→ ' + esc(newL) + "</span>" : "") + "</button>");
      }
      return out.join("");
    }
    function draw() {
      $("k_bkPeriod").textContent = periodLabel(st.p);
      $("k_bkBrush").innerHTML = brushChips();
      $("k_bkRows").innerHTML = rowsHTML();
      var n = Object.keys(st.draft).length;
      $("k_bkGo").disabled = !n; $("k_bkGo").textContent = n ? "勤革時に一括申請する（" + n + "日分）" : "日付を押してパターンを当てはめてください";
      $("k_bkCur").textContent = st.half ? "いま選んでいるもの：" + st.half + "（有休）" : "いま選んでいるもの：" + st.brush;
    }
    openSheet('<h3>🗓 シフト申請（一括）</h3><p class="d" style="text-align:center;">パターンを選んで、日付を押していくだけ。在宅・有休・半休も同じです</p>' +
      '<div class="period"><button type="button" id="k_bkPrev">‹</button><b id="k_bkPeriod"></b><button type="button" id="k_bkNext">›</button></div>' +
      '<div id="k_bkBrush"></div><p class="d" id="k_bkCur" style="margin:8px 0 0;font-weight:800;color:var(--main-d);"></p>' +
      '<div class="krow" style="margin-top:8px;"><button type="button" class="mini" id="k_bkAll">残りの平日に全部当てる</button><button type="button" class="mini" id="k_bkClr">やり直す</button></div>' +
      '<div id="k_bkRows" class="brows"></div>' +
      '<span class="lbl">申請メッセージ</span>' + chipsHTML("msg", [MSG, "業務都合のため", "私用のため"].map(function (m) { return { v: m, l: m }; }), st.msg) +
      '<div style="height:12px;"></div><button class="big" type="button" id="k_bkGo"></button>' +
      '<div class="knote">勤革時のAPIでは申請を作れないため、送信は勤革時のスケジュール申請（一括）で1回行います。内容は勤革時の一括画面と同じ日付順でコピーします。出たかどうかはキンカくんが自動で確認し、上長は承認タブから1タップで承認できます（勤革時の承認として残ります）。</div>');
    var root = $("k_sheetBody");
    bindChips(root, st);
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-brush]"), h = e.target.closest("[data-half]"), r = e.target.closest("[data-ds]");
      if (b) { st.brush = b.getAttribute("data-brush"); st.half = ""; draw(); return; }
      if (h) { st.half = h.getAttribute("data-half"); draw(); return; }
      if (r && !r.disabled) {
        var ds = r.getAttribute("data-ds"), cur = S.days[ds] || blankDay(ds);
        if (st.draft[ds] && ((st.half && st.draft[ds].half === st.half) || (!st.half && st.draft[ds].pat === st.brush && !st.draft[ds].half))) { delete st.draft[ds]; draw(); return; }
        if (st.half) { var cp = pat(cur.pat); if (!cp || cp.kind !== "shift") { toast("勤務の予定がない日は半休にできません"); return; } st.draft[ds] = { date: ds, pat: cur.pat, half: st.half, halfType: "有休" }; }
        else st.draft[ds] = { date: ds, pat: st.brush };
        draw();
      }
    });
    root.addEventListener("change", function (e) { if (e.target.id === "k_brushSel" && e.target.value) { st.brush = e.target.value; st.half = ""; draw(); } });
    $("k_bkPrev").onclick = function () { st.p = periodOf(dstr(addDays(toDate(st.p.s), -1))); draw(); };
    $("k_bkNext").onclick = function () { st.p = nextPeriod(st.p); draw(); };
    $("k_bkClr").onclick = function () { st.draft = {}; draw(); };
    $("k_bkAll").onclick = function () {
      for (var d = toDate(st.p.s); dstr(d) <= st.p.e; d = addDays(d, 1)) { var ds = dstr(d); if (isOffDay(ds) || ds < today() || st.draft[ds] || pendingSchedFor(ds)) continue; var cur = S.days[ds] || blankDay(ds); if (st.half) { if (pat(cur.pat) && pat(cur.pat).kind === "shift") st.draft[ds] = { date: ds, pat: cur.pat, half: st.half, halfType: "有休" }; } else st.draft[ds] = { date: ds, pat: st.brush }; }
      draw();
    };
    $("k_bkGo").onclick = function () {
      var items = Object.keys(st.draft).sort().map(function (k) { return st.draft[k]; });
      if (!items.length) return;
      var need = items.reduce(function (a, it) { return a + (it.half ? 0.5 : it.pat === "有休" ? 1 : 0); }, 0);
      var held = 0; S.reqs.forEach(function (r) { if (r.who === EMP.name && r.type === "スケジュール申請（一括）" && (r.status === "申請中" || r.status === "確認中" || r.status === "反映待ち")) r.items.forEach(function (it) { held += it.half ? 0.5 : it.pat === "有休" ? 1 : 0; }); });
      if (need + held > (S.bal["有休"] || 0)) { toast("有休が足りません（残り " + S.bal["有休"] + "日、うち申請中 " + held + "日）"); return; }
      var text = "【スケジュール申請（一括）】" + periodLabel(st.p) + "\n" + items.map(function (it) { var x = pat(it.pat); return it.date.replace(/-/g, "/") + "　" + (it.half ? "半休種別：" + it.half + "（" + it.halfType + "）" : "パターン：" + it.pat + (x && x.kind === "shift" ? "（" + hhmm(x.s) + "-" + hhmm(x.e) + "）" : "")); }).join("\n") + "\n申請メッセージ：" + st.msg;
      sendToKot({ id: uid(), type: "スケジュール申請（一括）", who: EMP.name, date: items[0].date, items: items, msg: st.msg, status: "確認中" }, text, "schedules");
      say("勤革時に出したら、あとは上長の承認を待つだけ。", "happy", true);
    };
    draw();
  }

  // ===== 時間外勤務申請 =====
  function openOT(date, sub) {
    var days = workDays(0, 8, -1); date = date || days[0]; if (days.indexOf(date) < 0) days.unshift(date);
    var st = { date: date, sub: sub || "予定後時間外勤務", end: "", msg: MSG };
    function info() { var d = S.days[st.date] || {}, p = d.pat ? pat(d.pat) : null; if (!p || p.kind !== "shift") return null; return { p: p, d: d, w: workWindow(p, d.half) }; }
    function opts() {
      var x = info(); if (!x) return []; var o = [];
      if (st.sub === "予定後時間外勤務") { if (x.d.out != null && x.d.out > x.w.e) o.push({ v: x.d.out, l: hm(x.d.out) + "<small>退勤打刻どおり</small>" }); [30, 60, 90, 120, 180].forEach(function (m) { if (!o.some(function (y) { return +y.v === x.w.e + m; })) o.push({ v: x.w.e + m, l: hm(x.w.e + m) + "<small>+" + dur(m) + "</small>" }); }); }
      else { if (x.d.in != null && x.d.in < x.w.s) o.push({ v: x.d.in, l: hm(x.d.in) + "<small>出勤打刻どおり</small>" }); [30, 60, 90].forEach(function (m) { if (!o.some(function (y) { return +y.v === x.w.s - m; })) o.push({ v: x.w.s - m, l: hm(x.w.s - m) + "<small>-" + dur(m) + "</small>" }); }); }
      return o;
    }
    function range() { var x = info(); if (!x || st.end === "") return null; return st.sub === "予定後時間外勤務" ? [x.w.e, +st.end] : [+st.end, x.w.s]; }
    function draw() {
      var o = opts(); if (st.end === "" && o.length) st.end = String(o[0].v);
      var x = info();
      $("k_otDay").textContent = x ? "スケジュール " + schedLabel(x.d) + (x.d.in != null ? "／出勤 " + hm(x.d.in) : "") + (x.d.out != null ? "／退勤 " + hm(x.d.out) : "") : "勤務のスケジュールなし";
      $("k_otFixed").textContent = !x ? "" : st.sub === "予定後時間外勤務" ? "開始時刻：" + hm(x.w.e) + "（退勤予定で固定）" : "終了時刻：" + hm(x.w.s) + "（出勤予定で固定）";
      $("k_otEnd").innerHTML = chipsHTML("end", o, st.end);
      var g = $("k_otEnd").querySelector("[data-group]");
      if (g) g.addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b) return; st.end = b.getAttribute("data-v"); Array.prototype.forEach.call(g.children, function (c) { c.classList.toggle("on", c === b); }); });
    }
    st.onChange = function (name) { if (name === "date" || name === "sub") st.end = ""; draw(); };
    openSheet('<h3>🌙 時間外勤務申請</h3><p class="d" style="text-align:center;">中身はここで用意。勤革時で貼って申請すれば完了です</p>' +
      '<span class="lbl">日付</span>' + chipsHTML("date", dayChips(days), st.date) + '<p class="d" id="k_otDay" style="margin:6px 0 0;"></p>' +
      '<span class="lbl">種別</span>' + chipsHTML("sub", [{ v: "予定後時間外勤務", l: "予定後時間外勤務<small>残業</small>" }, { v: "予定前時間外勤務", l: "予定前時間外勤務<small>早出（要確認）</small>" }], st.sub) +
      '<div class="fixed" id="k_otFixed" style="margin-top:10px;"></div><span class="lbl">時刻</span><div id="k_otEnd"></div>' +
      '<span class="lbl">申請メッセージ</span>' + chipsHTML("msg", OT_MSGS.map(function (m) { return { v: m, l: m }; }), st.msg) +
      '<div style="height:14px;"></div><button class="big warm" type="button" id="k_otGo">勤革時で申請する</button>');
    bindChips($("k_sheetBody"), st); draw();
    $("k_otGo").onclick = function () {
      var r = range(); if (!r) { toast("日付と時刻を選んでください"); return; }
      var text = "【時間外勤務申請】" + st.date.replace(/-/g, "/") + "\n時間外勤務：" + st.sub + "\n開始時刻：" + (r[0] >= 1440 ? "翌日 " : "当日 ") + hhmm(r[0]) + "\n終了時刻：" + (r[1] >= 1440 ? "翌日 " : "当日 ") + hhmm(r[1]) + "\n申請メッセージ：" + st.msg;
      sendToKot({ id: uid(), type: "時間外勤務申請", who: EMP.name, date: st.date, sub: st.sub, from: r[0], to: r[1], msg: st.msg, status: "確認中" }, text, "overtimes");
    };
  }

  // ===== 打刻申請 =====
  function openFix(date, kind) {
    var days = workDays(0, 8, -1); date = date || days[0]; if (days.indexOf(date) < 0) days.unshift(date);
    var st = { date: date, kind: kind || "退勤", t: "", msg: FIX_MSGS[1] };
    function opts() {
      var d = S.days[st.date] || {}, p = d.pat ? pat(d.pat) : null, o = [];
      if (p && p.kind === "shift") { var w = workWindow(p, d.half), base = st.kind === "出勤" ? w.s : st.kind === "退勤" ? w.e : st.kind === "休憩開始" ? 780 : 840; o.push({ v: base, l: hm(base) + "<small>予定どおり</small>" }); [15, 30, 60].forEach(function (m) { var v = base + (st.kind === "出勤" ? -m : m); o.push({ v: v, l: hm(v) }); }); }
      return o;
    }
    function draw() {
      var d = S.days[st.date] || {};
      $("k_fxDay").textContent = "スケジュール " + (schedLabel(d) || "なし") + "／出勤 " + (d.in != null ? hm(d.in) : "なし") + "／退勤 " + (d.out != null ? hm(d.out) : "なし");
      var o = opts(); if (st.t === "" && o.length) st.t = String(o[0].v);
      $("k_fxT").innerHTML = chipsHTML("t", o, st.t);
      var g = $("k_fxT").querySelector("[data-group]");
      if (g) g.addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b) return; st.t = b.getAttribute("data-v"); $("k_fxIn").value = ""; Array.prototype.forEach.call(g.children, function (c) { c.classList.toggle("on", c === b); }); });
    }
    st.onChange = function (name) { if (name === "date" || name === "kind") st.t = ""; draw(); };
    openSheet('<h3>✏️ 打刻申請</h3><p class="d" style="text-align:center;">中身はここで用意。勤革時で貼って申請すれば完了です</p>' +
      '<span class="lbl">日付</span>' + chipsHTML("date", dayChips(days), st.date) + '<p class="d" id="k_fxDay" style="margin:6px 0 0;"></p>' +
      '<span class="lbl">打刻種別</span>' + chipsHTML("kind", ["出勤", "退勤", "休憩開始", "休憩終了"].map(function (x) { return { v: x, l: x }; }), st.kind) +
      '<span class="lbl">打刻時刻</span><div id="k_fxT"></div><div style="height:8px;"></div><input class="tin sm" id="k_fxIn" inputmode="numeric" maxlength="4" placeholder="hhmm">' +
      '<div class="fixed" style="margin-top:10px;">打刻所属：' + DIV + '</div>' +
      '<span class="lbl">申請メッセージ</span>' + chipsHTML("msg", FIX_MSGS.map(function (m) { return { v: m, l: m }; }), st.msg) +
      '<div style="height:14px;"></div><button class="big warm" type="button" id="k_fxGo">勤革時で申請する</button>');
    bindChips($("k_sheetBody"), st); draw();
    $("k_fxIn").addEventListener("input", function () { var v = this.value.replace(/\D/g, ""); if (v.length === 4 && +v.slice(2) < 60 && +v.slice(0, 2) < 24) { st.t = String(+v.slice(0, 2) * 60 + +v.slice(2)); Array.prototype.forEach.call(document.querySelectorAll("#k_fxT [data-v]"), function (c) { c.classList.remove("on"); }); } });
    $("k_fxGo").onclick = function () {
      if (st.t === "") { toast("時刻を選んでください"); return; }
      var text = "【打刻申請】" + st.date.replace(/-/g, "/") + "\n打刻種別：" + st.kind + "\n打刻時刻：" + st.date.replace(/-/g, "/") + " " + hhmm(+st.t) + "\n打刻所属：" + DIV + "\n申請メッセージ：" + st.msg;
      sendToKot({ id: uid(), type: "打刻申請", who: EMP.name, date: st.date, rows: [{ kind: st.kind, t: +st.t }], msg: st.msg, status: "確認中" }, text, "timerecords");
    };
  }

  Array.prototype.forEach.call(document.querySelectorAll("[data-open]"), function (b) { b.addEventListener("click", function () { var k = b.getAttribute("data-open"); if (k === "ot") openOT(); else if (k === "bulk") openBulk(); else openFix(); }); });
  $("k_alerts").addEventListener("click", function (e) { var b = e.target.closest("[data-alert]"); if (!b) return; var a = alertsList()[+b.getAttribute("data-alert")]; if (!a) return; if (a.kind === "ot") openOT(a.ds, a.sub2); else openFix(a.ds, "退勤"); });
  $("k_tcTable").addEventListener("click", function (e) {
    var b = e.target.closest("[data-day]"); if (!b) return; var ds = b.getAttribute("data-day");
    $("k_mbox").innerHTML = '<h3>' + jp(ds) + ' の申請</h3><div class="menuopt"><button type="button" data-m="sched">シフト申請（在宅・休み・半休）</button><button type="button" data-m="ot">時間外勤務申請</button><button type="button" data-m="fix">打刻申請</button></div><div style="height:10px;"></div><button class="mini" type="button" data-m="x" style="width:100%;">とじる</button>';
    $("k_modal").classList.add("on");
    $("k_mbox").onclick = function (ev) { var m = ev.target.closest("[data-m]"); if (!m) return; $("k_modal").classList.remove("on"); $("k_mbox").onclick = null; var k = m.getAttribute("data-m"); if (k === "sched") openBulk(ds); else if (k === "ot") openOT(ds); else if (k === "fix") openFix(ds); };
  });

  // ===== 承認（勤革時の申請を、勤革時の承認APIで承認＝正式） =====
  function applyApproved(r) {
    if (r.who !== EMP.name) return;
    if (r.type === "打刻申請") r.rows.forEach(function (x) { var d = day(r.date); if (x.kind === "退勤") { d.out = x.t; d.outM = "申請承認"; } if (x.kind === "出勤") { d.in = x.t; d.inM = "申請承認"; } });
    if (r.type === "スケジュール申請（一括）") r.items.forEach(function (it) {
      var d = day(it.date);
      if (it.half) { d.half = it.half; d.halfType = it.halfType; S.bal[it.halfType] = Math.max(0, Math.round((S.bal[it.halfType] - 0.5) * 10) / 10); }
      else { d.pat = it.pat; d.half = null; var p = pat(it.pat); if (p && p.bal && S.bal[p.bal] != null) S.bal[p.bal] = Math.max(0, Math.round((S.bal[p.bal] - 1) * 10) / 10); }
    });
  }
  function decide(id, ok) {
    var r = null; S.reqs.forEach(function (x) { if (x.id === id) r = x; }); if (!r || r.status !== "申請中") return;
    var res = api("PUT", "/requests/" + r.id, r.who + "の" + r.type + "を" + (ok ? "承認" : "却下") + "（勤革時の承認として記録）", false);
    if (!ok) { r.status = "却下"; return res; }
    if (res === "queued") r.status = "反映待ち"; else { r.status = "承認"; applyApproved(r); }
    return res;
  }
  $("k_pending").addEventListener("click", function (e) {
    var y = e.target.closest("[data-ok]"), n = e.target.closest("[data-ng]"); if (!y && !n) return;
    var res = decide((y || n).getAttribute(y ? "data-ok" : "data-ng"), !!y); save(); renderAll();
    toast(res === "queued" ? "受け付けました。利用禁止時間帯が明けたら勤革時に送ります" : y ? "承認しました" : "却下しました");
  });
  $("k_bulkOk").addEventListener("click", function () { var ids = S.reqs.filter(function (r) { return r.status === "申請中"; }).map(function (r) { return r.id; }), q = 0; ids.forEach(function (id) { if (decide(id, true) === "queued") q++; }); save(); renderAll(); toast(ids.length + "件を承認しました" + (q ? "（" + q + "件は時間帯が明けたら送信）" : "")); });

  // ===== しくみ =====
  $("k_timebar").addEventListener("click", function (e) { var b = e.target.closest("[data-preset]"); if (!b) return; clockOverride = PRESETS[+b.getAttribute("data-preset")][0]; var n = flushQueue(); renderAll(); toast(n ? "時間帯が明けたので、待ちの" + n + "件を送りました" : restricted() ? "いまはAPIの利用禁止時間帯です（打刻だけ使えます）" : "時刻を変えました"); });
  $("k_thSeg").addEventListener("click", function (e) { var b = e.target.closest("[data-th]"); if (!b) return; S.th = +b.getAttribute("data-th"); save(); renderAll(); toast("予定との差が" + S.th + "分以上で知らせます"); });
  $("k_resetBtn").addEventListener("click", function () { S = seed(); clockOverride = null; viewPeriod = null; save(); renderAll(); greet(); toast("デモを最初の状態に戻しました"); });

  function greet() {
    var t = today(), d = day(t), al = alertsList();
    if (!d.pat) say("今日はお休み。ゆっくりしてね。", "sleepy");
    else if (d.in == null) say("今日は " + schedLabel(d) + "。出勤ボタンを押してね。", "idle");
    else if (d.out == null) say(al.length ? "申請が出ていない日が" + al.length + "件あるよ。今のうちに片づけよう。" : "今日もいい調子。帰るときは退勤ボタンね。", al.length ? "worry" : "idle");
    else say("今日はおつかれさま。", "happy");
  }
  function toast(msg) { if (window.LKApp) window.LKApp.toast(msg); }
  load(); renderAll(); greet(); renderLk();
  setInterval(renderLk, 1000);
  (function () {
    var f = bridge().finish;
    if (S.pendingSummary && S.days[S.pendingSummary] && S.days[S.pendingSummary].out != null && (!f || f.done || f.date !== S.pendingSummary)) {
      var ds = S.pendingSummary; S.pendingSummary = null; save(); setTimeout(function () { showSummary(ds); }, 300);
    }
  })();
  window.addEventListener("storage", function (e) { if (e.key === BKEY) renderLk(); });
  window.addEventListener("logkun:jobsdone", function () {
    var ds = S.pendingSummary || today();
    if (S.days[ds] && S.days[ds].out != null) { S.pendingSummary = null; save(); renderAll(); setTimeout(function () { showSummary(ds); }, 250); }
  });
  window.Kinka = { render: function () { renderAll(); renderLk(); } };
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") { load(); renderAll(); renderLk(); } });

  setInterval(function () { var n = flushQueue(); renderHome(); if (n) { renderAll(); toast("待ちの" + n + "件を勤革時に送りました"); } }, 15000);
})();
