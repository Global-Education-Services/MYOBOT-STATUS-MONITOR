#!/usr/bin/env sh
set -eu

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <path-to-backup.sql.gz>"
  exit 1
fi

BACKUP_FILE="$1"
echo "[MYOBOT] Restoring PostgreSQL database from ${BACKUP_FILE}..."
gunzip -c "$BACKUP_FILE" | docker compose exec -T postgres psql -U "${POSTGRES_USER:-myobot}" -d "${POSTGRES_DB:-myobot_status}"
echo "[MYOBOT] Restore complete."
