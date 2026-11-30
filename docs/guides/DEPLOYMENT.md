# Deployment Guide

## Local Docker Stack

```bash
docker compose up --build
```

Services started:
- `api`: Express + Placify backend on port `3000`
- `web`: Nginx static SPA + reverse proxy on port `8080`
- `postgres`: PostgreSQL 15 on port `5432`
- `redis`: Redis 7 cache/queue readiness on port `6379`

## Environment Variables

Configure these variables in your runtime secret manager (never commit `.env`):
- `NODE_ENV=production`
- `PORT=3000`
- `DATABASE_URL` or (`SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`)
- `SESSION_SECRET` (32+ random characters)
- `GEMINI_API_KEY` (optional, enables server-side Guidance Bot, OCR Assist, and Roadmap AI refinement)
- `VITE_ENABLE_GOOGLE_AUTH` (`"true"` or `"false"`)
- `FEATURE_PRIVACY_EXPORTS=true`
