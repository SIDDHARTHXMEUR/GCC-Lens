import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { compileCode } from './compiler.js';

const app = express();
const PORT = Number(process.env.PORT) || 8080;

app.set('trust proxy', 1);

const allowedOrigins = (process.env.ALLOWED_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
      if (isLocalhost && process.env.NODE_ENV !== 'production') {
        return callback(null, true);
      }
      if (allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed by CORS'));
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type']
  })
);

app.use(express.json({ limit: '64kb' }));

const compileLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 45,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    errors: 'Too many compilation requests. Please wait a minute and try again.'
  }
});

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/compile', compileLimiter, async (req, res) => {
  try {
    const { code, lang = 'c', optLevel = 'O0' } = req.body ?? {};
    const result = await compileCode({ code, lang, optLevel });
    return res.status(200).json(result);
  } catch (err) {
    console.error('Compile route error:', err);
    return res.status(200).json({
      ok: false,
      errors: 'Unexpected compiler runner error.'
    });
  }
});

app.use((err, _req, res, _next) => {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({
      ok: false,
      errors: 'Payload too large. Source code is capped at 50KB.'
    });
  }
  if (err?.message === 'Origin not allowed by CORS') {
    return res.status(403).json({ ok: false, errors: 'CORS origin not allowed.' });
  }
  return res.status(500).json({ ok: false, errors: 'Internal server error.' });
});

export function startServer(port = PORT) {
  return app.listen(port, '0.0.0.0', () => {
    console.log(`GCC Lens API listening on http://localhost:${port}`);
  });
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const currentPath = path.resolve(fileURLToPath(import.meta.url));
if (entryPath && entryPath === currentPath) {
  startServer();
}

export { app, compileLimiter };
