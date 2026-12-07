import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { Server as SocketIOServer } from 'socket.io';
import { env } from './config/env.js';
import { initializeDatabase } from './db/database.js';
import { createApiRouter } from './routes/api.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.resolve(__dirname, '../uploads');

export async function createApp() {
  await initializeDatabase();

  const app = express();
  const server = http.createServer(app);
  const allowedOrigins = [
    env.frontendUrl,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ];

  const io = new SocketIOServer(server, {
    cors: {
      origin: (origin, cb) => {
        if (
          !origin ||
          allowedOrigins.includes(origin) ||
          origin.endsWith('.onrender.com') ||
          origin.endsWith('.vercel.app')
        ) {
          cb(null, true);
        } else {
          cb(null, false);
        }
      },
      methods: ['GET', 'POST', 'PATCH'],
    },
  });

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: (origin, cb) => {
        if (
          !origin ||
          allowedOrigins.includes(origin) ||
          origin.endsWith('.onrender.com') ||
          origin.endsWith('.vercel.app')
        ) {
          cb(null, true);
        } else {
          cb(new Error('Not allowed by CORS'));
        }
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', limiter);

  app.use('/uploads', express.static(uploadsDir));
  app.use('/api', createApiRouter(io));

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[Error]', err.message);
    res.status(500).json({ error: err.message || 'Internal server error' });
  });

  io.on('connection', (socket) => {
    socket.emit('system:connected', {
      message: 'Connected to AI Virtual Twin Real-Time Telemetry Stream',
      timestamp: new Date().toISOString(),
    });
  });

  return { app, server, io };
}

const isMainModule =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  createApp()
    .then(({ server }) => {
      server.listen(env.port, () => {
        console.log(`[AI Virtual Twin Backend] Listening on http://localhost:${env.port}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start backend:', err);
      process.exit(1);
    });
}
