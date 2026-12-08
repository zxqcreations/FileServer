import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SETTINGS_PATH = resolve(process.cwd(), 'auth-settings.json');
const TOKEN_HEADER = 'x-auth-token';

interface AuthSettings {
  password: string;
}

interface AuthTokenSource {
  headers: Record<string, unknown>;
  query?: unknown;
}

let password = '';

export function initAuthService(): void {
  password = '';
  try {
    if (!existsSync(SETTINGS_PATH)) return;
    const raw = readFileSync(SETTINGS_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AuthSettings>;
    password = typeof parsed.password === 'string' ? parsed.password : '';
  } catch {
    // Corrupt or unreadable settings file: fall back to auth disabled.
    password = '';
  }
}

export function isAuthEnabled(): boolean {
  return password.length > 0;
}

export function verifyPassword(candidate: unknown): boolean {
  return typeof candidate === 'string' && candidate === password;
}

export function extractToken(request: AuthTokenSource): string | null {
  const header = request.headers[TOKEN_HEADER];
  if (typeof header === 'string' && header.length > 0) return header;
  const queryToken = (request.query as { token?: unknown } | undefined)?.token;
  if (typeof queryToken === 'string' && queryToken.length > 0) return queryToken;
  return null;
}

export function setPassword(next: string): void {
  const payload = JSON.stringify({ password: next } satisfies AuthSettings, null, 2);
  const tmpPath = `${SETTINGS_PATH}.tmp`;
  writeFileSync(tmpPath, payload, { encoding: 'utf-8' });
  renameSync(tmpPath, SETTINGS_PATH);
  password = next;
}
