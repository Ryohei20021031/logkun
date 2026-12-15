#!/usr/bin/env node
/*
 * キンカくん ⇄ KING OF TIME（勤革時）中継サーバー
 *
 * なぜ必要か：
 *   ・勤革時のアクセストークンは会社全体の勤怠を読み書きできる「合鍵」。アプリ（GitHub Pages）には置けない
 *   ・勤革時 API は「登録した固定IPアドレス」からしか呼べない
 *   → 固定IPを持つこのサーバーだけがトークンを持ち、ログインした本人の分だけを中継する
 *
 * 動かし方（Node.js 18 以上・追加のライブラリ不要）：
 *   KOT_TOKEN=... FIREBASE_API_KEY=... RELAY_SECRET=... node kot-relay.js
 *
 * 環境変数：
 *   KOT_TOKEN          勤革時のアクセストークン（必須・絶対に GitHub に置かない）
 *   FIREBASE_API_KEY   キンカくんのログイン（Firebase）の apiKey（必須）
 *   RELAY_SECRET       でたらめな長い文字列（必須）。本人と従業員の結びつけの署名に使う
 *   ALLOWED_DOMAIN     ログインを許す会社メールのドメイン（既定 scope-inc.co.jp）
 *   ALLOWED_ORIGINS    アプリのURLの「オリジン」（既定 https://ryohei20021031.github.io）カンマ区切り
 *   KOT_BASE           既定 https://api.kingtime.jp/v1.0（テストではモックのURL）
 *   PORT               既定 8080
 *   EMAIL_ALIASES      任意。勤革時にメールが入っていない人の対応表 JSON 例：{"a@x.co.jp":"従業員コード"}
 *   FAKE_JST           テスト用。"HH:MM" を入れるとその時刻として動く
 */
"use strict";
const http = require("http");
const crypto = require("crypto");

const ENV = process.env;
const KOT_TOKEN = ENV.KOT_TOKEN || "";
const FIREBASE_API_KEY = ENV.FIREBASE_API_KEY || "";
const RELAY_SECRET = ENV.RELAY_SECRET || "";
const ALLOWED_DOMAIN = (ENV.ALLOWED_DOMAIN || "scope-inc.co.jp").toLowerCase();
const ALLOWED_ORIGINS = (ENV.ALLOWED_ORIGINS || "https://ryohei20021031.github.io").split(",").map((s) => s.trim()).filter(Boolean);
const KOT_BASE = (ENV.KOT_BASE || "https://api.kingtime.jp/v1.0").replace(/\/$/, "");
const IDT_BASE = (ENV.IDT_BASE || "https://identitytoolkit.googleapis.com").replace(/\/$/, "");
const PORT = +(ENV.PORT || 8080);
let EMAIL_ALIASES = {};
try { EMAIL_ALIASES = JSON.parse(ENV.EMAIL_ALIASES || "{}"); } catch (e) { console.error("EMAIL_ALIASES が JSON として読めません"); }

if (!KOT_TOKEN || !FIREBASE_API_KEY || RELAY_SECRET.length < 16) {
  console.error("KOT_TOKEN・FIREBASE_API_KEY・RELAY_SECRET（16文字以上）を設定してください");
  process.exit(1);
}

// ===== 時刻（日本時間） =====
function jstNow() {
  const d = new Date(Date.now() + 9 * 3600e3);
  if (ENV.FAKE_JST) { const [h, m] = ENV.FAKE_JST.split(":").map(Number); d.setUTCHours(h, m, 0, 0); }
  return d; // UTC のフィールドに日本時間が入っている
}
const p2 = (n) => String(n).padStart(2, "0");
function jstDate(d = jstNow()) { return d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate()); }
function jstIso(d = jstNow()) { return jstDate(d) + "T" + p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes()) + ":" + p2(d.getUTCSeconds()) + "+09:00"; }
// 勤革時の利用禁止時間帯（打刻の登録とトークン確認以外は使えない）：8:30〜10:00、17:30〜18:30
function busyWindow(d = jstNow()) {
  const m = d.getUTCHours() * 60 + d.getUTCMinutes();
  if (m >= 510 && m < 600) return { busy: true, until: "10:00" };
  if (m >= 1050 && m < 1110) return { busy: true, until: "18:30" };
  return { busy: false };
}

