#!/usr/bin/env sh
set -eu

echo "[MYOBOT] Running Prisma schema sync & admin seed..."
npx prisma db push --skip-generate
npx tsx scripts/seed-admin.ts
echo "[MYOBOT] Migration complete."
