const TOKEN_KEY = 'opentrip_admin_token';

const RAW_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
  'https://opentrip.arrosyid.my.id/api/v1';

export const API_BASE_URL = RAW_BASE_URL.replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  details?: Record<string, string[] | undefined>;

  constructor(
    message: string,
    status: number,
    details?: Record<string, string[] | undefined>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export function getStoredToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearStoredToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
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

  const payload = (await res.json().catch(() => null)) as
    | { error?: string; details?: Record<string, string[] | undefined> }
    | null;

  if (!res.ok) {
    const message = payload?.error || `Permintaan gagal (${res.status})`;
    throw new ApiError(message, res.status, payload?.details);
  }

  return payload as T;
}