// ===== 勤革時 API =====
let backoffUntil = 0;
class ApiError extends Error { constructor(status, code, msg, extra) { super(msg); this.status = status; this.code = code; this.extra = extra || {}; } }
async function kot(method, path, body, opts = {}) {
  if (!opts.punch) {
    const w = busyWindow();
    if (w.busy) throw new ApiError(503, "busy_window", "勤革時の混雑時間帯のため " + w.until + " まで使えません", { until: w.until });
  }
  if (Date.now() < backoffUntil) throw new ApiError(503, "rate_limited", "勤革時の呼び出し回数の上限に達しました。少し待ってください");
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  let res, text;
  try {
    res = await fetch(KOT_BASE + path, {
      method,
      headers: { Authorization: "Bearer " + KOT_TOKEN, "Content-Type": "application/json; charset=utf-8" },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl.signal
    });
    text = await res.text();
  } catch (e) {
    throw new ApiError(502, "kot_unreachable", "勤革時につながりません");
  } finally { clearTimeout(timer); }
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
  if (res.ok) return data;
  const errs = (data && data.errors) || [];
  const code = errs[0] && errs[0].code;
  if (res.status === 429 || (res.status === 403 && String(code) === "105")) {
    backoffUntil = Date.now() + 60e3;
    throw new ApiError(503, "rate_limited", "勤革時の呼び出し回数の上限に達しました。1分ほど待ってください");
  }
  console.error("KOT", method, path, res.status, text && text.slice(0, 300));
  throw new ApiError(res.status === 400 ? 400 : 502, "kot_error", (errs[0] && errs[0].message) || "勤革時でエラーになりました（" + res.status + "）", { kot: errs });
}

// ===== かんたんなキャッシュ =====
const cache = new Map();
async function cached(key, ttlMs, fn, opts = {}) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return { data: hit.data, at: hit.at, stale: false };
  try {
    const data = await fn();
    cache.set(key, { data, at: Date.now() });
    if (cache.size > 500) cache.delete(cache.keys().next().value);
    return { data, at: Date.now(), stale: false };
  } catch (e) {
    // 混雑時間帯・回数制限のときは、古くても前回の結果を返す
    if (hit && opts.allowStale !== false && (e.code === "busy_window" || e.code === "rate_limited" || e.code === "kot_unreachable")) return { data: hit.data, at: hit.at, stale: true, reason: e.code, until: e.extra && e.extra.until };
    throw e;
  }
}
function dropCache(prefix) { for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k); }

// ===== ログイン確認（Firebase の ID トークン） =====
const authCache = new Map();
async function verifyUser(req) {
  const h = req.headers.authorization || "";
  const tok = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!tok) throw new ApiError(401, "no_login", "ログインしてください");
  const hk = crypto.createHash("sha256").update(tok).digest("hex");
  const c = authCache.get(hk);
  if (c && Date.now() - c.at < 5 * 60e3) return c.user;
  let data;
  try {
    const r = await fetch(IDT_BASE + "/v1/accounts:lookup?key=" + encodeURIComponent(FIREBASE_API_KEY), {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: tok })
    });
    data = await r.json();
    if (!r.ok) throw new Error("lookup " + r.status);
  } catch (e) { throw new ApiError(401, "bad_login", "ログインの確認ができませんでした。もう一度ログインしてください"); }
  const u = data && data.users && data.users[0];
  const email = u && String(u.email || "").toLowerCase();
  if (!email || email.split("@")[1] !== ALLOWED_DOMAIN) throw new ApiError(403, "bad_domain", "会社のメールアドレスでログインしてください");
  // 本人のメールだと確かめられた人だけ（他人のアドレスで登録して打刻する、を防ぐ）
  if (!u.emailVerified && ENV.ALLOW_UNVERIFIED !== "1") throw new ApiError(403, "unverified", "メールアドレスの確認がまだです。届いたメールのリンクを押してから開き直してください");
  const user = { email, uid: u.localId };
  authCache.set(hk, { user, at: Date.now() });
  if (authCache.size > 2000) authCache.delete(authCache.keys().next().value);
  return user;
}

