
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

import { toNodeHandler } from 'better-auth/node';
import { auth } from './config/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import healthRoutes from './routes/health.routes.js';
import { requestLogger } from './middleware/request-logger.middleware.js';
import databaseRoutes from './routes/database.routes.js';
import authRoutes from './routes/auth.routes.js';
import projectRoutes from './routes/project.routes.js';

const app = express();

app.use(requestLogger);
app.use(helmet());

app.use(
  cors({
    origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
    credentials: true,
  })
);

app.all('/api/auth/*splat', toNodeHandler(auth));

app.use(express.json({ limit: '1mb' }));

app.use('/api', healthRoutes);
app.use('/api', databaseRoutes);
app.use('/api', authRoutes);
app.use('/api', projectRoutes);

if (process.env.SERVE_FRONTEND === 'true') {
  const dist = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
  if (!existsSync(dist + 'index.html')) {
    throw new Error('Build the frontend before starting the hosted service.');
  }
  app.use(express.static(dist, { index: false }));
  app.get(/^(?!\/api(?:\/|$)).*$/, (req, res, next) => {
    if (!req.accepts('html') || req.path.startsWith('/assets/')) return next();
    res.set('Cache-Control', 'no-cache');
    res.sendFile('index.html', { root: dist });
  });
}

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
