# Deployment Guide

## Local Docker Stack

```bash
docker compose up --build
```

Services started:
- `api`: Express + CareerForge backend on port `3000`
- `web`: Nginx static SPA + reverse proxy on port `8080`
- `postgres`: PostgreSQL 15 on port `5432`
- `redis`: Redis 7 cache/queue readiness on port `6379`

## Production Environment Variables

Configure these variables in your runtime secret manager (never commit `.env`):
- `NODE_ENV=production`
- `PORT=3000`
- `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`
- `SESSION_SECRET` (32+ random characters)
- `FEATURE_PRIVACY_EXPORTS=true`
