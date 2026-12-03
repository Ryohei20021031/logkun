/* ログくん Service Worker：アプリ本体をキャッシュしてオフラインでも開けるようにする */
var VERSION = "logkun-v1.3.0";
var ASSETS = [
  "./",
  "./index.html",
  "./kinka.html",
  "./kinka.webmanifest",
  "./icons/kinka-192.png",
  "./icons/kinka-180.png",
  "./css/app.css",
  "./js/config.js",
  "./js/cloud.js",
  "./js/cloud-firebase.js",
  "./js/vendor/firebase-app-compat.js",
  "./js/vendor/firebase-auth-compat.js",
  "./js/app.js",
  "./js/vendor/msal-browser.min.js",
  "./manifest.webmanifest",
  "./icons/favicon.svg",
  "./icons/favicon-32.png",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-512.png"
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(ASSETS); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("message", function (e) { if (e.data === "skipWaiting") self.skipWaiting(); });

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // ページ本体は index.html のキャッシュを返す（JS/CSS と版をそろえるため。更新は VERSION を上げて配る）
  if (req.mode === "navigate") {
    var page = /kinka\.html$/.test(url.pathname) ? "./kinka.html" : "./index.html";
    e.respondWith(caches.match(page).then(function (hit) { return hit || fetch(req); }));
    return;
  }
  // 接続設定はネット優先（管理者の追加などをすぐ反映するため）
  if (url.pathname.slice(-13) === "/js/config.js") {
    e.respondWith(fetch(req).then(function (res) {
      if (res && res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put("./js/config.js", copy); }); }
      return res;
    }).catch(function () { return caches.match("./js/config.js"); }));
    return;
  }
  // それ以外：キャッシュ優先（クエリ違いも同じファイルとして扱う）
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      return hit || fetch(req).then(function (res) {
        if (res && res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
        return res;
      });
    })
  );
});
