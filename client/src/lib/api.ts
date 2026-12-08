import { clearToken, getToken, setToken } from './auth.js';

// BASE_URL reflects the deployment base path ('/' or e.g. '/file_handler/').
const BASE = `${import.meta.env.BASE_URL.replace(/\/+$/, '')}/api`;

export interface FileItem {
  name: string;
  type: 'file' | 'directory';
  size?: number;
  mimeType?: string;
  lastModified: string;
}

export interface FileListData {
  currentPath: string;
  parentPath: string | null;
  items: FileItem[];
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string };
}

async function apiFetch(url: string, init?: RequestInit, handleUnauthorized = true): Promise<Response> {
  const headers = new Headers(init?.headers);
  const token = getToken();
  if (token) headers.set('x-auth-token', token);

  const res = await fetch(url, { ...init, headers });

  // Session token no longer valid (password changed or protection enabled
  // elsewhere): drop it and reload so the login screen takes over.
  if (res.status === 401 && handleUnauthorized) {
    clearToken();
    window.location.reload();
  }
  return res;
}

function withToken(url: string): string {
  const token = getToken();
  if (!token) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}token=${encodeURIComponent(token)}`;
}

export async function fetchAuthStatus(): Promise<boolean> {
  const res = await apiFetch(`${BASE}/auth/status`, undefined, false);
  const json = (await res.json()) as ApiResponse<{ authRequired: boolean }>;
  return json.data?.authRequired ?? false;
}

export async function verifyLogin(password: string): Promise<string | null> {
  const res = await apiFetch(
    `${BASE}/auth/login`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    },
    false,
  );
  if (!res.ok) return null;
  const json = (await res.json()) as ApiResponse<{ token: string }>;
  return json.data?.token ?? null;
}

export async function setAuthPassword(
  newPassword: string,
  currentPassword?: string,
): Promise<ApiResponse<{ authRequired: boolean }>> {
  const res = await apiFetch(
    `${BASE}/auth/password`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword, currentPassword }),
    },
    false,
  );
  return res.json();
}

export async function fetchFileList(path?: string): Promise<ApiResponse<FileListData>> {
  const params = path ? `?path=${encodeURIComponent(path)}` : '';
  const res = await apiFetch(`${BASE}/files${params}`);
  return res.json();
}

export function getDownloadUrl(path: string): string {
  return withToken(`${BASE}/download?path=${encodeURIComponent(path)}`);
}

export function getFileViewUrl(path: string): string {
  return withToken(`${BASE}/download?path=${encodeURIComponent(path)}`);
}

export function getPreviewUrl(path: string, maxBytes?: number): string {
  const params = new URLSearchParams({ path });
  if (maxBytes) params.set('maxBytes', String(maxBytes));
  return withToken(`${BASE}/preview?${params.toString()}`);
}

export interface PreviewData {
  content: string;
  truncated: boolean;
  totalBytes: number;
  maxBytes: number;
}

export async function fetchPreview(path: string, maxBytes?: number): Promise<ApiResponse<PreviewData>> {
  const res = await apiFetch(getPreviewUrl(path, maxBytes));
  return res.json();
}

export async function deleteFile(path: string): Promise<ApiResponse<{ deleted: string }>> {
  const res = await apiFetch(`${BASE}/files?path=${encodeURIComponent(path)}`, { method: 'DELETE' });
  return res.json();
}

export async function moveFile(from: string, to: string): Promise<ApiResponse<{ from: string; to: string }>> {
  const res = await apiFetch(`${BASE}/files/move`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to }),
  });
  return res.json();
}

export async function copyFile(from: string, to: string): Promise<ApiResponse<{ from: string; to: string }>> {
  const res = await apiFetch(`${BASE}/files/copy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to }),
  });
  return res.json();
}

export async function createDirectory(dirPath: string): Promise<ApiResponse<{ created: string }>> {
  const res = await apiFetch(`${BASE}/files/mkdir`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: dirPath }),
  });
  return res.json();
}

export async function uploadFiles(
  files: File[],
  targetPath?: string,
): Promise<ApiResponse<{ uploaded: { name: string; size: number }[]; failed: { name: string; reason: string }[] }>> {
  const formData = new FormData();
  files.forEach((file) => formData.append('files', file));

  const params = targetPath ? `?path=${encodeURIComponent(targetPath)}` : '';
  const res = await apiFetch(`${BASE}/upload/multi${params}`, {
    method: 'POST',
    body: formData,
  });
  return res.json();
}

export async function uploadSingleFile(
  file: File,
  targetPath?: string,
): Promise<ApiResponse<{ uploaded: { name: string; size: number }[]; failed: { name: string; reason: string }[] }>> {
  const formData = new FormData();
  formData.append('file', file);

  const params = targetPath ? `?path=${encodeURIComponent(targetPath)}` : '';
  const res = await apiFetch(`${BASE}/upload${params}`, {
    method: 'POST',
    body: formData,
  });
  return res.json();
}