// ===== 本人 ⇔ 勤革時の従業員 =====
const nameOf = (e) => [e.lastName, e.firstName].filter(Boolean).join(" ") || e.code || e.key;
async function directory() {
  const r = await cached("dir", 6 * 3600e3, async () => {
    const emps = await kot("GET", "/employees?additionalFields=emailAddresses");
    let admins = [];
    try { admins = await kot("GET", "/administrators?additionalFields=emailAddresses,associatedEmployees"); } catch (e) { if (e.code === "busy_window") throw e; console.error("administrators を読めません（権限を確認）", e.message); }
    return { emps: emps || [], admins: admins || [] };
  });
  return r.data;
}
function findEmployee(dir, email) {
  const alias = EMAIL_ALIASES[email];
  return dir.emps.find((e) => (alias && (e.code === alias || e.key === alias)) || (e.emailAddresses || []).some((a) => String(a).toLowerCase() === email)) || null;
}
function findAdmin(dir, email, emp) {
  return dir.admins.find((a) => (a.emailAddresses || []).some((x) => String(x).toLowerCase() === email) ||
    (emp && (a.associatedEmployees || []).some((x) => x === emp.key || x === emp.code || (x && (x.key === emp.key || x.code === emp.code)))) ) || null;
}
// 一度見つけた結びつきは署名付きで端末に持たせる（混雑時間帯で一覧が読めなくても打刻できるように）
function sign(obj) { const b = Buffer.from(JSON.stringify(obj)).toString("base64url"); return b + "." + crypto.createHmac("sha256", RELAY_SECRET).update(b).digest("base64url"); }
function unsign(s) {
  if (!s || s.indexOf(".") < 0) return null;
  const [b, mac] = s.split(".");
  const ok = crypto.createHmac("sha256", RELAY_SECRET).update(b).digest("base64url");
  if (mac.length !== ok.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(ok))) return null;
  try { return JSON.parse(Buffer.from(b, "base64url").toString()); } catch (e) { return null; }
}
async function whoAmI(req, user) {
  let dir;
  try { dir = await directory(); } catch (e) {
    // 従業員一覧が読めないとき（混雑時間帯・回数制限）は、前に渡した署名付きの結びつきを使う
    const bind = unsign(req.headers["x-kinka-binding"]);
    if (bind && bind.email === user.email && Date.now() - bind.at < 14 * 86400e3) return bind;
    if (e.code === "busy_window") throw new ApiError(503, "busy_window", "初回の接続は混雑時間帯（8:30〜10:00・17:30〜18:30）を避けてください", e.extra);
    throw e;
  }
  const emp = findEmployee(dir, user.email);
  if (!emp) throw new ApiError(404, "no_employee", "勤革時にこのメールアドレス（" + user.email + "）の従業員が見つかりません。管理者に勤革時の従業員設定でメールアドレスを登録してもらってください");
  const adm = findAdmin(dir, user.email, emp);
  return {
    email: user.email, at: Date.now(),
    emp: { key: emp.key, code: emp.code, name: nameOf(emp), divisionCode: emp.divisionCode, divisionName: emp.divisionName, typeCode: emp.typeCode },
    adm: adm ? { key: adm.key, name: adm.name } : null
  };
}

// ===== 申請データ =====
const REQ_TYPES = [["schedule", "schedules"], ["overtime", "overtimes"], ["timerecord", "timerecords"]];
async function monthRequests(month) {
  const out = [];
  let stale = false, at = Date.now(), until;
  for (const [type, path] of REQ_TYPES) {
    const r = await cached("req:" + path + ":" + month, 60e3, () => kot("GET", "/requests/" + path + "/" + month + "?additionalFields=flow"));
    if (r.stale) { stale = true; until = r.until; }
    at = Math.min(at, r.at);
    const list = (r.data && (r.data.requests || r.data.overtimeLimitsRequests)) || [];
    list.forEach((x) => out.push(Object.assign({ type }, x)));
  }
  return { list: out, stale, at, until };
}
function canApprove(r, admKey) {
  if (!admKey || r.status !== "applying") return false;
  if (!r.flow || !r.flow.length) return true; // 承認フローが取れないときは勤革時側の権限チェックに任せる
  const lv = r.flow.find((f) => +f.level === +(r.currentFlow || 1));
  return !!(lv && (lv.administratorKeys || []).includes(admKey));
}

// ===== HTTP =====
function send(res, status, obj, origin) {
  const h = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (origin) Object.assign(h, { "Access-Control-Allow-Origin": origin, Vary: "Origin" });
  res.writeHead(status, h);
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((ok, ng) => {
    let s = "";
    req.on("data", (c) => { s += c; if (s.length > 1e5) { ng(new ApiError(413, "too_large", "大きすぎます")); req.destroy(); } });
    req.on("end", () => { try { ok(s ? JSON.parse(s) : {}); } catch (e) { ng(new ApiError(400, "bad_json", "JSON が読めません")); } });
  });
}
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/, MONTH_RE = /^\d{4}-\d{2}$/;
function daysBetween(a, b) { return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400e3); }
function addDay(ds, n) { const d = new Date(Date.parse(ds + "T00:00:00Z") + n * 86400e3); return d.toISOString().slice(0, 10); }

