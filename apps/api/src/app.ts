import dns from "node:dns";
dns.setServers(["8.8.8.8", "1.1.1.1"]);
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';

import { corsOptions } from './config/cors';
import { env } from './config/env';
import { AppError } from './utils/app-error';
import { errorHandler } from './middleware/error-handler';
import { notFound } from './middleware/not-found';
import type { RateLimitOptions } from './middleware/rate-limit';
import { requestContext } from './middleware/request-context';
import { createApiRouter } from './routes';
import { LOCAL_UPLOAD_ROOT } from './storage/storage';

export type AppOptions = RateLimitOptions;

const PUBLIC_UPLOAD_FILE = /\.(jpe?g|png|webp)$/i;

export function createApp(options: AppOptions = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(requestContext);
  app.use(helmet());
  app.use(cors(corsOptions));

  app.use(express.json({ limit: '100kb' }));

  app.use(cookieParser());

  // Public, read-only image files only. Anything else (documents, scripts, directories) is a 404 even if it
  // somehow ended up on disk. Private documents must never be stored under this directory.
  app.use('/uploads', (req, _res, next) =>
    PUBLIC_UPLOAD_FILE.test(req.path) ? next() : next(AppError.notFound('Not found')),
  );

  app.use(
    '/uploads',
    express.static(LOCAL_UPLOAD_ROOT, {
      index: false,
      redirect: false,
      dotfiles: 'deny',
      setHeaders: (res) => {
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    }),
  );

  app.use('/api/v1', createApiRouter(options));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}