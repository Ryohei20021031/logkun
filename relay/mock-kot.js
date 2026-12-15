#!/usr/bin/env node
/*
 * テスト用の「にせ勤革時 API」。本物の勤革時には一切つながない。
 *   node mock-kot.js   （PORT 既定 8790、トークンは MOCK_TOKEN 既定 "test-token"）
 * 中継サーバーを KOT_BASE=http://127.0.0.1:8790/v1.0 で起動すると、画面を本番モードで試せる。
 * GET /_log で受けた呼び出し、POST /_reset で初期化。
 */
"use strict";
const http = require("http");
const PORT = +(process.env.PORT || 8790);
const TOKEN = process.env.MOCK_TOKEN || "test-token";
const DOMAIN = process.env.MOCK_DOMAIN || "scope-inc.co.jp";
const p2 = (n) => String(n).padStart(2, "0");
const jst = () => new Date(Date.now() + 9 * 3600e3);
const ds = (d) => d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate());
const addDay = (s, n) => ds(new Date(Date.parse(s + "T00:00:00Z") + n * 86400e3));
const iso = (s, min) => { const d = new Date(Date.parse(s + "T00:00:00Z") + min * 60e3); return ds(d) + "T" + p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes()) + ":00+09:00"; };
const isOff = (s) => { const w = new Date(s + "T00:00:00Z").getUTCDay(); return w === 0 || w === 6; };

let S, LOG;
function reset() {
  LOG = [];
  const today = ds(jst());
  S = {
    emps: [
      { key: "emp-key-1", code: "1001", lastName: "大山", firstName: "涼平", divisionCode: "D01", divisionName: "データソリューションユニット", typeCode: "1", emailAddresses: ["r-oyama@" + DOMAIN] },
      { key: "emp-key-2", code: "1002", lastName: "佐藤", firstName: "花子", divisionCode: "D01", divisionName: "データソリューションユニット", typeCode: "1", emailAddresses: ["h-sato@" + DOMAIN] },
      { key: "emp-key-3", code: "1003", lastName: "田中", firstName: "一郎", divisionCode: "D01", divisionName: "データソリューションユニット", typeCode: "1", emailAddresses: ["i-tanaka@" + DOMAIN] }
    ],
    admins: [{ key: "adm-key-1", code: "A01", name: "大山 涼平", emailAddresses: ["r-oyama@" + DOMAIN] }],
    rec: {}, // date -> employeeKey -> [{time,code,name}]
    sched: {}, // date -> employeeKey -> {in,out}
    reqs: []
  };
  // 過去 20 日の打刻（社員1）。2日前は退勤なし、4日前は予定より 47 分遅い退勤
  const past = [];
  for (let i = 1; past.length < 12 && i < 30; i++) { const d = addDay(today, -i); if (!isOff(d)) past.push(d); }
  for (let i = -25; i <= 45; i++) {
    const d = addDay(today, i);
    if (isOff(d)) continue;
    S.sched[d] = { "emp-key-1": { in: 600, out: 1140 }, "emp-key-2": { in: 540, out: 1080 }, "emp-key-3": { in: 540, out: 1080 } };
  }
  past.forEach((d, i) => {
    const r = [{ time: iso(d, 595 + (i % 4)), code: "1", name: "出勤" }];
    if (i !== 1) r.push({ time: iso(d, i === 3 ? 1187 : 1141 + (i % 3)), code: "2", name: "退勤" });
    S.rec[d] = { "emp-key-1": r };
  });
  const R = (o) => S.reqs.push(Object.assign({ applicant: { type: "employee", key: o.employeeKey }, currentFlow: 1, flow: [{ level: 1, administratorKeys: ["adm-key-1"] }], message: "よろしくお願いいたします。" }, o));
  R({ type: "overtimes", requestKey: "rq-ot-1", employeeKey: "emp-key-1", date: past[6], requestedDate: past[6] + "T15:00:00+09:00", status: "approved", requested: { isBeforeSchedule: false, start: iso(past[6], 1140), end: iso(past[6], 1200) } });
  R({ type: "timerecords", requestKey: "rq-tr-1", employeeKey: "emp-key-1", date: past[8], requestedDate: past[5] + "T10:00:00+09:00", status: "approved", requested: { time: iso(past[8], 1145), code: "2", name: "退勤", isDelete: false } });
  R({ type: "schedules", requestKey: "rq-sc-1", employeeKey: "emp-key-1", date: addDay(today, 7 + (isOff(addDay(today, 7)) ? 2 : 0)), requestedDate: today + "T08:00:00+09:00", status: "applying", requested: { clockInSchedule: null, clockOutSchedule: null, holidaysObtained: { fulltimeHoliday: { name: "有休" } } } });
  R({ type: "overtimes", requestKey: "rq-ot-2", employeeKey: "emp-key-2", date: past[0], requestedDate: past[0] + "T17:00:00+09:00", status: "applying", requested: { isBeforeSchedule: false, start: iso(past[0], 1080), end: iso(past[0], 1170) } });
  R({ type: "timerecords", requestKey: "rq-tr-2", employeeKey: "emp-key-3", date: past[0], requestedDate: today + "T09:00:00+09:00", status: "applying", requested: { time: iso(past[0], 1145), code: "2", name: "退勤", isDelete: false } });
}
reset();

