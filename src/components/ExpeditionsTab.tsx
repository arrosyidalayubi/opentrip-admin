import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Flag,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ApiError,
  apiRequest,
  apiRequestWithMeta,
  formatApiError,
} from '../lib/api';
import { formatIdr } from '../lib/format';
import type {
  ExpeditionItem,
  MountainItem,
  PaginatedResponse,
  TrailStatus,
  UpdateTrailStatusPayload,
  UserRole,
} from '../types';
import { ExpeditionEditorModal } from './ExpeditionEditorModal';

interface ExpeditionsTabProps {
  role: UserRole;
  mountains: MountainItem[];
  onOpenSchedules?: (expeditionId: string) => void;
  onUnauthorized: () => void;
}

const TRAIL_STATUS_OPTIONS: TrailStatus[] = ['open', 'caution', 'closed'];
const TRAIL_BADGE: Record<string, string> = {
  open: 'bg-emerald-50 text-emerald-700',
  caution: 'bg-amber-50 text-amber-800',
  closed: 'bg-red-50 text-red-700',
};
const DIFF_BADGE: Record<string, string> = {
  easy: 'bg-sky-50 text-sky-700',
  moderate: 'bg-amber-50 text-amber-700',
  hard: 'bg-red-50 text-red-700',
};

const PAGE_LIMIT = 20;

