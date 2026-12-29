const TOKEN_KEY = 'opentrip_admin_token';
const REFRESH_TOKEN_KEY = 'opentrip_admin_refresh_token';
const DEFAULT_API_BASE_URL = 'https://opentrip.arrosyid.my.id/api/v1';

const rawEnv = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
const cleaned = (rawEnv || DEFAULT_API_BASE_URL).replace(/\/+$/, '');

export const API_BASE_URL = cleaned.endsWith('/api/v1')
  ? cleaned
  : `${cleaned}/api/v1`;

const SKIP_REFRESH_PATHS = new Set(['/auth/login', '/auth/refresh', '/auth/logout']);

export type ErrorDetails = Record<string, string[] | undefined>;

export interface ApiMeta {
  server_time?: string;
  request_id?: string;
  next_cursor?: string | null;
  limit?: number;
  [key: string]: unknown;
}

interface ApiErrorPayload {
  code?: string;
  message?: string;
  details?: ErrorDetails;
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  meta?: ApiMeta;
  error?: ApiErrorPayload | string | null;
  details?: ErrorDetails;
}

export interface ApiResponseWithMeta<T> {
  data: T;
  meta?: ApiMeta;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: ErrorDetails;

  constructor(
    message: string,
    status: number,
    details?: ErrorDetails,
    code?: string
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
    this.code = code;
  }
}

export function formatApiError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.details) {
      const first = Object.entries(err.details)[0];
      if (first?.[1]?.[0]) {
        return `${err.message}: ${first[0]} — ${first[1][0]}`;
      }
    }
    return err.message;
  }
  return err instanceof Error ? err.message : fallback;
}

export function getStoredToken(): string | null {
  const value = sessionStorage.getItem(TOKEN_KEY);
  if (!value || value === 'undefined' || value === 'null') return null;
  return value;
}

export function setStoredToken(token: string): void {
  if (!token || token === 'undefined' || token === 'null') {
    throw new Error('Sesi akses tidak valid.');
  }
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function getStoredRefreshToken(): string | null {
  const value = sessionStorage.getItem(REFRESH_TOKEN_KEY);
  if (!value || value === 'undefined' || value === 'null') return null;
  return value;
}

export function setStoredRefreshToken(token: string): void {
  if (!token || token === 'undefined' || token === 'null') return;
  sessionStorage.setItem(REFRESH_TOKEN_KEY, token);
}

export function clearStoredToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(REFRESH_TOKEN_KEY);
}

export function buildUploadUrl(r2Key: string | null | undefined): string | null {
  if (!r2Key) return null;
  const cleanKey = r2Key.replace(/^\/+/, '');
  const encodedPath = cleanKey
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${API_BASE_URL}/uploads/files/${encodedPath}`;
}

function parseError(
  payload: unknown,
  status: number
): { message: string; code?: string; details?: ErrorDetails } {
  if (payload && typeof payload === 'object') {
    const obj = payload as ApiEnvelope<unknown> & { message?: unknown };
    const topDetails = obj.details;

    if (typeof obj.error === 'string' && obj.error.trim()) {
      return { message: obj.error, details: topDetails };
    }

    if (obj.error && typeof obj.error === 'object') {
      const errObj = obj.error;
      const message =
        typeof errObj.message === 'string' && errObj.message.trim()
          ? errObj.message
          : `Permintaan gagal (${status})`;
      return {
        message,
        code: typeof errObj.code === 'string' ? errObj.code : undefined,
        details: errObj.details ?? topDetails,
      };
    }

    if (typeof obj.message === 'string' && obj.message.trim()) {
      return { message: obj.message, details: topDetails };
    }
  }

  return { message: `Permintaan gagal (${status})` };
}

let refreshPromise: Promise<boolean> | null = null;

async function tryRefreshTokens(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;

  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return false;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });

      if (!res.ok) {
        clearStoredToken();
        return false;
      }

      const payload = (await res.json().catch(() => null)) as
        | ApiEnvelope<{ access_token?: string; refresh_token?: string }>
        | { access_token?: string; refresh_token?: string }
        | null;

      const data =
        payload &&
        typeof payload === 'object' &&
        'success' in payload &&
        'data' in payload
          ? payload.data
          : payload;

      if (!data?.access_token || typeof data.access_token !== 'string') {
        clearStoredToken();
        return false;
      }

      setStoredToken(data.access_token);
      if (typeof data.refresh_token === 'string' && data.refresh_token) {
        setStoredRefreshToken(data.refresh_token);
      }
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiRequestWithMeta<T>(
  path: string,
  options: RequestInit = {},
  retried = false
): Promise<ApiResponseWithMeta<T>> {

  const isFormData = options.body instanceof FormData;
  const headers = new Headers(options.headers);

  if (isFormData) {
  headers.delete('Content-Type');
} else if (!headers.has('Content-Type') && options.body !== undefined) {
  headers.set('Content-Type', 'application/json');
}

  const token = getStoredToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const pathname = path.split('?')[0];
  if (
    res.status === 401 &&
    !retried &&
    !SKIP_REFRESH_PATHS.has(pathname) &&
    getStoredRefreshToken()
  ) {
    const refreshed = await tryRefreshTokens();
    if (refreshed) {
      return apiRequestWithMeta<T>(path, options, true);
    }
  }

  if (res.status === 204) {
    return { data: undefined as T };
  }

  const payload = (await res.json().catch(() => null)) as unknown;

  if (!res.ok) {
    const { message, code, details } = parseError(payload, res.status);
    throw new ApiError(message, res.status, details, code);
  }

  if (
    payload &&
    typeof payload === 'object' &&
    'success' in payload &&
    'data' in payload
  ) {
    const env = payload as ApiEnvelope<T>;
    if (env.success === false) {
      const { message, code, details } = parseError(payload, res.status);
      throw new ApiError(message, res.status, details, code);
    }
    return { data: env.data, meta: env.meta };
  }

  return { data: payload as T };
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const { data } = await apiRequestWithMeta<T>(path, options);
  return data;
}