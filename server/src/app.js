import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import path from 'path';
import { fileURLToPath } from 'url';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import apiRouter from './routes/index.js';
import healthRouter from './routes/health.routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

if (env.trustProxy) {
  app.set('trust proxy', 1);
}

app.disable('x-powered-by');
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);
app.use(
  cors({
    origin(origin, callback) {
      // Allow same-origin / non-browser requests (no Origin header)
      if (!origin) {
        callback(null, true);
        return;
      }
      if (env.allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      const corsError = new Error('Origin not allowed by CORS.');
      corsError.status = 403;
      callback(corsError);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Accept',
      'Authorization',
      'x-receipt-token',
      'x-csrf-token',
      'X-Requested-With',
      'Idempotency-Key',
      'X-Idempotency-Key',
      'X-Init-Request-Id',
      'X-Recovery-Token',
    ],
  }),
);
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

// Public root discovery & health monitoring (immune to session store / MongoDB connection state)
app.get('/', (_request, response) => {
  response.status(200).json({
    service: 'biovault-api',
    message: 'BIOVAULT API is running.',
    healthCheck: '/api/health',
  });
});

app.use('/api/health', healthRouter);

// Express session setup with MongoDB store (for stateful & protected routes)
const sessionStore = MongoStore.create({
  mongoUrl: env.mongodbUri,
  collectionName: 'admin_sessions',
  ttl: 8 * 60 * 60, // 8 hours
  autoRemove: 'native',
  touchAfter: 60 * 60, // Touch only once per hour unless session data changes
});

sessionStore.on('error', (storeError) => {
  console.error('[session] Session store error:', storeError?.message || storeError);
});

app.use(
  session({
    name: 'biovault.sid',
    secret: env.sessionSecret,
    resave: false,
    saveUninitialized: false,
    store: sessionStore,
    cookie: {
      httpOnly: true,
      secure: env.cookieSecure,
      sameSite: env.cookieSameSite,
      maxAge: 8 * 60 * 60 * 1000,
    },
  }),
);

// Serve uploaded legacy imagery statically with cache headers
const uploadsDir = path.resolve(__dirname, '../uploads');
app.use('/uploads', express.static(uploadsDir, { maxAge: '1d' }));

app.use('/api', apiRouter);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
