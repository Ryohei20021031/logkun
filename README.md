# ⏰ キンカくん ― 勤怠をワンタップで

打刻・申請・承認をスマホでも PC でも、すぐに。申請を「事前」に出すほど、マスコットのキンカくんが育ちます。

**▶ アプリ：https://ryohei20021031.github.io/logkun/**（`/kinka/` に移動します）

- 入れ方（PC・スマホ）：[docs/KINKA-DEMO.md](docs/KINKA-DEMO.md) ／ 業務 iPhone 用の QR：[docs/kinka-qr.png](docs/kinka-qr.png)
- 勤革時（KING OF TIME）とつなぐ手順：[docs/SETUP-KOT.md](docs/SETUP-KOT.md)

## 2 つのモード

| | デモ（いま） | 勤革時につなぐ（本番） |
|---|---|---|
| ログイン | なし | 会社メール（@scope-inc.co.jp）＋パスワード・メール確認あり |
| 出勤・退勤 | 端末の中だけ | 勤革時に打刻として登録 |
| 予定・労働時間 | サンプル | 勤革時から読み込み |
| 申請 | 数秒後に「申請中」になる | 内容をコピー → 勤革時の画面で出す（勤革時 API では作れないため） |
| 上長の承認 | 端末の中だけ | 勤革時の承認として記録 |

`kinka/config.js` の `relayUrl` が空のあいだはデモだけで動きます。

## 構成

```
index.html            入口（古い「キンカ＆ログ」の保存データを片付けて /kinka/ へ）
sw.js                 片付け用 Service Worker（古いキャッシュを消して自分も外れる）
kinka/                キンカくん本体（index.html・app.js・app.css・config.js・sw.js）
relay/                勤革時との中継サーバー（Node.js・追加ライブラリなし）
  kot-relay.js        本体：ログイン確認・本人の打刻・申請の読み取り・承認
  mock-kot.js         テスト用の「にせ勤革時」
  deploy-cloudrun.sh  Cloud Run ＋ 固定IP（Cloud NAT）に置くスクリプト
docs/                 手順書
joblog/               ジョブログ（ログくん）… 見送り中のため保管のみ（どこからもリンクしていません）
```

## 秘密情報の扱い

- 勤革時のアクセストークンは **中継サーバー（Secret Manager）だけ** に置きます。このリポジトリやアプリには書きません
- `kinka/config.js` の Firebase `apiKey` は、公開されることが前提の値です
- 中継サーバーは、ログインした本人（メール確認済み・会社ドメイン）の分だけを勤革時に中継し、承認は勤革時の管理者として登録された人だけができます
