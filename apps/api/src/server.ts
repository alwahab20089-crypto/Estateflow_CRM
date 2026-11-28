import mongoose from 'mongoose';
import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/database';
import { env, isProduction } from './config/env';
import { logger } from './config/logger';
import { startReminderScheduler } from './modules/tasks/reminder.scheduler';
import { cookieSecure } from './utils/cookies';

async function main() {
  await connectDatabase(); // never accept requests before the database is ready
  await Promise.all(Object.values(mongoose.models).map((model) => model.init())); // make sure indexes exist

  if (isProduction && !cookieSecure) {
    logger.warn('FRONTEND_URL is not https: the refresh cookie is sent without the Secure flag. Put the app behind HTTPS.');
  }

  const server = createApp().listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'EstateFlow API listening');
  });
  const scheduler = env.REMINDER_SCHEDULER_ENABLED
    ? startReminderScheduler({ intervalMs: env.REMINDER_POLL_INTERVAL_MS, batchSize: env.REMINDER_BATCH_SIZE, leaseMs: env.REMINDER_LOCK_LEASE_MS })
    : null;

  let shuttingDown = false;
  const shutdown = (reason: string, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ reason }, 'shutting down');
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    server.close(async () => {
      try {
        await scheduler?.stop();
        await disconnectDatabase();
      } finally {
        process.exit(exitCode);
      }
    });
    server.closeIdleConnections();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, 'unhandled rejection');
    shutdown('unhandledRejection', 1);
  });
  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'uncaught exception');
    shutdown('uncaughtException', 1);
  });
}

main().catch((err) => {
  logger.fatal({ err }, 'failed to start');
  process.exit(1);
});