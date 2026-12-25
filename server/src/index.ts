import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { bootstrapOwnerFromEnv } from './auth.js';
import { CONFIG, DIST_DIR, PUBLIC_COVERS_DIR } from './config.js';
import { attachPartyWebSocket } from './party.js';
import { apiRouter } from './routes.js';

bootstrapOwnerFromEnv();

const app = express();
app.disable('x-powered-by');

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (CONFIG.corsOrigins.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '2mb' }));

// Static album covers (built-in public assets)
if (fs.existsSync(PUBLIC_COVERS_DIR)) {
  app.use('/covers', express.static(PUBLIC_COVERS_DIR, { maxAge: '7d' }));
}

app.use('/api', apiRouter);

// Serve production Vite build when present
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
      next();
      return;
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

const server = http.createServer(app);
attachPartyWebSocket(server);

server.listen(CONFIG.port, '0.0.0.0', () => {
  console.log(`[vaayu] API & Party Mode server listening on http://localhost:${CONFIG.port}`);
});
