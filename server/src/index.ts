import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config.js';
import { getDb } from './db/index.js';
import { ensurePlatformDefaults } from './db/seedDemo.js';
import { errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.js';
import schoolRoutes from './routes/schools.js';
import academicYearRoutes from './routes/academicYears.js';
import structureRoutes from './routes/structure.js';
import curriculumRoutes from './routes/curriculum.js';
import teacherRoutes from './routes/teachers.js';
import timetableRoutes from './routes/timetables.js';
import proxyRoutes from './routes/proxies.js';
import teacherPortalRoutes from './routes/teacherPortal.js';
import reportRoutes from './routes/reports.js';
import systemRoutes from './routes/system.js';
import superAdminRoutes from './routes/superAdmin.js';
import { authenticate, requireActiveSubscription } from './middleware/auth.js';

export function createApp() {
  const app = express();

  const allowedOrigins = new Set([
    config.corsOrigin,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5174',
    ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
    ...(process.env.VERCEL_PROJECT_PRODUCTION_URL ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`] : []),
  ]);

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin: (origin, cb) => {
        if (
          !origin ||
          config.corsOrigin === '*' ||
          allowedOrigins.has(origin) ||
          (Boolean(process.env.VERCEL) && origin.endsWith('.vercel.app'))
        ) {
          cb(null, true);
        } else {
          cb(null, false);
        }
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '5mb' }));
  if (config.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  app.get('/api/health', async (_req, res) => {
    const db = await getDb();
    res.json({ ok: true, service: 'schoolflow-api', storageProvider: db.providerName });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/super-admin', superAdminRoutes);

  // Enforce active 7-day trial or paid monthly/annual subscription across all school routes
  app.use('/api/schools', authenticate, requireActiveSubscription, schoolRoutes);
  app.use('/api/academic-years', authenticate, requireActiveSubscription, academicYearRoutes);
  app.use('/api/structure', authenticate, requireActiveSubscription, structureRoutes);
  app.use('/api/curriculum', authenticate, requireActiveSubscription, curriculumRoutes);
  app.use('/api/teachers', authenticate, requireActiveSubscription, teacherRoutes);
  app.use('/api/timetables', authenticate, requireActiveSubscription, timetableRoutes);
  app.use('/api/proxies', authenticate, requireActiveSubscription, proxyRoutes);
  app.use('/api/teacher-portal', authenticate, requireActiveSubscription, teacherPortalRoutes);
  app.use('/api/reports', authenticate, requireActiveSubscription, reportRoutes);
  app.use('/api/system', authenticate, requireActiveSubscription, systemRoutes);

  // Serve built frontend in non-serverless production if present
  const clientDist = path.resolve(process.cwd(), '../client/dist');
  if (!process.env.VERCEL && fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}

let readyPromise: Promise<void> | null = null;

export function ensureServerReady(): Promise<void> {
  if (!readyPromise) {
    readyPromise = (async () => {
      const db = await getDb();
      await ensurePlatformDefaults(db);
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

async function start() {
  await ensureServerReady();
  const db = await getDb();
  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`SchoolFlow API running on http://localhost:${config.port} [storage: ${db.providerName}]`);
  });
  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `Port ${config.port} is already in use. Stop the existing process or set a different PORT in .env (e.g. PORT=4055).`,
      );
      process.exit(1);
    }
    throw err;
  });
}

if (process.env.NODE_ENV !== 'test' && !process.env.VERCEL) {
  start().catch((err) => {
    console.error('Failed to start SchoolFlow server:', err);
    process.exit(1);
  });
}
