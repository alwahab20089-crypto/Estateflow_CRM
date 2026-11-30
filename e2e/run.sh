#!/bin/sh
# Starts a throw-away EstateFlow stack, runs the browser tests against it, and always removes the stack afterwards.
# Usage (from anywhere):  sh e2e/run.sh        Needs Docker, Node.js 20+ and `npm ci` + `npm run install-browsers` in e2e/.
set -eu
cd "$(dirname "$0")/.."

PROJECT=estateflow-e2e
STATE=e2e/.e2e
mkdir -p "$STATE"

gen() { node -e "console.log(require('crypto').randomBytes(36).toString('base64url'))"; }

# A fresh signing key pair for test licenses. The private key stays in e2e/.e2e and is never put in the stack.
node -e "
const { generateKeyPairSync } = require('crypto');
const fs = require('fs');
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
fs.writeFileSync('$STATE/license-private.pem', privateKey.export({ type: 'pkcs8', format: 'pem' }));
fs.writeFileSync('$STATE/license-public.pem', publicKey.export({ type: 'spki', format: 'pem' }));
"
PUBLIC_ONE_LINE=$(awk '{printf "%s\\n", $0}' "$STATE/license-public.pem")

ROOT_PW=$(gen)
{
  echo "PUBLIC_URL=http://localhost:8090"
  echo "WEB_PORT=8090"
  echo "MONGO_ROOT_USERNAME=estateflow_root"
  echo "MONGO_ROOT_PASSWORD=$ROOT_PW"
  echo "MONGO_APP_PASSWORD=$(gen)"
  echo "JWT_ACCESS_SECRET=$(gen)"
  echo "JWT_REFRESH_SECRET=$(gen)"
  echo "LICENSE_PUBLIC_KEY=$PUBLIC_ONE_LINE"
} > "$STATE/env"

COMPOSE="docker compose -p $PROJECT --env-file $STATE/env -f docker-compose.yml -f e2e/docker-compose.e2e.yml"
trap '$COMPOSE down -v >/dev/null 2>&1 || true' EXIT

$COMPOSE up -d --build --wait --wait-timeout 300

cd e2e
E2E_BASE_URL=http://localhost:8090 \
E2E_MONGO_URI="mongodb://estateflow_root:$ROOT_PW@127.0.0.1:27018/admin?directConnection=true" \
E2E_MONGO_DB=estateflow \
E2E_LICENSE_PRIVATE_KEY_FILE="../$STATE/license-private.pem" \
npx playwright test "$@"