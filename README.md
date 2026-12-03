# 🌱 ログくん ― つけるほど育つジョブログ

毎日の仕事の記録を15秒で。記録した日数に応じて、マスコットの「ログくん」が8段階で育ちます。
iPhone・Android のブラウザで動き、ホーム画面に追加するとアプリとして使えます（PWA）。

**▶ アプリを開く：https://ryohei20021031.github.io/logkun/**
**▶ デモ（29日分のサンプル）：https://ryohei20021031.github.io/logkun/#demo**

## できること

- 作（作業系）／創（価値創出系）の業務区分・時間・案件名・社内/クライアント・本属/兼務を記録
- 計測タイマー（日をまたいだら日ごとに分けて記録）
- 営業日ベースの連続記録（土日・休みにした日は途切れない）、12週カレンダー、バッジ
- 仲間への報告文コピー／共有
- 集計用CSV・表計算用コピー（月ごと）
- バックアップ／読み込み（機種変更・別端末への引っ越し用）
- オフラインで動作

## スマホでの使い方

| 端末 | ホーム画面への追加 |
| --- | --- |
| iPhone / iPad | Safari で開く → 共有ボタン → 「ホーム画面に追加」 |
| Android | Chrome で開く → アプリ内の「ホーム画面に追加する」ボタン（またはメニュー →「アプリをインストール」） |

iPhone の Safari は、しばらく開かないサイトのデータを消すことがあります。ホーム画面に追加して使い、ときどきバックアップしてください。

## 3つの使い方

| | 端末だけ版（初期状態） | チーム版：Firebase（おすすめ） | チーム版：Microsoft 365 |
| --- | --- | --- | --- |
| ログイン | なし | 会社メール＋パスワードで登録（@以降は固定） | 会社の Microsoft アカウント |
| 記録の保存先 | 端末のブラウザの中だけ | Cloud Firestore | SharePoint リスト |
| PCとスマホの同期 | バックアップで引っ越し | 自動 | 自動 |
| 権限者 | なし | 3枠：案件登録・全員の集計・業務区分 | 全員の集計・業務区分と案件名 |
| 準備 | 不要 | Firebase を作るだけ（IT不要） | 社内ITの設定が必要 |

`js/config.js` の `backend` と各項目で切り替えます。手順は
**[docs/SETUP-FIREBASE.md](docs/SETUP-FIREBASE.md)**（Firebase）／[docs/SETUP-M365.md](docs/SETUP-M365.md)（Microsoft 365）。

## 入力をラクにする工夫

- 案件は権限者が登録したものから選ぶ（よく使う／クライアント／社内／全社のタブ＋検索）
- 案件を選ぶと「相手」が自動で決まる（【クライアント】→クライアント、『社内』≪全社≫→社内）
- 業務区分で「クライアント対応」を選ぶと、相手が自動でクライアントに
- 「所属（本属／兼務）」は案件ごとに前回の選択を覚える
- 前回の案件・区分を最初から選んだ状態で開く／記録の「＋同じ」で同じ内容をもう一度
- 時間は 0.25h〜3h のボタンと ±15分

## データとプライバシー

- 端末だけ版：記録はすべて端末のブラウザ（localStorage）の中だけ。サーバー送信・アクセス解析・広告はありません
- Firebase 版：記録は Firestore に保存。使う人に見えるのは自分の記録だけ、全員分を見られるのは権限者だけ（Firestore のルールによる）
- Microsoft 365 版：記録は会社の SharePoint に保存。メンバーに見えるのは自分の記録だけで、全員分を見られるのはマスタ管理者だけです（SharePoint のアイテムレベル権限による）

## 構成

```
index.html             画面
css/app.css            見た目
js/app.js              アプリ本体（ビルド不要）
js/config.js           接続設定（空なら端末だけ版）
js/cloud-firebase.js   Firebase（ログイン・Firestore）との接続
js/cloud.js            Microsoft 365（SharePoint / Graph）との接続
js/vendor/             Firebase Auth（Apache-2.0）・MSAL.js（MIT）
docs/SETUP-FIREBASE.md チーム版（Firebase）の設定手順
docs/SETUP-M365.md     チーム共有版の設定手順
sw.js                  Service Worker（オフライン用キャッシュ）
manifest.webmanifest   PWA 設定
icons/                 アイコン・OGP画像
```

## 公開（GitHub Pages）

Settings → Pages → Source を「Deploy from a branch」、Branch を `main` / `/(root)` にして保存。

## 更新するとき

ファイルを直したら **`sw.js` の `VERSION` と `js/app.js` の `APP_VERSION` を上げてください**（`js/config.js` だけを変えたときは `sw.js` の `VERSION` だけでOK）。
上げないと、すでに使っている人の端末に新しい版が届きません（上げると、アプリ内に「更新する」が出ます）。

## ローカルで動かす

```
python3 -m http.server 8000
# → http://localhost:8000/
```
