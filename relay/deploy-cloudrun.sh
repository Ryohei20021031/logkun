#!/usr/bin/env bash
# キンカくん 中継サーバーを Google Cloud Run に置き、外向きの通信を「固定IP」にする。
# Google Cloud Shell（ブラウザの中のターミナル）で、このフォルダに入ってから実行します。
#   bash deploy-cloudrun.sh
# 必要なもの：Firebase と同じプロジェクト（従量課金 Blaze）・勤革時のアクセストークン
set -euo pipefail

PROJECT="${PROJECT:-logkun-demo-a7fb1}"
REGION="${REGION:-asia-northeast1}"          # 東京
SERVICE="${SERVICE:-kinka-kot-relay}"
FIREBASE_API_KEY="${FIREBASE_API_KEY:-AIzaSyBbhT09NZolW9ryK29s41QI7Ds3IKivXEg}"
ALLOWED_ORIGINS="${ALLOWED_ORIGINS:-https://ryohei20021031.github.io}"

gcloud config set project "$PROJECT" >/dev/null
echo "== 1/6 必要な機能をオンにします"
gcloud services enable run.googleapis.com compute.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

echo "== 2/6 合鍵（勤革時トークン）と署名用の文字列を Secret Manager に入れます"
if ! gcloud secrets describe kot-token >/dev/null 2>&1; then
  read -r -s -p "勤革時のアクセストークンを貼り付けて Enter（画面には出ません）: " KOT; echo
  printf %s "$KOT" | gcloud secrets create kot-token --data-file=-
fi
if ! gcloud secrets describe kinka-relay-secret >/dev/null 2>&1; then
  head -c 32 /dev/urandom | base64 | tr -d '\n' | gcloud secrets create kinka-relay-secret --data-file=-
fi
PN=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
for s in kot-token kinka-relay-secret; do
  gcloud secrets add-iam-policy-binding "$s" --member="serviceAccount:${PN}-compute@developer.gserviceaccount.com" --role=roles/secretmanager.secretAccessor >/dev/null
done

echo "== 3/6 固定IPアドレスを1つ確保します"
gcloud compute addresses describe kinka-egress-ip --region "$REGION" >/dev/null 2>&1 || gcloud compute addresses create kinka-egress-ip --region "$REGION"
IP=$(gcloud compute addresses describe kinka-egress-ip --region "$REGION" --format='value(address)')

echo "== 4/6 外向きの通信をその固定IPから出す設定（Cloud NAT）"
gcloud compute routers describe kinka-router --region "$REGION" >/dev/null 2>&1 || gcloud compute routers create kinka-router --network default --region "$REGION"
gcloud compute routers nats describe kinka-nat --router kinka-router --region "$REGION" >/dev/null 2>&1 || \
  gcloud compute routers nats create kinka-nat --router kinka-router --region "$REGION" --nat-custom-subnet-ip-ranges=default --nat-external-ip-pool=kinka-egress-ip

echo "== 5/6 中継サーバーを置きます（数分かかります）"
gcloud run deploy "$SERVICE" --source . --region "$REGION" --allow-unauthenticated \
  --network default --subnet default --vpc-egress all-traffic \
  --min-instances 0 --max-instances 2 --memory 256Mi \
  --set-secrets "KOT_TOKEN=kot-token:latest,RELAY_SECRET=kinka-relay-secret:latest" \
  --set-env-vars "^@^FIREBASE_API_KEY=${FIREBASE_API_KEY}@ALLOWED_ORIGINS=${ALLOWED_ORIGINS}@ALLOWED_DOMAIN=scope-inc.co.jp"
URL=$(gcloud run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')

echo "== 6/6 確認"
echo "外向きIP（実際）: $(curl -s "$URL/ip")"
echo
echo "────────────────────────────────"
echo " 勤革時に登録する固定IP : $IP"
echo " キンカくんに入れるURL   : $URL"
echo "────────────────────────────────"
echo "kinka/config.js の relayUrl に上のURLを入れてください。"
