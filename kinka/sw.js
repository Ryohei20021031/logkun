/* キンカくん（デモ）Service Worker：オフラインでも開けるようにする */
var VERSION = "kinka-v3.5.1";
var ASSETS = ["./", "./index.html", "./app.css", "./config.js", "./app.js", "../js/vendor/firebase-app-compat.js", "../js/vendor/firebase-auth-compat.js", "./manifest.webmanifest", "../icons/kinka-180.png", "../icons/kinka-192.png", "../icons/kinka-512.png", "./qr.png"];
self.addEventListener("install", function (e) { e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) { return Promise.all(keys.filter(function (k) { return (k.indexOf("kinka-demo-") === 0 || k.indexOf("kinka-v") === 0) && k !== VERSION; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var req = e.request; if (req.method !== "GET") return;
  var url = new URL(req.url); if (url.origin !== self.location.origin) return;
  // 新しい版を優先し、つながらないときはキャッシュ
  // ブラウザの HTTP キャッシュも使わず、毎回サーバーに確かめる（古い画面が残らないように）
  e.respondWith(fetch(req.url, { cache: "no-cache", credentials: "same-origin" }).then(function (res) {
    if (res && res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req.mode === "navigate" ? "./index.html" : req, copy); }); }
    return res;
  }).catch(function () { return caches.match(req.mode === "navigate" ? "./index.html" : req, { ignoreSearch: true }); }));
});
