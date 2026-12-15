/*
 * キンカくん 接続設定
 *
 * relayUrl が空のあいだは「デモ」だけで動きます（ログイン不要・データはこの端末だけ）。
 * 勤革時（KING OF TIME）とつなぐときは docs/SETUP-KOT.md の手順で中継サーバーを置き、
 * そのURLを relayUrl に入れてください。勤革時のトークンはここには絶対に書きません。
 * （このファイルを変えたら kinka/sw.js の VERSION も上げる）
 */
window.KINKA_CONFIG = window.KINKA_CONFIG || {
  // 中継サーバーのURL（例："https://kinka-kot-relay-xxxxx-an.a.run.app"）
  relayUrl: "",

  // 申請を出すときに開く勤革時の画面（空なら内容のコピーだけ）
  kotRequestUrl: "",

  // ログイン（Firebase）。ログくんと同じプロジェクトを使う。apiKey は公開してよい値
  firebase: {
    apiKey: "AIzaSyBbhT09NZolW9ryK29s41QI7Ds3IKivXEg",
    authDomain: "logkun-demo-a7fb1.firebaseapp.com",
    projectId: "logkun-demo-a7fb1",
    appId: "1:928639903306:web:2be216cfa931ab4ac068b3"
  },

  // ログインできる会社メールのドメイン
  domain: "scope-inc.co.jp"
};
