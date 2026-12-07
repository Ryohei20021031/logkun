/**
 * キンカ＆ログ → LINE WORKS 中継（Google Apps Script）
 *
 * アプリから届いた出勤・退勤報告を、LINE WORKS の「Incoming Webhook」でグループに流します。
 * ・送ってきた人が「会社のメールアドレスでログイン中の人」かを Firebase で確かめてから送ります
 * ・Webhook の URL はこのスクリプトの中だけに置き、GitHub には載せません
 *
 * 使い方は docs/SETUP-LINEWORKS.md を見てください。
 */

// ▼▼ ここの3つを書き換える ▼▼
const WEBHOOK_URL = 'https://webhook.worksmobile.com/message/ここにLINE WORKSで発行したURL';
const FIREBASE_API_KEY = 'AIzaSyBbhT09NZolW9ryK29s41QI7Ds3IKivXEg';
const DOMAIN = 'scope-inc.co.jp';
// ▲▲ ここまで ▲▲

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    // 1) ログイン中の会社メンバーか確かめる
    const r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_API_KEY, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ idToken: String(req.idToken || '') }),
      muteHttpExceptions: true
    });
    const user = ((JSON.parse(r.getContentText() || '{}').users) || [])[0];
    const email = String((user && user.email) || '').toLowerCase();
    if (!email || !email.endsWith('@' + DOMAIN)) return out({ ok: false, error: 'unauthorized' });

    // 2) 中身を整える
    const text = String(req.text || '').trim().slice(0, 2000);
    if (!text) return out({ ok: false, error: 'empty' });
    const body = { body: { text: text } };
    const title = String(req.title || '').trim().slice(0, 100);
    if (title) body.title = title;

    // 3) LINE WORKS のグループに送る
    const w = UrlFetchApp.fetch(WEBHOOK_URL, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(body),
      muteHttpExceptions: true
    });
    const code = w.getResponseCode();
    return out({ ok: code >= 200 && code < 300, status: code });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

// 動いているかの確認用（ブラウザでURLを開くと ok と出ます）
function doGet() {
  return out({ ok: true, app: 'kinka-log-relay' });
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
