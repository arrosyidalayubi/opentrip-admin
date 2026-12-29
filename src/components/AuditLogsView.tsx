import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import { ApiError, apiRequestWithMeta } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { AuditLog } from '../types';

interface AuditLogsViewProps {
  onUnauthorized: () => void;
}

function buildAuditQuery(
  limit: number,
  entityType: string,
  action: string,
  cursor?: string | null
): string {
  const params = new URLSearchParams();
  params.set('limit', String(limit));
  if (entityType) params.set('entity_type', entityType);
  if (action) params.set('action', action);
  if (cursor) params.set('cursor', cursor);
  return params.toString();
}

function formatMetadata(raw: string | null): string {
  if (!raw) return '-';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function AuditLogsView({ onUnauthorized }: AuditLogsViewProps) {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [entityTypeInput, setEntityTypeInput] = useState('');
  const [actionInput, setActionInput] = useState('');
  const [appliedEntityType, setAppliedEntityType] = useState('');
  const [appliedAction, setAppliedAction] = useState('');
  const [limit, setLimit] = useState(30);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    const qs = buildAuditQuery(limit, appliedEntityType, appliedAction);

    apiRequestWithMeta<AuditLog[]>(`/admin/audit-logs?${qs}`)
      .then((res) => {
        if (!active) return;
        setLogs(Array.isArray(res.data) ? res.data : []);
        setNextCursor(res.meta?.next_cursor ?? null);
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
  }, [limit, appliedEntityType, appliedAction, refreshKey, onUnauthorized]);

  function triggerReload() {
    setLoading(true);
    setError(null);
    setRefreshKey((k) => k + 1);
  }

  function handleFilterSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const nextEntity = entityTypeInput.trim();
    const nextAction = actionInput.trim();
    setLoading(true);
    setError(null);
    setExpandedId(null);
    if (nextEntity === appliedEntityType && nextAction === appliedAction) {
      setRefreshKey((k) => k + 1);
    } else {
      setAppliedEntityType(nextEntity);
      setAppliedAction(nextAction);
    }
  }

  function handleReset() {
    setEntityTypeInput('');
    setActionInput('');
    setLoading(true);
    setError(null);
    setExpandedId(null);
    if (appliedEntityType === '' && appliedAction === '') {
      setRefreshKey((k) => k + 1);
    } else {
      setAppliedEntityType('');
      setAppliedAction('');
    }
  }

  async function handleLoadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const qs = buildAuditQuery(limit, appliedEntityType, appliedAction, nextCursor);
      const res = await apiRequestWithMeta<AuditLog[]>(`/admin/audit-logs?${qs}`);
      setLogs((prev) => [...prev, ...(Array.isArray(res.data) ? res.data : [])]);
      setNextCursor(res.meta?.next_cursor ?? null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Gagal memuat halaman berikutnya');
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Audit Log</h2>
          <p className="text-sm text-slate-500">
            Riwayat perubahan sistem dari <code>/api/v1/admin/audit-logs</code>
          </p>
        </div>
        <button
          type="button"
          onClick={triggerReload}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <form
        onSubmit={handleFilterSubmit}
        className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-4"
      >
        <input
          type="text"
          value={entityTypeInput}
          onChange={(e) => setEntityTypeInput(e.target.value)}
          placeholder="Filter entity_type (cth: booking)"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
        />
        <input
          type="text"
          value={actionInput}
          onChange={(e) => setActionInput(e.target.value)}
          placeholder="Filter action (cth: schedule.create)"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
        />
        <select
          value={limit}
          onChange={(e) => {
            setLoading(true);
            setError(null);
            setLimit(Number(e.target.value));
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
        >
          <option value={30}>30 per halaman</option>
          <option value={50}>50 per halaman</option>
          <option value={100}>100 per halaman</option>
        </select>
        <div className="flex gap-2">
          <button
            type="submit"
            className="flex-1 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Terapkan
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Reset
          </button>
        </div>
      </form>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-205 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-3">Waktu</th>
                <th className="px-5 py-3">Aktor &amp; IP</th>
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
                    Belum ada log aktivitas yang cocok.
                  </td>
                </tr>
              )}
              {!loading &&
                logs.map((log) => {
                  const isOpen = expandedId === log.id;
                  return (
                    <tr key={log.id} className="align-top hover:bg-slate-50">
                      <td className="px-5 py-3 whitespace-nowrap text-xs text-slate-600">
                        {formatDateTime(log.created_at)}
                      </td>
                      <td className="px-5 py-3">
                        <div className="font-mono text-xs text-slate-800">
                          {log.actor_user_id ?? 'system'}
                        </div>
                        <div className="text-xs text-slate-400">
                          {log.ip_address ?? '-'}
                        </div>
                      </td>
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-emerald-700">
                        {log.action}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">
                        <div>{log.entity_type}</div>
                        <div className="max-w-44 truncate font-mono text-slate-400">
                          {log.entity_id}
                        </div>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">
                        {log.metadata_json ? (
                          <div>
                            <button
                              type="button"
                              onClick={() => setExpandedId(isOpen ? null : log.id)}
                              className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:text-emerald-800"
                            >
                              {isOpen ? (
                                <>
                                  <ChevronUp className="h-3.5 w-3.5" /> Tutup JSON
                                </>
                              ) : (
                                <>
                                  <ChevronDown className="h-3.5 w-3.5" /> Lihat JSON
                                </>
                              )}
                            </button>
                            {isOpen ? (
                              <pre className="mt-2 max-w-md overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-slate-100">
                                {formatMetadata(log.metadata_json)}
                              </pre>
                            ) : (
                              <div className="mt-1 max-w-64 truncate font-mono text-slate-400">
                                {log.metadata_json}
                              </div>
                            )}
                          </div>
                        ) : (
                          '-'
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>

        {!loading && nextCursor && (
          <div className="border-t border-slate-100 p-4 text-center">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void handleLoadMore()}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {loadingMore ? 'Memuat...' : 'Muat Lebih Banyak'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}