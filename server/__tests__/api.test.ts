import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../src/app.js';
import { FastifyInstance } from 'fastify';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { config } from '../src/config.js';

let app: FastifyInstance;

beforeAll(async () => {
  // Ensure test files exist
  await mkdir(config.fileStorageRoot, { recursive: true });
  await writeFile(join(config.fileStorageRoot, 'test.txt'), 'Hello, FileServer!');
  await mkdir(join(config.fileStorageRoot, 'subdir'), { recursive: true });
  await writeFile(join(config.fileStorageRoot, 'subdir', 'nested.txt'), 'Nested content');
  await writeFile(join(config.fileStorageRoot, '.hidden'), 'should not appear');

  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  await app.close();
  // Cleanup test files
  await rm(join(config.fileStorageRoot, 'test.txt'), { force: true });
  await rm(join(config.fileStorageRoot, '.hidden'), { force: true });
  await rm(join(config.fileStorageRoot, 'subdir'), { recursive: true, force: true });
});

describe('GET /health', () => {
  it('returns ok status', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe('ok');
  });
});

describe('GET /api/files', () => {
  it('lists root directory contents', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/files' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.items.length).toBeGreaterThan(0);
    expect(body.data.items.some((i: any) => i.name === 'test.txt')).toBe(true);
    expect(body.data.items.some((i: any) => i.name === '.hidden')).toBe(false);
  });

  it('lists subdirectory contents', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/files?path=subdir',
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.items.some((i: any) => i.name === 'nested.txt')).toBe(true);
  });

  it('returns 404 for non-existent directory', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/files?path=nonexistent',
    });
    expect(res.statusCode).toBe(404);
    const body = res.json();
    expect(body.success).toBe(false);
  });

  it('returns 403 for path traversal', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/files?path=../../../etc',
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('POST /api/upload', () => {
  it('uploads a file to a non-existent subdirectory (auto-creates dir)', async () => {
    // Clean up from previous runs
    const testDir = join(config.fileStorageRoot, 'auto-created');
    await rm(testDir, { recursive: true, force: true });

    const formData = new FormData();
    formData.append('file', new Blob(['uploaded content']), 'upload.txt');

    const boundary = '----TestBoundary';
    const body = Buffer.from(
      `------TestBoundary\r\nContent-Disposition: form-data; name="file"; filename="upload.txt"\r\nContent-Type: text/plain\r\n\r\nuploaded content\r\n------TestBoundary--\r\n`
    );

    const res = await app.inject({
      method: 'POST',
      url: '/api/upload?path=auto-created',
      headers: {
        'content-type': `multipart/form-data; boundary=----TestBoundary`,
      },
      body,
    });

    expect(res.statusCode).toBe(200);
    const body2 = res.json();
    expect(body2.success).toBe(true);
    expect(body2.data.uploaded.length).toBe(1);
    expect(body2.data.uploaded[0].name).toBe('upload.txt');

    // Verify the directory was created
    const { stat } = await import('node:fs/promises');
    const dirStat = await stat(join(config.fileStorageRoot, 'auto-created'));
    expect(dirStat.isDirectory()).toBe(true);

    // Cleanup
    await rm(testDir, { recursive: true, force: true });
  });
});

describe('GET /api/download', () => {
  it('downloads a file', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/download?path=test.txt',
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe('Hello, FileServer!');
    expect(res.headers['content-disposition']).toContain('test.txt');
  });

  it('returns 404 for non-existent file', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/download?path=missing.txt',
    });
    expect(res.statusCode).toBe(404);
  });

  it('returns 403 for path traversal in download', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/download?path=../.env',
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('auth', () => {
  const settingsPath = resolve(process.cwd(), 'auth-settings.json');
  let authApp: FastifyInstance;

  beforeAll(async () => {
    // Start from a clean slate: no persisted password file.
    await rm(settingsPath, { force: true });
    authApp = await buildApp();
    await authApp.ready();
  });

  afterAll(async () => {
    await authApp.close();
    // Never leave an enabled password behind for other runs.
    await rm(settingsPath, { force: true });
  });

  it('reports authRequired=false when no password is set', async () => {
    const res = await authApp.inject({ method: 'GET', url: '/api/auth/status' });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.authRequired).toBe(false);
  });

  it('allows API access without a token while auth is disabled', async () => {
    const res = await authApp.inject({ method: 'GET', url: '/api/files' });
    expect(res.statusCode).toBe(200);
  });

  it('rejects login while auth is disabled', async () => {
    const res = await authApp.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { password: '' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('AUTH_NOT_REQUIRED');
  });

  it('enables password protection', async () => {
    const res = await authApp.inject({
      method: 'POST',
      url: '/api/auth/password',
      payload: { newPassword: 'test-secret' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.authRequired).toBe(true);
  });

  it('rejects API access without a token once auth is enabled', async () => {
    const res = await authApp.inject({ method: 'GET', url: '/api/files' });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
  });

  it('rejects an invalid token', async () => {
    const res = await authApp.inject({
      method: 'GET',
      url: '/api/files',
      headers: { 'x-auth-token': 'wrong-password' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('accepts a valid token via header', async () => {
    const res = await authApp.inject({
      method: 'GET',
      url: '/api/files',
      headers: { 'x-auth-token': 'test-secret' },
    });
    expect(res.statusCode).toBe(200);
  });

  it('accepts a valid token via query parameter', async () => {
    const res = await authApp.inject({
      method: 'GET',
      url: '/api/files?token=test-secret',
    });
    expect(res.statusCode).toBe(200);
  });

  it('logs in with the correct password and rejects a wrong one', async () => {
    const bad = await authApp.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { password: 'nope' },
    });
    expect(bad.statusCode).toBe(401);

    const good = await authApp.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { password: 'test-secret' },
    });
    expect(good.statusCode).toBe(200);
    expect(good.json().data.token).toBe('test-secret');
  });

  it('requires authorization to change the password while enabled', async () => {
    const unauthorized = await authApp.inject({
      method: 'POST',
      url: '/api/auth/password',
      payload: { currentPassword: 'wrong', newPassword: 'x' },
    });
    expect(unauthorized.statusCode).toBe(401);

    const authorized = await authApp.inject({
      method: 'POST',
      url: '/api/auth/password',
      headers: { 'x-auth-token': 'test-secret' },
      payload: { newPassword: 'test-secret-2' },
    });
    expect(authorized.statusCode).toBe(200);
    expect(authorized.json().data.authRequired).toBe(true);
  });

  it('rejects the old password after a change', async () => {
    const res = await authApp.inject({
      method: 'GET',
      url: '/api/files',
      headers: { 'x-auth-token': 'test-secret' },
    });
    expect(res.statusCode).toBe(401);

    const res2 = await authApp.inject({
      method: 'GET',
      url: '/api/files',
      headers: { 'x-auth-token': 'test-secret-2' },
    });
    expect(res2.statusCode).toBe(200);
  });

  it('disables password protection with an empty new password', async () => {
    const res = await authApp.inject({
      method: 'POST',
      url: '/api/auth/password',
      headers: { 'x-auth-token': 'test-secret-2' },
      payload: { newPassword: '' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.authRequired).toBe(false);

    const files = await authApp.inject({ method: 'GET', url: '/api/files' });
    expect(files.statusCode).toBe(200);
  });
});
