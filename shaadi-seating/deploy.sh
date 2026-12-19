#!/usr/bin/env bash
# AWS CloudShell: git pull && ./deploy.sh
set -euo pipefail
cd "$(dirname "$0")"
STACK_NAME="${STACK_NAME:-shaadi-seating-solver}"

echo "==> Building backend"
if command -v python3.12 >/dev/null 2>&1; then sam build; else sam build --use-container; fi

echo "==> Deploying stack ${STACK_NAME}"
sam deploy --stack-name "$STACK_NAME" --resolve-s3 --capabilities CAPABILITY_IAM \
  --no-confirm-changeset --no-fail-on-empty-changeset

API_URL=$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
  --query "Stacks[0].Outputs[?OutputKey=='SolverApiUrl'].OutputValue" --output text)
if [ -z "$API_URL" ] || [ "$API_URL" = "None" ]; then echo "SolverApiUrl output not found" >&2; exit 1; fi
echo "==> API: $API_URL"

echo "VITE_API_URL=$API_URL" > frontend/.env.production
(cd frontend && npm install --no-audit --no-fund && npm run build)

# Optional: host the frontend on Amplify (DEPLOY_AMPLIFY=1 ./deploy.sh)
if [ "${DEPLOY_AMPLIFY:-0}" = "1" ]; then
  APP_NAME="${AMPLIFY_APP_NAME:-shaadi-seating}"
  APP_ID=$(aws amplify list-apps --query "apps[?name=='$APP_NAME']|[0].appId" --output text)
  if [ -z "$APP_ID" ] || [ "$APP_ID" = "None" ]; then
    APP_ID=$(aws amplify create-app --name "$APP_NAME" --query app.appId --output text)
    aws amplify create-branch --app-id "$APP_ID" --branch-name main >/dev/null
  fi
  (cd frontend/dist && zip -qr ../../dist.zip .)
  read -r JOB_ID ZIP_URL < <(aws amplify create-deployment --app-id "$APP_ID" --branch-name main \
    --query '[jobId,zipUploadUrl]' --output text)
  curl -sS -T dist.zip "$ZIP_URL" >/dev/null
  aws amplify start-deployment --app-id "$APP_ID" --branch-name main --job-id "$JOB_ID" >/dev/null
  rm -f dist.zip
  DOMAIN=$(aws amplify get-app --app-id "$APP_ID" --query app.defaultDomain --output text)
  echo "==> Frontend: https://main.${DOMAIN}"
else
  echo "==> Frontend built in frontend/dist (set DEPLOY_AMPLIFY=1 to host on Amplify)"
fi
echo "==> Done. API: $API_URL"
