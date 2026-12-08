import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyWebsocket from '@fastify/websocket';
import fastifyStatic from '@fastify/static';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { config } from './config.js';
import { registerErrorHandler } from './middleware/error-handler.js';
import { requireAuth } from './middleware/auth.js';
import { initAuthService } from './services/auth.service.js';
import { fileListRoutes } from './routes/files.js';
import { downloadRoutes } from './routes/download.js';
import { uploadRoutes } from './routes/upload.js';
import { docsRoutes } from './routes/docs.js';
import { previewRoutes } from './routes/preview.js';
import { operationsRoutes } from './routes/operations.js';
import { authRoutes } from './routes/auth.js';
import { registerWebSocket } from './ws.js';

export async function buildApp() {
  const app = Fastify({
    logger: {
      transport: {
        target: 'pino-pretty',
        options: { colorize: true },
      },
    },
    bodyLimit: config.maxFileSize,
    requestTimeout: 0,
    keepAliveTimeout: 7200000, // 2h for long connections
  });

  // Load persisted auth settings (password) before handling requests
  initAuthService();

  // Register plugins
  await app.register(cors, { origin: true });
  await app.register(multipart, {
    limits: {
      fileSize: config.maxFileSize,
      files: 100,
    },
  });

  // Register WebSocket support
  await app.register(fastifyWebsocket);

  // Error handler
  registerErrorHandler(app);

  // Public routes (no authentication)
  await app.register(authRoutes);

  // Protected routes: token check applies to everything below
  await app.register(async function protectedRoutes(scope) {
    scope.addHook('preHandler', requireAuth);
    await scope.register(fileListRoutes);
    await scope.register(downloadRoutes);
    await scope.register(uploadRoutes);
    await scope.register(docsRoutes);
    await scope.register(previewRoutes);
    await scope.register(operationsRoutes);
    await scope.register(registerWebSocket);
  });

  // Health check
  app.get('/health', async () => ({ status: 'ok', uptime: process.uptime() }));

  // Serve frontend static files in production
  const clientDist = resolve(process.cwd(), 'client', 'dist');
  if (existsSync(clientDist)) {
    await app.register(fastifyStatic, {
      root: clientDist,
      prefix: '/',
      wildcard: false,
    });

    // SPA fallback: serve index.html for non-API routes
    app.setNotFoundHandler((_request, reply) => {
      reply.sendFile('index.html');
    });
  }

  return app;
}
