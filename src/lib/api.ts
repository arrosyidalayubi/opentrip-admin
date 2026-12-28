const TOKEN_KEY = 'opentrip_admin_token';

const DEFAULT_API_BASE_URL = 'https://opentrip.arrosyid.my.id/api/v1';

const rawEnv = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
const cleaned = (rawEnv || DEFAULT_API_BASE_URL).replace(/\/+$/, '');

export const API_BASE_URL = cleaned.endsWith('/api/v1')
  ? cleaned
  : `${cleaned}/api/v1`;

type ErrorDetails = Record<string, string[] | undefined>;

interface ApiErrorPayload {
  code?: string;
  message?: string;
  details?: ErrorDetails;
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  meta?: {
    server_time?: string;
    request_id?: string;
    [key: string]: unknown;
  };
  error?: ApiErrorPayload | string | null;
  details?: ErrorDetails;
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

export function getStoredToken(): string | null {
  const value = sessionStorage.getItem(TOKEN_KEY);
  if (!value || value === 'undefined' || value === 'null') return null;
  return value;
}

export function setStoredToken(token: string): void {
  if (!token || token === 'undefined' || token === 'null') {
    throw new Error('Token login tidak ditemukan di respons API.');
  }
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearStoredToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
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

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  const token = getStoredToken();

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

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
    return env.data;
  }

  return payload as T;
}