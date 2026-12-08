import { FastifyInstance } from 'fastify';
import {
  extractToken,
  isAuthEnabled,
  setPassword,
  verifyPassword,
} from '../services/auth.service.js';

interface LoginBody {
  password?: string;
}

interface SetPasswordBody {
  currentPassword?: string;
  newPassword?: string;
}

const UNAUTHORIZED = {
  success: false,
  error: { code: 'UNAUTHORIZED', message: 'Invalid password' },
} as const;

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/auth/status', async () => {
    return { success: true, data: { authRequired: isAuthEnabled() } };
  });

  app.post('/api/auth/login', async (request, reply) => {
    if (!isAuthEnabled()) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'AUTH_NOT_REQUIRED',
          message: 'Password protection is not enabled on this server.',
        },
      });
    }

    const body = (request.body ?? {}) as LoginBody;
    if (!verifyPassword(body.password)) {
      return reply.status(401).send(UNAUTHORIZED);
    }
    return reply.send({ success: true, data: { token: body.password } });
  });

  app.post('/api/auth/password', async (request, reply) => {
    const body = (request.body ?? {}) as SetPasswordBody;
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (isAuthEnabled()) {
      const token = extractToken(request);
      const authorized = verifyPassword(token) || verifyPassword(body.currentPassword);
      if (!authorized) return reply.status(401).send(UNAUTHORIZED);
    }

    setPassword(newPassword);
    return reply.send({ success: true, data: { authRequired: isAuthEnabled() } });
  });
}
