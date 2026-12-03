# MYOBOT STATUS MONITOR

**MYOBOT STATUS MONITOR** is a self-hosted, production-ready website uptime, SSL certificate, domain expiration, incident management, and public status page platform.

## Architecture

- **Frontend & API**: Next.js (App Router), TypeScript, Tailwind CSS, Recharts, Lucide Icons
- **Database**: PostgreSQL + Prisma ORM
- **Queue & Workers**: Redis + BullMQ (`worker/scheduler.ts` and `worker/index.ts`) running independently of the dashboard
- **Reverse Proxy**: Nginx with rate limiting and security headers
- **Deployment**: Docker & Docker Compose

## Quick Start (Self-Hosted Docker)

1. Copy the environment template and update secrets:
   ```bash
   cp .env.example .env
   ```
   Update `SESSION_SECRET`, `ENCRYPTION_KEY`, `POSTGRES_PASSWORD`, and `ADMIN_PASSWORD`.

2. Start all services:
   ```bash
   docker compose up -d --build
   ```

3. Access the dashboard:
   - Dashboard: `http://localhost`
   - Default Admin Email: `ADMIN_EMAIL` from `.env` (default `admin@myobot.local`)

## Scaling Monitoring Workers

The monitoring scheduler and workers run independently of the Next.js web container. Even if the dashboard is restarted or unavailable, monitoring checks, incident detection, and notifications continue running.

To scale worker concurrency:
```bash
docker compose up -d --scale worker=3
```

## Backup & Restore

- Backup PostgreSQL:
  ```bash
  ./scripts/backup.sh ./backups
  ```
- Restore PostgreSQL:
  ```bash
  ./scripts/restore.sh ./backups/myobot_YYYYMMDD_HHMMSS.sql.gz
  ```

## Security & SSRF Protection

- Passwords hashed with `bcryptjs`
- HTTP-only signed JWT sessions (`jose`)
- Role-Based Access Control (`ADMIN`, `MANAGER`, `READ_ONLY`)
- AES-256-GCM encryption for notification channel credentials
- Strict SSRF protection blocking private IPv4/IPv6 ranges, localhost, cloud metadata endpoints, DNS rebinding, and unsafe redirects. Internal targets are only permitted when `ALLOW_INTERNAL_WORKER=true` and the target matches `INTERNAL_MONITOR_ALLOWLIST`.

## Running Tests

```bash
npm test
npm run typecheck
npm run build
```
# MYOBOT-STATUS-MONITOR
