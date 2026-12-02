#!/usr/bin/env bash
set -euo pipefail
case "${AIFILM_TEST_API_DATABASE_URL:-}" in
  postgresql://*@127.0.0.1:*/audit_api_*) ;;
  *) echo "Isolated CI database required" >&2; exit 2;;
esac
name="manjiao-worker-smoke-$$"
cleanup() {
  local status=$?
  if [ "$status" -ne 0 ]; then docker logs --tail 60 "$name" >&2 2>/dev/null || true; fi
  docker rm -f "$name" "$name-redis" >/dev/null 2>&1 || true
}
trap cleanup EXIT
docker run -d --name "$name-redis" --memory=96m --cpus=0.25 \
  --tmpfs /data:size=64m -p 127.0.0.1::6379 redis:7-alpine \
  redis-server --save '' --appendonly no --maxmemory 48mb --maxmemory-policy noeviction >/dev/null
redis_port="$(docker port "$name-redis" 6379/tcp)"
docker run --name "$name" --network host --memory=1g --cpus=2 \
  -v "$(cd "$(dirname "$0")" && pwd)/verify_external_worker.mjs:/worker-smoke.mjs:ro" \
  -e DATABASE_URL="$AIFILM_TEST_API_DATABASE_URL" -e REDIS_URL="redis://$redis_port/15" \
  -e WORKER_SMOKE_ISOLATED=true -e NODE_ENV=production -e APP_REVISION=external-worker-fixture \
  -e AIFILM_LOAD_ENV_FILES=false -e SEED_DEFAULT_USERS=false -e SEED_DEMO_USER=false -e SEED_DEMO_DATA=false \
  -e SEED_SYNC_EDITABLE_CONFIG=false -e WECHAT_PAY_ENABLED=false -e API_RATE_LIMIT_MAX=10000 \
  -e MEDIA_CONCURRENCY=2 -e MEDIA_GLOBAL_CONCURRENCY=2 -e MEDIA_RATE_LIMIT_MAX=100 -e MEDIA_RATE_LIMIT_DURATION_MS=1000 \
  -e MEDIA_SUBMISSION_RATE_MAX=100 -e MEDIA_SUBMISSION_RATE_DURATION_MS=1000 \
  -e OBJECT_STORAGE_LOCAL_DIR=/tmp/worker-smoke-storage --entrypoint node manjiao-verify /worker-smoke.mjs
