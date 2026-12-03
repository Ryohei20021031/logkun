/*
 * ログくん 接続設定
 *
 * firebase の apiKey と projectId が空のままなら「この端末だけに保存する版」として動きます。
 * チームで使うときは docs/SETUP-FIREBASE.md の手順で値を入れてください。
 * （このファイルを変えたら、sw.js の VERSION も上げる）
 */
window.LOGKUN_CONFIG = window.LOGKUN_CONFIG || {
  // 使う保存先："firebase"（メール＋パスワードで登録） または "m365"（Microsoft 365）
  backend: "firebase",

  // Firebase コンソール → プロジェクトの設定 → マイアプリ の「firebaseConfig」から写す
  firebase: {
    apiKey: "AIzaSyBbhT09NZolW9ryK29s41QI7Ds3IKivXEg",
    authDomain: "logkun-demo-a7fb1.firebaseapp.com",
    projectId: "logkun-demo-a7fb1",
    appId: "1:928639903306:web:2be216cfa931ab4ac068b3"
  },

  // 会社のメールアドレスの @ より後ろ（例："example.co.jp"）。この人たちだけが登録できます
  domain: "scope-inc.co.jp",

  // 権限者のオーナー（1枠目）：案件の登録・全員の集計ができ、2・3枠目の権限者をアプリの「マスタ」から登録できる人
  // ※2・3枠目はここではなく、オーナーがアプリの画面から入力します
  admins: [
    "r-oyama@scope-inc.co.jp"
  ],

  // ---- Microsoft 365 版を使うとき（backend: "m365"）だけ使う項目 ----
  tenantId: "",
  clientId: "",
  siteUrl: ""
};
