import { useEffect, useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { AuditLog } from '../types';

interface AuditLogsViewProps {
  onUnauthorized: () => void;
}

export function AuditLogsView({ onUnauthorized }: AuditLogsViewProps) {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    apiRequest<{ data: AuditLog[] }>('/admin/audit-logs')
      .then((res) => {
        if (active) setLogs(res.data);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setError(err instanceof Error ? err.message : 'Gagal memuat audit log');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshKey, onUnauthorized]);

  function handleRefresh() {
    setLoading(true);
    setError(null);
    setRefreshKey((k) => k + 1);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Audit Log</h2>
          <p className="text-sm text-slate-500">100 aktivitas perubahan terakhir (khusus admin)</p>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-190 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-3">Waktu</th>
                <th className="px-5 py-3">Aktor</th>
                <th className="px-5 py-3">Aksi</th>
                <th className="px-5 py-3">Entitas</th>
                <th className="px-5 py-3">Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                    Memuat audit log...
                  </td>
                </tr>
              )}
              {!loading && logs.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                    Belum ada log aktivitas.
                  </td>
                </tr>
              )}
              {!loading &&
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 whitespace-nowrap text-xs text-slate-600">
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-800">{log.actor_name ?? '-'}</div>
                      <div className="text-xs text-slate-400">{log.actor_email ?? ''}</div>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs font-semibold text-emerald-700">
                      {log.action}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      <div>{log.entity_type}</div>
                      {log.entity_id && (
                        <div className="max-w-40 truncate font-mono text-slate-400">
                          {log.entity_id}
                        </div>
                      )}
                    </td>
                    <td className="max-w-65 truncate px-5 py-3 font-mono text-xs text-slate-500">
                      {log.metadata_json ?? '-'}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
