import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import { extractToken, isAuthEnabled, verifyPassword } from './services/auth.service.js';

const clients = new Set<WebSocket>();
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

export function registerWebSocket(app: FastifyInstance): void {
  app.get('/api/ws', { websocket: true }, (socket, req) => {
    // Defense in depth: the route also sits behind the requireAuth hook,
    // but validate the token here as well so the upgrade is dropped even if
    // hook behavior differs across @fastify/websocket versions.
    if (isAuthEnabled()) {
      const token = extractToken(req);
      if (token === null || !verifyPassword(token)) {
        socket.close(4001, 'unauthorized');
        return;
      }
    }

    clients.add(socket);

    socket.on('close', () => {
      clients.delete(socket);
    });

    socket.on('error', () => {
      clients.delete(socket);
    });
  });

  // Heartbeat every 30s to keep connections alive
  heartbeatTimer = setInterval(() => {
    for (const client of clients) {
      if (client.readyState === client.OPEN) {
        client.ping();
      }
    }
  }, 30000);

  // Cleanup on app close
  app.addHook('onClose', () => {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    for (const client of clients) {
      client.close();
    }
    clients.clear();
  });
}

export function broadcast(event: Record<string, unknown>): void {
  const message = JSON.stringify(event);
  for (const client of clients) {
    if (client.readyState === client.OPEN) {
      client.send(message);
    }
  }
}
