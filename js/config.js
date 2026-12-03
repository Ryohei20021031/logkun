/*
 * ログくん 接続設定
 *
 * 3つとも空のままなら「この端末だけに保存する版」として動きます。
 * Microsoft 365 で全員の記録を共有するときは、docs/SETUP-M365.md の手順で
 * 値を入れてください（このファイルを変えたら sw.js の VERSION も上げる）。
 */
window.LOGKUN_CONFIG = window.LOGKUN_CONFIG || {
  // Entra ID の「ディレクトリ (テナント) ID」
  tenantId: "",
  // Entra ID のアプリ登録の「アプリケーション (クライアント) ID」
  clientId: "",
  // 記録をためる SharePoint サイトのURL（例：https://contoso.sharepoint.com/sites/joblog）
  siteUrl: "",
  // マスタ画面を使える人のメールアドレス（小文字・大文字は区別しません）
  admins: [
    // "yamada@contoso.co.jp"
  ]
};
