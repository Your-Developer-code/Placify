import 'dotenv/config';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { ensureSeededDatabase } from './src/db/seed.ts';
import { AppError, InternalServerError } from './src/server/errors.ts';
import { logger } from './src/server/logger.ts';
import { createApiRouter } from './src/server/routes/api.ts';

export function createApp(): express.Express {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb' }));
  app.use(cookieParser());

  app.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'placify-web',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', createApiRouter());

  app.use('/api/*', (req: Request, res: Response) => {
    res.status(404).json({
      statusCode: 404,
      message: `API endpoint ${req.method} ${req.originalUrl} not found`,
      error: 'Not Found',
      timestamp: new Date().toISOString(),
      path: req.originalUrl,
    });
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      if (err.statusCode >= 500) {
        logger.error({ err, path: req.originalUrl }, err.message);
      } else {
        logger.warn({ statusCode: err.statusCode, path: req.originalUrl }, err.message);
      }
      res.status(err.statusCode).json(err.toEnvelope(req.originalUrl));
      return;
    }

    logger.error({ err, path: req.originalUrl }, 'Unhandled Express server error');
    const fallback = new InternalServerError();
    res.status(500).json(fallback.toEnvelope(req.originalUrl));
  });

  return app;
}

async function startServer(): Promise<void> {
  try {
    await ensureSeededDatabase();
  } catch (err) {
    logger.warn({ err }, 'Startup database initialization failed; continuing server boot');
  }

  const app = createApp();
  const isProduction = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT ?? 3000);

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    logger.info(
      { port, env: isProduction ? 'production' : 'development' },
      'Placify server listening',
    );
  });
}

const isTestEnv = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';
if (!isTestEnv) {
  startServer().catch((err: unknown) => {
    logger.fatal({ err }, 'Failed to start Placify server');
    process.exit(1);
  });
}
