import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { loadApiEnv } from './env.js';
import { compileCode, compileSummary, detectGccVersion } from './compiler.js';

loadApiEnv();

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

const RATE_LIMIT_MAX = Math.max(20, Number(process.env.RATE_LIMIT_MAX) || 240);
const compileLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    errorCode: 'RATE_LIMITED',
    errors: 'Too many compilation requests from your connection. Please wait a minute and try again.'
  }
});

function logCompileRequest({ endpoint, code, lang, optLevel, durationMs, status, ok, cached }) {
  const sizeBytes = typeof code === 'string' ? Buffer.byteLength(code, 'utf8') : 0;
  console.info(
    JSON.stringify({
      event: endpoint,
      sizeBytes,
      lang: typeof lang === 'string' ? lang : 'unknown',
      optLevel: typeof optLevel === 'string' ? optLevel : '-',
      durationMs,
      status,
      ok: Boolean(ok),
      cached: Boolean(cached)
    })
  );
}

let gccInfo = { gccVersion: 'unknown', gccMajor: 0, gccBanner: '' };

export async function initGccInfo() {
  gccInfo = await detectGccVersion();
  console.log(
    `Using GCC: ${gccInfo.gccVersion} (${gccInfo.gccBanner || 'no banner'})` +
      (process.env.GCC_BIN_DIR ? ` [GCC_BIN_DIR=${process.env.GCC_BIN_DIR}]` : '')
  );
  return gccInfo;
}

app.get('/health', async (_req, res) => {
  if (gccInfo.gccVersion === 'unknown') {
    await initGccInfo();
  }
  res.json({
    ok: true,
    gccVersion: gccInfo.gccVersion,
    gccMajor: gccInfo.gccMajor,
    gccBanner: gccInfo.gccBanner
  });
});

app.post('/api/compile', compileLimiter, async (req, res) => {
  const startedAt = Date.now();
  const { code, lang = 'c', optLevel = 'O0' } = req.body ?? {};
  try {
    const result = await compileCode({ code, lang, optLevel });
    const httpStatus = result?.errorCode === 'BUSY' ? 503 : 200;
    logCompileRequest({
      endpoint: '/api/compile',
      code,
      lang,
      optLevel,
      durationMs: Date.now() - startedAt,
      status: httpStatus,
      ok: result?.ok,
      cached: result?.meta?.cached
    });
    return res.status(httpStatus).json(result);
  } catch {
    logCompileRequest({
      endpoint: '/api/compile',
      code,
      lang,
      optLevel,
      durationMs: Date.now() - startedAt,
      status: 200,
      ok: false,
      cached: false
    });
    return res.status(200).json({
      ok: false,
      errors: 'Unexpected compiler runner error.'
    });
  }
});

app.post('/api/summary', compileLimiter, async (req, res) => {
  const startedAt = Date.now();
  const { code, lang = 'c' } = req.body ?? {};
  try {
    const result = await compileSummary({ code, lang });
    logCompileRequest({
      endpoint: '/api/summary',
      code,
      lang,
      optLevel: 'all',
      durationMs: Date.now() - startedAt,
      status: 200,
      ok: result?.ok,
      cached: false
    });
    return res.status(200).json(result);
  } catch {
    logCompileRequest({
      endpoint: '/api/summary',
      code,
      lang,
      optLevel: 'all',
      durationMs: Date.now() - startedAt,
      status: 200,
      ok: false,
      cached: false
    });
    return res.status(200).json({
      ok: false,
      errors: 'Unexpected compiler summary error.'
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

export async function startServer(port = PORT) {
  await initGccInfo();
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
