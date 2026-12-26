import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { store } from './backend/src/db/store.ts';
import { apiRouter } from './backend/src/routes.ts';
import { handleMcpRequest } from './backend/src/mcp.ts';
import { startOrderLifecycleSimulator } from './backend/src/lifecycle.ts';

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function bootstrap() {
  // Initialize catalog (120 restaurants, 3,000 dishes) and persisted runtime state
  store.init();
  startOrderLifecycleSimulator();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Basic security headers (no X-Frame-Options so AI Studio preview iframe works)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      restaurants: store.restaurants.size,
      dishes: store.dishes.size,
      mcp_endpoint: '/mcp',
    });
  });

  // Commerce API + Auth + Eval Token + Genie SSE Agent
  app.use('/api', apiRouter);

  // Remote Authenticated MCP Server (Streamable HTTP)
  app.all('/mcp', (req, res) => {
    void handleMcpRequest(req, res);
  });

  // Serve Vite dev middleware in dev or compiled static dist in production
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api') || req.path.startsWith('/mcp')) {
          return next();
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Twiggy Genie server listening on http://localhost:${PORT} (${store.restaurants.size} restaurants, ${store.dishes.size} dishes, MCP at /mcp)`,
    );
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Twiggy Genie server:', err);
  process.exit(1);
});
