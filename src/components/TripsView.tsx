import { useState } from 'react';
import { AlertCircle, Database, RefreshCw } from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api';
import type { UserRole } from '../types';

interface TripsViewProps {
  role: UserRole;
  onUnauthorized: () => void;
}

export function TripsView({ role, onUnauthorized }: TripsViewProps) {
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

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Ekspedisi &amp; Jadwal</h2>
        <p className="text-sm text-slate-500">
          Endpoint lama <code>/admin/trips</code> dan <code>/trips</code> sudah dimatikan
          agar tidak menghasilkan 404. Gunakan inspektor di bawah untuk mengecek data live
          sebelum form CRUD disambungkan ke skema jadwal terbaru.
        </p>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">Route asli di opentrip-api:</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 font-mono text-xs">
          <li>GET /api/v1/expeditions</li>
          <li>GET /api/v1/admin/mountains (admin)</li>
          <li>PATCH /api/v1/admin/mountains/:mountainId/cover (admin)</li>
          <li>POST /api/v1/admin/schedules (admin)</li>
          <li>PATCH /api/v1/admin/schedules/:scheduleId/status (admin)</li>
          <li>PATCH /api/v1/admin/expeditions/:expeditionId/trail-status (admin/guide)</li>
          <li>PATCH /api/v1/admin/gear-stock (admin)</li>
        </ul>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={loading}
          onClick={() => void inspect('/expeditions')}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          <Database className="h-4 w-4" />
          Cek GET /expeditions
        </button>
        {role === 'admin' && (
          <button
            type="button"
            disabled={loading}
            onClick={() => void inspect('/admin/mountains')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Database className="h-4 w-4" />
            Cek GET /admin/mountains
          </button>
        )}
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