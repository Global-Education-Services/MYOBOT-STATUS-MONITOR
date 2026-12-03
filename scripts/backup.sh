#!/usr/bin/env sh
set -eu

BACKUP_DIR="${1:-./backups}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"

echo "[MYOBOT] Backing up PostgreSQL database to ${BACKUP_DIR}/myobot_${TIMESTAMP}.sql.gz..."
docker compose exec -T postgres pg_dump -U "${POSTGRES_USER:-myobot}" "${POSTGRES_DB:-myobot_status}" | gzip > "${BACKUP_DIR}/myobot_${TIMESTAMP}.sql.gz"
echo "[MYOBOT] Backup complete: ${BACKUP_DIR}/myobot_${TIMESTAMP}.sql.gz"
