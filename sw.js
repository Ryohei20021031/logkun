/*
 * 片付け用 Service Worker（v4）
 * 以前の「キンカ＆ログ」が保存した古いファイル（logkun-*）を消し、自分自身の登録も外す。
 * 開いていた画面は読み直して、キンカくん（/kinka/）に移る。
 * キンカくん本体の Service Worker（/kinka/sw.js）には触らない。
 */
self.addEventListener("install", function () { self.skipWaiting(); });

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) { return Promise.all(keys.filter(function (k) { return /^logkun-/.test(k); }).map(function (k) { return caches.delete(k); })); })
      .then(function () { return self.registration.unregister(); })
      .then(function () { return self.clients.matchAll({ type: "window" }); })
      .then(function (list) {
        return Promise.all(list.map(function (c) {
          if (/\/kinka\//.test(c.url)) return null;
          return c.navigate ? c.navigate(c.url).catch(function () {}) : null;
        }));
      })
  );
});
