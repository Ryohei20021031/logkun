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

## 2つの使い方

| | 端末だけ版（初期状態） | チーム共有版（Microsoft 365） |
| --- | --- | --- |
| サインイン | なし | 会社の Microsoft アカウント |
| 記録の保存先 | 端末のブラウザの中だけ | SharePoint リスト（端末にも一時保存） |
| 別の端末 | バックアップで引っ越し | 自動で同じ記録が出る |
| マスタ（管理者） | なし | 全員の集計・CSV、業務区分と案件名の配布 |

`js/config.js` が空なら端末だけ版、値を入れるとチーム共有版になります。
共有版の設定手順は **[docs/SETUP-M365.md](docs/SETUP-M365.md)** を見てください。

## データとプライバシー

- 端末だけ版：記録はすべて端末のブラウザ（localStorage）の中だけ。サーバー送信・アクセス解析・広告はありません
- チーム共有版：記録は会社の SharePoint に保存。メンバーに見えるのは自分の記録だけで、全員分を見られるのはマスタ管理者だけです（SharePoint のアイテムレベル権限による）

## 構成

```
index.html             画面
css/app.css            見た目
js/app.js              アプリ本体（ビルド不要）
js/config.js           接続設定（空なら端末だけ版）
js/cloud.js            Microsoft 365（SharePoint / Graph）との接続
js/vendor/             MSAL.js（Microsoft サインイン、MIT）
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