const routes = {
  "GET /healthz": async () => ({ ok: true, now: jstIso(), busy: busyWindow().busy }),

  // 勤革時に登録する「この中継サーバーの外向きIPアドレス」を確かめる
  "GET /ip": async () => {
    try { const r = await fetch("https://api.ipify.org?format=json"); return await r.json(); } catch (e) { return { error: "取得できませんでした" }; }
  },

  "GET /api/me": async (req, user) => {
    const me = await whoAmI(req, user);
    return { employee: me.emp, admin: me.adm, binding: sign(me), now: jstIso(), busy: busyWindow() };
  },

  // 打刻（勤革時に直接登録。時刻はこのサーバーの時計＝日本時間）
  "POST /api/punch": async (req, user) => {
    const me = await whoAmI(req, user);
    const b = await readBody(req);
    const code = b.kind === "in" ? 1 : b.kind === "out" ? 2 : 0;
    if (!code) throw new ApiError(400, "bad_kind", "kind は in か out");
    const now = jstNow();
    // 日をまたぐ勤務の退勤は、出勤した日の勤務として登録できるよう date を受け付ける（前日まで）
    let date = jstDate(now);
    if (b.date && DATE_RE.test(b.date) && (b.date === date || b.date === addDay(date, -1))) date = b.date;
    const body = { date, time: jstIso(now), code };
    if (typeof b.lat === "number" && typeof b.lng === "number") { body.latitude = b.lat; body.longitude = b.lng; }
    const r = await kot("POST", "/daily-workings/timerecord/" + encodeURIComponent(me.emp.key), body, { punch: true });
    dropCache("days:" + me.emp.key);
    return { record: (r && r.timeRecord) || { time: body.time, code, name: code === 1 ? "出勤" : "退勤" }, date };
  },

  // 自分の打刻・日別の勤怠・スケジュール（最大62日）
  "GET /api/days": async (req, user, q) => {
    const me = await whoAmI(req, user);
    const s = q.get("start"), e = q.get("end");
    if (!DATE_RE.test(s || "") || !DATE_RE.test(e || "") || s > e || daysBetween(s, e) > 61) throw new ApiError(400, "bad_range", "start・end（62日以内）を指定してください");
    const key = me.emp.key, div = me.emp.divisionCode;
    const tr = await cached("days:" + key + ":tr:" + s + e, 90e3, () => kot("GET", "/daily-workings/timerecord?employeeKeys=" + encodeURIComponent(key) + "&start=" + s + "&end=" + e));
    let dw = null, sc = null;
    try { dw = await cached("days:" + key + ":dw:" + s + e, 5 * 60e3, () => kot("GET", "/daily-workings?start=" + s + "&end=" + e + (div ? "&division=" + encodeURIComponent(div) : ""))); } catch (err) { if (err.code !== "busy_window") console.error("daily-workings", err.message); }
    try { sc = await cached("days:" + key + ":sc:" + s + e, 10 * 60e3, () => kot("GET", "/daily-schedules?start=" + s + "&end=" + e + (div ? "&division=" + encodeURIComponent(div) : ""))); } catch (err) { if (err.code !== "busy_window") console.error("daily-schedules", err.message); }
    const pick = (data, field) => {
      const out = [];
      (Array.isArray(data) ? data : data ? [data] : []).forEach((d) => (d[field] || []).forEach((x) => { if (x.employeeKey === key) out.push(Object.assign({ date: x.date || d.date }, x)); }));
      return out;
    };
    return {
      records: pick(tr.data, "dailyWorkings").map((x) => ({ date: x.date, timeRecord: (x.timeRecord || []).map((t) => ({ time: t.time, code: t.code, name: t.name })) })),
      workings: dw ? pick(dw.data, "dailyWorkings").map((x) => ({ date: x.date, assigned: x.assigned, overtime: x.overtime, lateNight: x.lateNight, breakTime: x.breakTime, totalWork: x.totalWork, late: x.late, earlyLeave: x.earlyLeave, workdayTypeName: x.workdayTypeName, isError: x.isError, isClosing: x.isClosing })) : null,
      schedules: sc ? pick(sc.data, "dailySchedules").map((x) => ({ date: x.date, clockInSchedule: x.clockInSchedule, clockOutSchedule: x.clockOutSchedule, scheduleTypeName: x.scheduleTypeName, workDayTypeName: x.workDayTypeName, holidaysObtained: x.holidaysObtained })) : null,
      stale: !!tr.stale, at: tr.at, until: tr.until
    };
  },

  // 申請（自分の分と、上長なら承認待ち）。申請そのものは勤革時の画面で出す（API では作れない）
  "GET /api/requests": async (req, user, q) => {
    const me = await whoAmI(req, user);
    const months = (q.get("months") || "").split(",").filter((m) => MONTH_RE.test(m)).slice(0, 3);
    if (!months.length) throw new ApiError(400, "bad_months", "months=YYYY-MM を指定してください");
    let all = [], stale = false, at = Date.now(), until;
    for (const m of months) { const r = await monthRequests(m); all = all.concat(r.list); stale = stale || r.stale; at = Math.min(at, r.at); until = until || r.until; }
    let dir = null;
    try { dir = await directory(); } catch (e) { /* 名前が出せないだけ */ }
    const nm = (k) => { const e = dir && dir.emps.find((x) => x.key === k); return e ? nameOf(e) : ""; };
    const view = (r) => ({ requestKey: r.requestKey, type: r.type, employeeKey: r.employeeKey, employeeName: nm(r.employeeKey), date: r.date, requestedDate: r.requestedDate, status: r.status, message: r.message, adminComment: r.adminComment, requested: r.requested, current: r.current, currentFlow: r.currentFlow });
    const out = { mine: all.filter((r) => r.employeeKey === me.emp.key).map(view), stale, at, until };
    if (me.adm) out.approvals = all.filter((r) => canApprove(r, me.adm.key)).map(view);
    return out;
  },

  // 承認・却下（上長）
  "PUT /api/requests/:key": async (req, user, q, params) => {
    const me = await whoAmI(req, user);
    if (!me.adm) throw new ApiError(403, "not_admin", "承認できるのは勤革時の管理者だけです");
    const b = await readBody(req);
    if (typeof b.approve !== "boolean") throw new ApiError(400, "bad_body", "approve（true/false）を指定してください");
    // 自分が承認できる申請か確かめる（月は申請の対象日から）
    const months = [...new Set([b.month, jstDate().slice(0, 7), addDay(jstDate(), -40).slice(0, 7)].filter((m) => MONTH_RE.test(m || "")))];
    let target = null;
    for (const m of months) { const r = await monthRequests(m); target = r.list.find((x) => x.requestKey === params.key) || target; if (target) break; }
    if (!target) throw new ApiError(404, "no_request", "申請が見つかりません");
    if (!canApprove(target, me.adm.key)) throw new ApiError(409, "not_approvable", "この申請はもう承認・却下されているか、承認できる人が違います");
    const body = { administratorKey: me.adm.key, approve: b.approve };
    if (b.comment) body.adminComment = String(b.comment).slice(0, 200);
    const r = await kot("PUT", "/requests/" + encodeURIComponent(params.key), body);
    dropCache("req:");
    return { requestKey: params.key, status: r && r.status, currentFlow: r && r.currentFlow };
  }
};

