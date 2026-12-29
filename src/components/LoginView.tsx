import { useState, type FormEvent } from 'react';
import { AlertCircle, Mountain } from 'lucide-react';
import {
  API_BASE_URL,
  ApiError,
  apiRequest,
  setStoredRefreshToken,
  setStoredToken,
} from '../lib/api';
import type { LoginResponse, User } from '../types';

interface LoginViewProps {
  onSuccess: (user: User) => void;
}

export function LoginView({ onSuccess }: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await apiRequest<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });

      if (!res || !res.user) {
        setError('Respons login tidak memuat data pengguna.');
        return;
      }

      if (res.user.role !== 'admin' && res.user.role !== 'guide') {
        setError('Akun ini bukan admin atau guide.');
        return;
      }

      const accessToken = res.access_token ?? res.token;
      if (!accessToken || typeof accessToken !== 'string') {
        console.error('[LoginView] Key respons login:', Object.keys(res));
        setError(
          'Respons login tidak memuat access_token atau token. Cek createSessionTokens() di opentrip-api.'
        );
        return;
      }

      setStoredToken(accessToken);
      if (res.refresh_token) {
        setStoredRefreshToken(res.refresh_token);
      }

      onSuccess(res.user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        console.error('[LoginView]', err);
        setError(
          err instanceof Error
            ? `Gagal terhubung ke API: ${err.message}`
            : 'Tidak dapat terhubung ke opentrip-api.'
        );
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <Mountain className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">OpenTrip Admin</h1>
            <p className="text-xs text-slate-500">
              Panel operasional ekspedisi, jadwal &amp; audit
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-700">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              placeholder="admin@domain.com"
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-700">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              placeholder="Masukkan password"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? 'Memproses...' : 'Masuk ke Dashboard'}
          </button>
        </form>

        <p className="mt-6 truncate border-t border-slate-100 pt-4 text-center text-xs text-slate-400">
          API: {API_BASE_URL}
        </p>
      </div>
    </div>
  );
}