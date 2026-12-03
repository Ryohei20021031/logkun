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
    apiKey: "",
    authDomain: "",
    projectId: "",
    appId: ""
  },

  // 会社のメールアドレスの @ より後ろ（例："example.co.jp"）。この人たちだけが登録できます
  domain: "",

  // 権限者（3枠）：案件の登録と、全員の記録の集計ができる人のメールアドレス
  admins: [
    "",
    "",
    ""
  ],

  // ---- Microsoft 365 版を使うとき（backend: "m365"）だけ使う項目 ----
  tenantId: "",
  clientId: "",
  siteUrl: ""
};