function send(res, st, obj) { res.writeHead(st, { "Content-Type": "application/json; charset=utf-8" }); res.end(obj === undefined ? "" : JSON.stringify(obj)); }
function body(req) { return new Promise((ok) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => { try { ok(s ? JSON.parse(s) : {}); } catch (e) { ok({}); } }); }); }
function range(q) { const out = []; for (let d = q.get("start"); d <= q.get("end"); d = addDay(d, 1)) out.push(d); return out; }

http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x"), q = u.searchParams, p = u.pathname.replace(/^\/v1\.0/, "");
  if (p === "/_log") return send(res, 200, LOG);
  if (p === "/_state") return send(res, 200, S);
  if (p === "/_reset") { reset(); return send(res, 200, { ok: true }); }
  const b = req.method === "GET" ? null : await body(req);
  LOG.push({ method: req.method, path: p, query: u.search, body: b });
  if (req.headers.authorization !== "Bearer " + TOKEN) return send(res, 401, { errors: [{ message: "Unauthorized", code: 101 }] });
  const emp = (k) => S.emps.find((e) => e.key === k);
  let m;
  if (req.method === "GET" && p === "/employees") return send(res, 200, S.emps.map((e) => { const x = Object.assign({}, e); if (!/emailAddresses/.test(q.get("additionalFields") || "")) delete x.emailAddresses; return x; }));
  if (req.method === "GET" && p === "/administrators") return send(res, 200, S.admins);
  if (req.method === "GET" && p === "/daily-workings/timerecord") {
    const keys = (q.get("employeeKeys") || "").split(",").filter(Boolean);
    return send(res, 200, range(q).map((d) => ({ date: d, dailyWorkings: Object.keys(S.rec[d] || {}).filter((k) => !keys.length || keys.includes(k)).map((k) => ({ date: d, employeeKey: k, timeRecord: S.rec[d][k] })) })));
  }
  if (req.method === "GET" && p === "/daily-workings") {
    return send(res, 200, range(q).map((d) => ({ date: d, dailyWorkings: Object.keys(S.rec[d] || {}).map((k) => {
      const r = S.rec[d][k], i = r.find((x) => x.code === "1"), o = r.filter((x) => x.code === "2").pop();
      const min = (t) => { const [h, mm] = t.slice(11, 16).split(":").map(Number); return h * 60 + mm + (t.slice(0, 10) > d ? 1440 : 0); };
      const sc = (S.sched[d] || {})[k] || { in: 540, out: 1080 };
      if (!i || !o) return { date: d, employeeKey: k, assigned: 0, overtime: 0, totalWork: 0, breakTime: 0, isError: true };
      const ot = S.reqs.filter((x) => x.type === "overtimes" && x.employeeKey === k && x.date === d && x.status === "approved").reduce((a, x) => a + (min(x.requested.end) - min(x.requested.start)), 0);
      const assigned = Math.max(0, Math.min(min(o.time), sc.out) - Math.max(min(i.time), sc.in) - 60);
      return { date: d, employeeKey: k, assigned, overtime: ot, totalWork: assigned + ot, breakTime: 60, isError: false, workdayTypeName: "平日" };
    }) })));
  }
  if (req.method === "GET" && p === "/daily-schedules") {
    return send(res, 200, range(q).map((d) => ({ date: d, dailySchedules: Object.keys(S.sched[d] || {}).map((k) => ({ date: d, employeeKey: k, clockInSchedule: iso(d, S.sched[d][k].in), clockOutSchedule: iso(d, S.sched[d][k].out) })) })));
  }
  if (req.method === "POST" && (m = p.match(/^\/daily-workings\/timerecord\/([^/]+)$/))) {
    if (!emp(m[1])) return send(res, 400, { errors: [{ message: "従業員が見つかりません", code: 200 }] });
    const t = { time: b.time, code: String(b.code || 1), name: +b.code === 2 ? "退勤" : "出勤", divisionCode: "D01", divisionName: "データソリューションユニット" };
    ((S.rec[b.date] = S.rec[b.date] || {})[m[1]] = S.rec[b.date][m[1]] || []).push(t);
    return send(res, 201, { date: b.date, employeeKey: m[1], timeRecord: t });
  }
  if (req.method === "GET" && (m = p.match(/^\/requests\/(schedules|overtimes|timerecords|overtime-limits)\/(\d{4}-\d{2})$/))) {
    const list = S.reqs.filter((r) => r.type === m[1] && r.date.slice(0, 7) === m[2]).map((r) => { const x = Object.assign({}, r); delete x.type; if (!/flow/.test(q.get("additionalFields") || "")) delete x.flow; return x; });
    return send(res, 200, { year: +m[2].slice(0, 4), month: +m[2].slice(5), requests: list });
  }
  if (req.method === "PUT" && (m = p.match(/^\/requests\/([^/]+)$/))) {
    const r = S.reqs.find((x) => x.requestKey === m[1]);
    if (!r) return send(res, 404, { errors: [{ message: "申請が見つかりません", code: 300 }] });
    if (r.status !== "applying") return send(res, 400, { errors: [{ message: "処理済みです", code: 301 }] });
    r.status = b.approve ? "approved" : "rejected"; r.adminComment = b.adminComment || ""; r.lastModifiedAdministratorKey = b.administratorKey;
    return send(res, 200, { requestKey: r.requestKey, status: r.status, currentFlow: 1, flow: r.flow, adminComment: r.adminComment, lastModifiedAdministratorKey: b.administratorKey });
  }
  send(res, 404, { errors: [{ message: "Not Found", code: 404 }] });
}).listen(PORT, () => console.log("mock KOT on " + PORT));
