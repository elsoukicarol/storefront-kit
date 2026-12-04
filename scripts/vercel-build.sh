#!/bin/sh
# Vercel build (npm run vercel-build). Production deploys apply pending migrations
# before building; preview deploys only build, so an unmerged branch can't change the
# production schema.
#
# Public demo: the site runs on the Neon branch `demo`, which is reset to its parent
# every few hours. Migrate the parent too (DEMO_TEMPLATE_DATABASE_URL, its direct
# connection string), or a reset would bring back the old schema under the new code.
set -eu

if [ "${VERCEL_ENV:-}" = "production" ]; then
  npx prisma migrate deploy
  if [ -n "${DEMO_TEMPLATE_DATABASE_URL:-}" ]; then
    echo "Migrating the demo template branch"
    DATABASE_URL_UNPOOLED="$DEMO_TEMPLATE_DATABASE_URL" npx prisma migrate deploy
  fi
fi

npx next build
