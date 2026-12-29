import { useState, type FormEvent } from 'react';
import { AlertCircle, Database, RefreshCw, Search } from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api';
import type { UserRole } from '../types';

interface BookingsViewProps {
  role: UserRole;
  onUnauthorized: () => void;
}

export function BookingsView({ role, onUnauthorized }: BookingsViewProps) {
  const [scheduleId, setScheduleId] = useState('');
  const [activeEndpoint, setActiveEndpoint] = useState<string | null>(null);
  const [result, setResult] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function inspect(endpoint: string) {
    setActiveEndpoint(endpoint);
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const data = await apiRequest<unknown>(endpoint);
      setResult(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : `Gagal memuat ${endpoint}`);
    } finally {
      setLoading(false);
    }
  }

  function handleManifestSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const id = scheduleId.trim();
    if (!id) return;
    void inspect(`/admin/schedules/${encodeURIComponent(id)}/manifest?include_pii=false`);
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Operasional &amp; Booking</h2>
        <p className="text-sm text-slate-500">
          Endpoint lama <code>/admin/bookings</code> belum tersedia di backend. Gunakan
          inspektor di bawah untuk membaca manifest per jadwal, reschedule, dan SOS.
        </p>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">Route operasional yang tersedia di opentrip-api:</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 font-mono text-xs">
          <li>GET /api/v1/admin/schedules/:scheduleId/manifest (admin/guide)</li>
          <li>POST /api/v1/admin/checkin/scan (admin/guide)</li>
          <li>PATCH /api/v1/admin/bookings/:bookingId/complete (admin/guide)</li>
          <li>POST /api/v1/admin/bookings/:bookingId/certificate (admin)</li>
          <li>GET &amp; PATCH /api/v1/admin/reschedule-requests (admin)</li>
          <li>GET &amp; PATCH /api/v1/admin/sos (admin/guide)</li>
        </ul>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-2">
        <div className="flex flex-wrap gap-2">
          {role === 'admin' && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void inspect('/admin/reschedule-requests')}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Database className="h-4 w-4" />
              Cek Reschedule Requests
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void inspect('/admin/sos')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Database className="h-4 w-4" />
            Cek SOS Events
          </button>
          {activeEndpoint && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void inspect(activeEndpoint)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
        </div>

        <form onSubmit={handleManifestSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={scheduleId}
              onChange={(e) => setScheduleId(e.target.value)}
              placeholder="Masukkan scheduleId untuk cek manifest..."
              className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !scheduleId.trim()}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            Cek
          </button>
        </form>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {activeEndpoint && !loading && !error && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900 shadow-xs">
          <div className="border-b border-slate-700 px-4 py-2 font-mono text-xs text-slate-300">
            GET {activeEndpoint}
          </div>
          <pre className="max-h-[60vh] overflow-auto p-4 font-mono text-xs text-slate-100">
            {JSON.stringify(result, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}