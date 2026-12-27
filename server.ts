import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { initDatabase } from './src/server/db';
import { apiRouter, ensureProgressionMigrated } from './src/server/routes';

async function startServer() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';
  // Allow user-specified port, default to 5640 in production / docker, or 3000 in dev
  const PORT = Number(process.env.PORT) || (isProd ? 5640 : 3000);

  // Initialize JSON database in data/
  await initDatabase();
  await ensureProgressionMigrated();

  // CORS : même origine par défaut. ALLOWED_ORIGINS (séparées par des virgules)
  // permet d'autoriser explicitement d'autres origines si besoin.
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
    })
  );

  // En-têtes de sécurité de base
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });

  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));


  // Mount API router
  app.use('/api', apiRouter);

  if (!isProd) {
    // Vite dev server in middleware mode
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    console.log('[DEV] Vite middleware attached');
  } else {
    // Production static file serving
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath, {
        setHeaders: (res, filePath) => {
          // Index et service worker toujours revalidés : un ancien
          // onglet ne doit pas garder un vieux bundle soundboard.
          // Les assets Vite sont hashés, donc immuables.
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }));
      // Fallback SPA middleware (Express 5 compatible, avoiding invalid '*' route pattern)
      app.use((req, res, next) => {
        if (req.method === 'GET' && !req.path.startsWith('/api')) {
          res.setHeader('Cache-Control', 'no-cache');
          return res.sendFile(path.join(distPath, 'index.html'));
        }
        next();
      });
    } else {
      console.warn('[PROD] dist folder not found. Please build the frontend first: npm run build');
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🍕 Piza-House server running on http://0.0.0.0:${PORT} (ENV=${process.env.NODE_ENV || 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('[FATAL] Server startup failed:', err);
  process.exit(1);
});
