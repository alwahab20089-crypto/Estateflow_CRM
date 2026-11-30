#!/bin/sh
# Starts an isolated EstateFlow E2E stack and runs Playwright.
# On failure, prints diagnostics before removing the disposable environment.
set -eu

cd "$(dirname "$0")/.."

PROJECT=estateflow-e2e
STATE=e2e/.e2e
mkdir -p "$STATE"

gen() {
  node -e "console.log(require('crypto').randomBytes(36).toString('base64url'))"
}

# Generate a fresh signing key pair for test licenses.
node -e "
const { generateKeyPairSync } = require('crypto');
const fs = require('fs');

const { publicKey, privateKey } = generateKeyPairSync('ed25519');

fs.writeFileSync(
  '$STATE/license-private.pem',
  privateKey.export({ type: 'pkcs8', format: 'pem' })
);

fs.writeFileSync(
  '$STATE/license-public.pem',
  publicKey.export({ type: 'spki', format: 'pem' })
);
"

# Convert PEM into a Compose-compatible single-line value.
PUBLIC_ONE_LINE=$(node -e "
const fs = require('fs');
const pem = fs.readFileSync('$STATE/license-public.pem', 'utf8').trim();
process.stdout.write(pem.replace(/\n/g, '\\\\n'));
")

ROOT_PW=$(gen)
APP_PW=$(gen)

# Generate isolated E2E credentials.
{
  echo "PUBLIC_URL=http://localhost:8090"
  echo "WEB_PORT=8090"
  echo "MONGO_ROOT_USERNAME=estateflow_root"
  echo "MONGO_ROOT_PASSWORD=$ROOT_PW"
  echo "MONGO_APP_PASSWORD=$APP_PW"
  echo "JWT_ACCESS_SECRET=$(gen)"
  echo "JWT_REFRESH_SECRET=$(gen)"
  printf 'LICENSE_PUBLIC_KEY="%s"\n' "$PUBLIC_ONE_LINE"
} > "$STATE/env"

compose() {
  docker compose \
    -p "$PROJECT" \
    --env-file "$STATE/env" \
    -f docker-compose.yml \
    -f e2e/docker-compose.e2e.yml \
    "$@"
}

cleanup() {
  result=$?

  if [ "$result" -ne 0 ]; then
    echo
    echo "=================================================="
    echo "E2E FAILED — collecting Docker diagnostics"
    echo "=================================================="

    echo
    echo "=== Container status ==="
    compose ps -a || true

    echo
    echo "=== MongoDB logs ==="
    compose logs --no-color --tail=200 mongo || true

    echo
    echo "=== MongoDB health-check history ==="
    container_id=$(compose ps -q mongo 2>/dev/null || true)

    if [ -n "$container_id" ]; then
      docker inspect "$container_id" \
        --format '{{range .State.Health.Log}}{{println "Exit:" .ExitCode "Output:" .Output}}{{end}}' \
        || true
    else
      echo "MongoDB container no longer exists."
    fi

    echo
    echo "=== API logs ==="
    compose logs --no-color --tail=100 api || true

    echo
    echo "=================================================="
    echo "End of E2E failure diagnostics"
    echo "=================================================="
  fi

  echo
  echo "Cleaning up disposable E2E environment..."

  compose down -v --remove-orphans >/dev/null 2>&1 || true

  exit "$result"
}

trap cleanup EXIT

echo "Building and starting the isolated E2E environment..."

compose up -d --build --wait --wait-timeout 300

echo
echo "Docker services are healthy. Starting Playwright..."

cd e2e

E2E_BASE_URL=http://localhost:8090 \
E2E_MONGO_URI="mongodb://estateflow_root:$ROOT_PW@127.0.0.1:27018/admin?directConnection=true" \
E2E_MONGO_DB=estateflow \
E2E_LICENSE_PRIVATE_KEY_FILE="../$STATE/license-private.pem" \
npx playwright test "$@"
