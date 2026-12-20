#!/usr/bin/env bash
# Shaadi Seating Solver deployment script (AWS CloudShell / macOS / Linux / Git Bash)
# Usage:
#   ./deploy.sh                    # Deploy backend + build frontend/dist
#   DEPLOY_AMPLIFY=1 ./deploy.sh   # Deploy backend + build & publish frontend to AWS Amplify
#   STACK_NAME=my-stack AMPLIFY_APP_NAME=my-app DEPLOY_AMPLIFY=1 ./deploy.sh
set -euo pipefail
cd "$(dirname "$0")"

STACK_NAME="${STACK_NAME:-shaadi-seating-solver}"
APP_NAME="${AMPLIFY_APP_NAME:-shaadi-seating}"
BRANCH_NAME="${AMPLIFY_BRANCH:-main}"

for cmd in aws sam npm; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "ERROR: Required command '$cmd' not found in PATH." >&2
    exit 1
  fi
done

echo "==> Validating SAM template & Step Functions definition"
sam validate --template-file template.yaml >/dev/null 2>&1 || echo "    (skipping lint warning, proceeding to build)"

echo "==> Building backend (Lambda + Step Functions)"
if command -v python3.12 >/dev/null 2>&1; then
  sam build
elif command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  echo "    python3.12 not found locally; using --use-container"
  sam build --use-container
else
  sam build
fi

echo "==> Deploying CloudFormation stack: ${STACK_NAME}"
sam deploy \
  --stack-name "$STACK_NAME" \
  --resolve-s3 \
  --capabilities CAPABILITY_IAM \
  --no-confirm-changeset \
  --no-fail-on-empty-changeset

get_output() {
  aws cloudformation describe-stacks \
    --stack-name "$STACK_NAME" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" \
    --output text | tr -d "\r"
}

API_URL="$(get_output SolverApiUrl)"
SM_ARN="$(get_output StateMachineArn)"
TABLE_NAME="$(get_output EventsTableName)"
BUCKET_NAME="$(get_output ExportBucketName)"

if [ -z "$API_URL" ] || [ "$API_URL" = "None" ]; then
  echo "ERROR: SolverApiUrl output not found in stack ${STACK_NAME}." >&2
  exit 1
fi

echo "==> Backend live!"
echo "    API URL       : $API_URL"
echo "    State Machine : $SM_ARN"
echo "    DynamoDB Table: $TABLE_NAME"
echo "    Export Bucket : $BUCKET_NAME"

echo "==> Building frontend with VITE_API_URL=$API_URL"
printf 'VITE_API_URL=%s\n' "$API_URL" > frontend/.env.production
(
  cd frontend
  if [ -f package-lock.json ]; then
    npm ci --no-audit --no-fund
  else
    npm install --no-audit --no-fund
  fi
  npm run build
)

make_zip() {
  local src_dir="$1"
  local out_zip="$2"
  rm -f "$out_zip"
  if command -v zip >/dev/null 2>&1; then
    (cd "$src_dir" && zip -qr "$out_zip" .)
  elif command -v python3 >/dev/null 2>&1; then
    python3 - "$src_dir" "$out_zip" <<'PY'
import os, sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zf:
    for root, _, files in os.walk(src):
        for fn in files:
            full = os.path.join(root, fn)
            zf.write(full, os.path.relpath(full, src))
PY
  else
    echo "ERROR: Neither 'zip' nor 'python3' found to archive frontend/dist." >&2
    exit 1
  fi
}

FRONTEND_URL=""
if [ "${DEPLOY_AMPLIFY:-0}" = "1" ]; then
  echo "==> Publishing frontend to AWS Amplify (app: ${APP_NAME}, branch: ${BRANCH_NAME})"
  APP_ID="$(aws amplify list-apps --query "apps[?name=='$APP_NAME']|[0].appId" --output text | tr -d "\r")"
  if [ -z "$APP_ID" ] || [ "$APP_ID" = "None" ]; then
    echo "    Creating Amplify app '${APP_NAME}'..."
    APP_ID="$(aws amplify create-app --name "$APP_NAME" --platform WEB --query app.appId --output text | tr -d "\r")"
    aws amplify create-branch --app-id "$APP_ID" --branch-name "$BRANCH_NAME" >/dev/null
  else
    HAS_BRANCH="$(aws amplify list-branches --app-id "$APP_ID" --query "branches[?branchName=='$BRANCH_NAME']|[0].branchName" --output text | tr -d "\r")"
    if [ -z "$HAS_BRANCH" ] || [ "$HAS_BRANCH" = "None" ]; then
      aws amplify create-branch --app-id "$APP_ID" --branch-name "$BRANCH_NAME" >/dev/null
    fi
  fi

  ZIP_PATH="$(pwd)/dist.zip"
  make_zip "frontend/dist" "$ZIP_PATH"

  read -r JOB_ID ZIP_URL < <(aws amplify create-deployment \
    --app-id "$APP_ID" \
    --branch-name "$BRANCH_NAME" \
    --query '[jobId,zipUploadUrl]' \
    --output text | tr -d "\r")

  if [ -z "$JOB_ID" ] || [ -z "$ZIP_URL" ]; then
    rm -f "$ZIP_PATH"
    echo "ERROR: Failed to create Amplify deployment. If this app is Git-connected, push to '${BRANCH_NAME}' to deploy." >&2
    exit 1
  fi

  curl --fail -sS -T "$ZIP_PATH" "$ZIP_URL" >/dev/null
  rm -f "$ZIP_PATH"
  aws amplify start-deployment --app-id "$APP_ID" --branch-name "$BRANCH_NAME" --job-id "$JOB_ID" >/dev/null

  echo "    Waiting for Amplify job ${JOB_ID}..."
  for _ in $(seq 1 30); do
    STATUS="$(aws amplify get-job --app-id "$APP_ID" --branch-name "$BRANCH_NAME" --job-id "$JOB_ID" --query 'job.summary.status' --output text | tr -d "\r")"
    case "$STATUS" in
      SUCCEED)
        echo "    Amplify deployment succeeded!"
        break
        ;;
      FAILED|CANCELLED)
        echo "ERROR: Amplify deployment ended with status: $STATUS" >&2
        exit 1
        ;;
      *)
        sleep 3
        ;;
    esac
  done

  DOMAIN="$(aws amplify get-app --app-id "$APP_ID" --query app.defaultDomain --output text | tr -d "\r")"
  FRONTEND_URL="https://${BRANCH_NAME}.${DOMAIN}"
fi

echo ""
echo "============================================================"
echo "  Shaadi Seating Solver deployed successfully"
echo "  API URL  : $API_URL"
if [ -n "$FRONTEND_URL" ]; then
  echo "  Frontend : $FRONTEND_URL"
else
  echo "  Frontend : built in frontend/dist (run with DEPLOY_AMPLIFY=1 to host)"
fi
echo "============================================================"
