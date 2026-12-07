/**
 * キンカ＆ログ → LINE WORKS 中継（Google Apps Script）
 *
 * アプリから届いた出勤・退勤報告を、LINE WORKS のトークルームに流します。
 * 送り方は2通り。どちらか片方を設定すれば動きます。
 *   A) チャンネルID ＋ Bot（おすすめ）：アプリの「マスタ → LINE WORKS 連携」に入れたチャンネルIDのトークルームへ Bot が投稿
 *   B) Incoming Webhook：トークルームで発行した Webhook URL に投稿
 *
 * ・送ってきた人が「会社のメールアドレスでログイン中の人」かを Firebase で確かめてから送ります
 * ・秘密の値（Client Secret・秘密鍵・Webhook URL）はこのスクリプトの中だけに置き、GitHub には載せません
 *
 * 手順は docs/SETUP-LINEWORKS.md。
 */

// ===== 共通（そのままでOK） =====
const FIREBASE_API_KEY = 'AIzaSyBbhT09NZolW9ryK29s41QI7Ds3IKivXEg';
const DOMAIN = 'scope-inc.co.jp';

// ===== A) チャンネルID ＋ Bot で送る（LINE WORKS Developer Console の値） =====
const BOT_ID = '';            // Bot ID（数字）
const CLIENT_ID = '';         // アプリの Client ID
const CLIENT_SECRET = '';     // アプリの Client Secret
const SERVICE_ACCOUNT = '';   // Service Account（…serviceaccount@… の形）
const PRIVATE_KEY = `
-----BEGIN PRIVATE KEY-----
ここに秘密鍵（private_xxxx.key の中身）をそのまま貼る
-----END PRIVATE KEY-----
`;
const CHANNEL_ID = '';        // 空ならアプリで入れたチャンネルIDを使う（ここに入れるとこちらが優先）

// ===== B) Incoming Webhook で送る（A を使うなら空のまま） =====
const WEBHOOK_URL = '';


function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    // 1) ログイン中の会社メンバーか確かめる
    const r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_API_KEY, {
      method: 'post', contentType: 'application/json',
      payload: JSON.stringify({ idToken: String(req.idToken || '') }), muteHttpExceptions: true
    });
    const user = ((JSON.parse(r.getContentText() || '{}').users) || [])[0];
    const email = String((user && user.email) || '').toLowerCase();
    if (!email || !email.endsWith('@' + DOMAIN)) return out({ ok: false, error: 'unauthorized' });

    // 2) 中身を整える
    const text = String(req.text || '').trim().slice(0, 1900);
    const title = String(req.title || '').trim().slice(0, 100);
    if (!text) return out({ ok: false, error: 'empty' });

    // 3) 送る
    const channelId = String(CHANNEL_ID || req.channelId || '').trim();
    if (BOT_ID && CLIENT_ID && channelId) return out(sendByBot(channelId, title, text));
    if (WEBHOOK_URL) return out(sendByWebhook(title, text));
    return out({ ok: false, error: 'not_configured' });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

// --- A) Bot でトークルーム（チャンネルID）に送る
function sendByBot(channelId, title, text) {
  const send = function (token) {
    return UrlFetchApp.fetch('https://www.worksapis.com/v1.0/bots/' + BOT_ID + '/channels/' + encodeURIComponent(channelId) + '/messages', {
      method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify({ content: { type: 'text', text: (title ? title + '\n' : '') + text } }), muteHttpExceptions: true
    });
  };
  let res = send(getToken(false));
  if (res.getResponseCode() === 401) res = send(getToken(true));   // トークン切れなら取り直す
  const code = res.getResponseCode();
  return { ok: code >= 200 && code < 300, status: code, detail: code >= 300 ? res.getContentText().slice(0, 200) : undefined };
}

function getToken(force) {
  const cache = CacheService.getScriptCache();
  if (!force) { const t = cache.get('lw_token'); if (t) return t; }
  const now = Math.floor(Date.now() / 1000);
  const b64 = function (s) { return Utilities.base64EncodeWebSafe(s).replace(/=+$/, ''); };
  const head = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64(JSON.stringify({ iss: CLIENT_ID, sub: SERVICE_ACCOUNT, iat: now, exp: now + 3600 }));
  const sig = Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(head + '.' + claim, PRIVATE_KEY.trim())).replace(/=+$/, '');
  const res = UrlFetchApp.fetch('https://auth.worksmobile.com/oauth2/v2.0/token', {
    method: 'post',
    payload: {
      assertion: head + '.' + claim + '.' + sig,
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      client_id: CLIENT_ID, client_secret: CLIENT_SECRET, scope: 'bot'
    },
    muteHttpExceptions: true
  });
  const j = JSON.parse(res.getContentText() || '{}');
  if (!j.access_token) throw new Error('token: ' + res.getContentText().slice(0, 200));
  cache.put('lw_token', j.access_token, 3000);   // 50分だけ使い回す
  return j.access_token;
}

// --- B) Incoming Webhook で送る
function sendByWebhook(title, text) {
  const body = { body: { text: text } };
  if (title) body.title = title;
  const w = UrlFetchApp.fetch(WEBHOOK_URL, { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true });
  const code = w.getResponseCode();
  return { ok: code >= 200 && code < 300, status: code };
}

// 動いているかの確認用（ブラウザでURLを開くと ok と出ます）
function doGet() { return out({ ok: true, app: 'kinka-log-relay', mode: BOT_ID ? 'bot' : WEBHOOK_URL ? 'webhook' : 'none' }); }

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
