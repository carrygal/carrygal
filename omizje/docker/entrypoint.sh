#!/bin/sh
set -e
# Apply pending database migrations before the server starts (idempotent).
if [ "${SKIP_MIGRATIONS:-0}" != "1" ]; then
  node /app/scripts/migrate.cjs
fi
exec "$@"