function match(method, path) {
  for (const k of Object.keys(routes)) {
    const [m, p] = k.split(" ");
    if (m !== method) continue;
    const a = p.split("/"), b = path.split("/");
    if (a.length !== b.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < a.length; i++) { if (a[i].startsWith(":")) params[a[i].slice(1)] = decodeURIComponent(b[i]); else if (a[i] !== b[i]) { ok = false; break; } }
    if (ok) return { fn: routes[k], params, open: !p.startsWith("/api/") };
  }
  return null;
}

const server = http.createServer(async (req, res) => {
  const origin = ALLOWED_ORIGINS.includes(req.headers.origin) ? req.headers.origin : null;
  if (req.method === "OPTIONS") {
    res.writeHead(origin ? 204 : 403, origin ? {
      "Access-Control-Allow-Origin": origin, Vary: "Origin",
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Kinka-Binding",
      "Access-Control-Max-Age": "600"
    } : {});
    return res.end();
  }
  const url = new URL(req.url, "http://x");
  const m = match(req.method, url.pathname);
  if (!m) return send(res, 404, { error: "not_found" }, origin);
  try {
    if (m.open) return send(res, 200, await m.fn(req, null, url.searchParams, m.params), origin);
    if (req.headers.origin && !origin) throw new ApiError(403, "bad_origin", "このアプリからは使えません");
    const user = await verifyUser(req);
    const out = await m.fn(req, user, url.searchParams, m.params);
    console.log(new Date().toISOString(), req.method, url.pathname, user.email);
    send(res, 200, out, origin);
  } catch (e) {
    if (!(e instanceof ApiError)) { console.error(e); e = new ApiError(500, "internal", "中継サーバーでエラーが起きました"); }
    send(res, e.status, Object.assign({ error: e.code, message: e.message }, e.extra), origin);
  }
});
server.listen(PORT, () => console.log("kot-relay listening on " + PORT + " → " + KOT_BASE));
