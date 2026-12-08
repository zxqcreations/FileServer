import type { FastifyReply, FastifyRequest } from 'fastify';
import { extractToken, isAuthEnabled, verifyPassword } from '../services/auth.service.js';

export async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!isAuthEnabled()) return;

  const token = extractToken(request);
  if (token !== null && verifyPassword(token)) return;

  return reply.status(401).send({
    success: false,
    error: {
      code: 'UNAUTHORIZED',
      message:
        'Authentication required. Provide the access password via the x-auth-token header or the token query parameter.',
    },
  });
}