export function ExpeditionsTab({
  role,
  mountains,
  onOpenSchedules,
  onUnauthorized,
}: ExpeditionsTabProps) {
  const isAdmin = role === 'admin';

  const [items, setItems] = useState<ExpeditionItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [guideCursor, setGuideCursor] = useState<string | null>(null);

  const [qInput, setQInput] = useState('');
  const [difficultyInput, setDifficultyInput] = useState('');
  const [mountainFilterInput, setMountainFilterInput] = useState('');
  const [publishedInput, setPublishedInput] = useState('');

  const [applied, setApplied] = useState({
    q: '',
    difficulty: '',
    mountain_id: '',
    is_published: '',
  });

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ text: string; warnings?: string[] } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Modal editor ekspedisi
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorExpId, setEditorExpId] = useState<string | null>(null);

  // Modal trail status
  const [trailTarget, setTrailTarget] = useState<ExpeditionItem | null>(null);
  const [trailStatus, setTrailStatus] = useState<TrailStatus>('open');
  const [trailSource, setTrailSource] = useState('Tim Ops Basecamp');
  const [trailReason, setTrailReason] = useState('');
  const [trailSaving, setTrailSaving] = useState(false);
  const [trailError, setTrailError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    

    if (isAdmin) {
      const params = new URLSearchParams();
      params.set('limit', String(PAGE_LIMIT));
      params.set('offset', String(offset));
      if (applied.q) params.set('q', applied.q);
      if (applied.difficulty) params.set('difficulty', applied.difficulty);
      if (applied.mountain_id) params.set('mountain_id', applied.mountain_id);
      if (applied.is_published) params.set('is_published', applied.is_published);

      apiRequest<PaginatedResponse<ExpeditionItem>>(`/admin/expeditions?${params.toString()}`)
        .then((res) => {
          if (!active) return;
          setItems(Array.isArray(res.items) ? res.items : []);
          setTotal(res.total ?? 0);
        })
        .catch((err: unknown) => {
          if (!active) return;
          if (err instanceof ApiError && err.status === 401) {
            onUnauthorized();
            return;
          }
          setError(formatApiError(err, 'Gagal memuat daftar ekspedisi'));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      const params = new URLSearchParams();
      params.set('limit', String(PAGE_LIMIT));
      params.set('sort', 'popular');
      if (applied.q) params.set('q', applied.q);
      if (applied.difficulty) params.set('difficulty', applied.difficulty);

      apiRequestWithMeta<unknown>(`/expeditions?${params.toString()}`)
        .then((res) => {
          if (!active) return;
          const raw = res.data;
          const list = Array.isArray(raw)
            ? raw
            : raw && typeof raw === 'object' && 'items' in raw && Array.isArray((raw as { items: unknown }).items)
              ? (raw as { items: ExpeditionItem[] }).items
              : [];
          setItems(list as ExpeditionItem[]);
          setTotal(list.length);
          setGuideCursor(res.meta?.next_cursor ?? null);
        })
        .catch((err: unknown) => {
          if (!active) return;
          if (err instanceof ApiError && err.status === 401) {
            onUnauthorized();
            return;
          }
          setError(formatApiError(err, 'Gagal memuat katalog ekspedisi'));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [isAdmin, applied, offset, refreshKey, onUnauthorized]);

  function reload() {
    setLoading(true);
    setError(null);
    setRefreshKey((k) => k + 1);
  }

  function handleFilterSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBanner(null);
    setLoading(true);
    setError(null);
    setOffset(0);
    setApplied({
      q: qInput.trim(),
      difficulty: difficultyInput,
      mountain_id: mountainFilterInput,
      is_published: publishedInput,
    });
  }

  function handleReset() {
    setBanner(null);
    setQInput('');
    setDifficultyInput('');
    setMountainFilterInput('');
    setPublishedInput('');
    setLoading(true);
    setError(null);
    setOffset(0);
    setApplied({ q: '', difficulty: '', mountain_id: '', is_published: '' });
  }

  async function handleGuideLoadMore() {
    if (!guideCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({
        limit: String(PAGE_LIMIT),
        sort: 'popular',
        cursor: guideCursor,
      });
      if (applied.q) params.set('q', applied.q);
      if (applied.difficulty) params.set('difficulty', applied.difficulty);
      const res = await apiRequestWithMeta<unknown>(`/expeditions?${params.toString()}`);
      const raw = res.data;
      const more = Array.isArray(raw)
        ? raw
        : raw && typeof raw === 'object' && 'items' in raw && Array.isArray((raw as { items: unknown }).items)
          ? (raw as { items: ExpeditionItem[] }).items
          : [];
      setItems((prev) => [...prev, ...(more as ExpeditionItem[])]);
      setGuideCursor(res.meta?.next_cursor ?? null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(formatApiError(err, 'Gagal memuat halaman berikutnya'));
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleTogglePublish(item: ExpeditionItem) {
    const nextState = !item.is_published;
    setBusyId(item.id);
    setError(null);
    setBanner(null);
    try {
      const res = await apiRequest<{ is_published: boolean; warnings: string[] }>(
        `/admin/expeditions/${encodeURIComponent(item.id)}/publish`,
        { method: 'PATCH', body: JSON.stringify({ is_published: nextState }) }
      );
      setBanner({
        text: res.is_published
          ? `"${item.title}" sekarang tayang di katalog.`
          : `"${item.title}" dipindah ke draft.`,
        warnings: res.warnings,
      });
      reload();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(formatApiError(err, 'Gagal mengubah status tayang'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item: ExpeditionItem) {
    if (!window.confirm(`Hapus ekspedisi "${item.title}"? Aksi ini permanen.`)) return;
    setBusyId(item.id);
    setError(null);
    setBanner(null);
    try {
      await apiRequest(`/admin/expeditions/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
      });
      setBanner({ text: `Ekspedisi "${item.title}" dihapus.` });
      reload();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(formatApiError(err, 'Gagal menghapus ekspedisi'));
    } finally {
      setBusyId(null);
    }
  }

  function openTrailModal(item: ExpeditionItem) {
    setTrailTarget(item);
    setTrailStatus(
      item.trail_status === 'caution' || item.trail_status === 'closed'
        ? item.trail_status
        : 'open'
    );
    setTrailSource(item.trail_status_source ?? 'Tim Ops Basecamp');
    setTrailReason(item.trail_status_reason ?? '');
    setTrailError(null);
  }

  async function handleSaveTrail(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!trailTarget) return;
    const src = trailSource.trim();
    if (src.length < 2 || src.length > 120) {
      setTrailError('Sumber informasi wajib 2–120 karakter.');
      return;
    }
    const payload: UpdateTrailStatusPayload = {
      status: trailStatus,
      source: src,
      reason: trailReason.trim() || null,
    };
    setTrailSaving(true);
    setTrailError(null);
    try {
      await apiRequest(
        `/admin/expeditions/${encodeURIComponent(trailTarget.id)}/trail-status`,
        { method: 'PATCH', body: JSON.stringify(payload) }
      );
      setTrailTarget(null);
      reload();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setTrailError(formatApiError(err, 'Gagal memperbarui status jalur'));
    } finally {
      setTrailSaving(false);
    }
  }

  const pageFrom = total === 0 ? 0 : offset + 1;
  const pageTo = Math.min(offset + PAGE_LIMIT, total);

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleFilterSubmit}
        className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-6"
      >
        <div className="relative md:col-span-2">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            placeholder="Cari judul, jalur, atau gunung..."
            className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm outline-none focus:border-emerald-500"
          />
        </div>

        <select
          value={difficultyInput}
          onChange={(e) => setDifficultyInput(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
        >
          <option value="">Semua Level</option>
          <option value="easy">Easy</option>
          <option value="moderate">Moderate</option>
          <option value="hard">Hard</option>
        </select>

        {isAdmin && (
          <>
            <select
              value={mountainFilterInput}
              onChange={(e) => setMountainFilterInput(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
            >
              <option value="">Semua Gunung</option>
              {mountains.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>

            <select
              value={publishedInput}
              onChange={(e) => setPublishedInput(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
            >
              <option value="">Semua Status</option>
              <option value="1">Tayang</option>
              <option value="0">Draft</option>
            </select>
          </>
        )}

        <div className="flex gap-2">
          <button
            type="submit"
            className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Filter
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Reset
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 md:col-span-6">
          <span className="text-xs text-slate-500">
            {isAdmin ? `Menampilkan ${pageFrom}–${pageTo} dari ${total} ekspedisi` : `${items.length} ekspedisi tayang`}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={reload}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setEditorExpId(null);
                  setEditorOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Ekspedisi
              </button>
            )}
          </div>
        </div>
      </form>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {banner && (
        <div className="space-y-1 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{banner.text}</span>
          </div>
          {banner.warnings && banner.warnings.length > 0 && (
            <ul className="list-disc pl-6 text-amber-800">
              {banner.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-235 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-3">Ekspedisi &amp; Jalur</th>
                <th className="px-5 py-3">Gunung &amp; Pemandu</th>
                <th className="px-5 py-3">Level &amp; Durasi</th>
                <th className="px-5 py-3 text-right">Harga Dasar</th>
                {isAdmin && <th className="px-5 py-3">Tayang</th>}
                <th className="px-5 py-3">Jalur</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan={isAdmin ? 7 : 6} className="px-5 py-8 text-center text-slate-500">
                    Memuat katalog ekspedisi...
                  </td>
                </tr>
              )}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 7 : 6} className="px-5 py-8 text-center text-slate-500">
                    Belum ada ekspedisi yang cocok.
                  </td>
                </tr>
              )}
              {!loading &&
                items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-slate-900">{item.title}</div>
                      <div className="text-xs text-slate-500">{item.route_name ?? '-'}</div>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-700">
                      <div className="font-medium">{item.mountain_name ?? '-'}</div>
                      <div className="text-slate-400">
                        {item.lead_guide_name ?? 'Tanpa pemandu utama'}
                        {isAdmin && item.schedule_count !== undefined
                          ? ` · ${item.open_schedule_count ?? 0}/${item.schedule_count} jadwal open`
                          : ''}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-xs">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 font-semibold ${
                          DIFF_BADGE[item.difficulty] ?? 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.difficulty}
                      </span>
                      <div className="mt-1 text-slate-500">
                        {item.duration_days ?? '-'}H{item.duration_nights ?? '-'}M
                        {item.distance_km !== null ? ` · ${item.distance_km} km` : ''}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-slate-900">
                      {formatIdr(item.base_price_idr)}
                    </td>
                    {isAdmin && (
                      <td className="px-5 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            item.is_published
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {item.is_published ? 'Tayang' : 'Draft'}
                        </span>
                      </td>
                    )}
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          TRAIL_BADGE[item.trail_status] ?? 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.trail_status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditorExpId(item.id);
                                setEditorOpen(true);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => void handleTogglePublish(item)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                              title={item.is_published ? 'Jadikan draft' : 'Tayangkan'}
                            >
                              {item.is_published ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                              {item.is_published ? 'Draft' : 'Tayang'}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => openTrailModal(item)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Flag className="h-3.5 w-3.5" />
                          Jalur
                        </button>
                        {isAdmin && onOpenSchedules && (
                          <button
                            type="button"
                            onClick={() => onOpenSchedules(item.id)}
                            className="rounded-md bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            Jadwal
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleDelete(item)}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                            title="Hapus ekspedisi"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {isAdmin && total > PAGE_LIMIT && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
            <span>
              {pageFrom}–{pageTo} dari {total}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={offset === 0 || loading}
                onClick={() => {
                  setLoading(true);
                  setError(null);
                  setOffset((o) => Math.max(0, o - PAGE_LIMIT));
                }}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={offset + PAGE_LIMIT >= total || loading}
                onClick={() => {
                  setLoading(true);
                  setError(null);
                  setOffset((o) => o + PAGE_LIMIT);
                }}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-40"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}

        {!isAdmin && !loading && guideCursor && (
          <div className="border-t border-slate-100 p-4 text-center">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void handleGuideLoadMore()}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {loadingMore ? 'Memuat...' : 'Muat Lebih Banyak'}
            </button>
          </div>
        )}
      </div>

      {/* Modal Editor Ekspedisi + Sub-resource */}
      {editorOpen && (
        <ExpeditionEditorModal
          expeditionId={editorExpId}
          mountains={mountains}
          onClose={() => setEditorOpen(false)}
          onSaved={reload}
          onUnauthorized={onUnauthorized}
        />
      )}

      {/* Modal Status Jalur */}
      {trailTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Update Status Jalur</h3>
                <p className="text-xs text-slate-500">{trailTarget.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setTrailTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {trailError && (
              <div className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{trailError}</span>
              </div>
            )}

            <form onSubmit={handleSaveTrail} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Status Jalur
                </label>
                <select
                  value={trailStatus}
                  onChange={(e) => setTrailStatus(e.target.value as TrailStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                >
                  {TRAIL_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Sumber Informasi
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={trailSource}
                  onChange={(e) => setTrailSource(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Alasan / Catatan (opsional)
                </label>
                <textarea
                  rows={3}
                  maxLength={300}
                  value={trailReason}
                  onChange={(e) => setTrailReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTrailTarget(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={trailSaving}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {trailSaving ? 'Menyimpan...' : 'Simpan Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}