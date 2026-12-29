import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Database,
  Image as ImageIcon,
  Mountain,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import { ApiError, apiRequest, buildUploadUrl } from '../lib/api';
import { formatIdr } from '../lib/format';
import type {
  CreateSchedulePayload,
  CreateScheduleResponse,
  MountainItem,
  UserRole,
} from '../types';

interface TripsViewProps {
  role: UserRole;
  onUnauthorized: () => void;
}

type SubTab = 'mountains' | 'schedules' | 'expeditions';

interface ExpeditionOption {
  id: string;
  title: string;
  slug?: string;
}

function extractExpeditionOptions(payload: unknown): ExpeditionOption[] {
  let list: unknown[] = [];
  if (Array.isArray(payload)) {
    list = payload;
  } else if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.items)) list = obj.items;
    else if (Array.isArray(obj.expeditions)) list = obj.expeditions;
    else if (Array.isArray(obj.results)) list = obj.results;
  }

  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : '',
      title:
        typeof item.title === 'string'
          ? item.title
          : typeof item.name === 'string'
            ? item.name
            : typeof item.id === 'string'
              ? item.id
              : 'Tanpa judul',
      slug: typeof item.slug === 'string' ? item.slug : undefined,
    }))
    .filter((opt) => opt.id.length > 0);
}

function formatApiError(err: unknown, fallback: string): string {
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

function toIsoFromLocal(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Format tanggal/waktu tidak valid.');
  }
  return date.toISOString();
}

export function TripsView({ role, onUnauthorized }: TripsViewProps) {
  const isAdmin = role === 'admin';
  const [subTab, setSubTab] = useState<SubTab>(isAdmin ? 'mountains' : 'expeditions');

  // Mountains
  const [mountains, setMountains] = useState<MountainItem[]>([]);
  const [mountainsLoading, setMountainsLoading] = useState(isAdmin);
  const [mountainsError, setMountainsError] = useState<string | null>(null);
  const [mountainsRefreshKey, setMountainsRefreshKey] = useState(0);

  // Edit cover modal
  const [editingMountain, setEditingMountain] = useState<MountainItem | null>(null);
  const [coverKeyInput, setCoverKeyInput] = useState('');
  const [coverSaving, setCoverSaving] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);

  // Expeditions
  const [expeditionsRaw, setExpeditionsRaw] = useState<unknown>(null);
  const [expeditionOptions, setExpeditionOptions] = useState<ExpeditionOption[]>([]);
  const [expLoading, setExpLoading] = useState(true);
  const [expError, setExpError] = useState<string | null>(null);
  const [expRefreshKey, setExpRefreshKey] = useState(0);

  // Create schedule form
  const [expId, setExpId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [briefingAt, setBriefingAt] = useState('');
  const [regDeadline, setRegDeadline] = useState('');
  const [priceIdr, setPriceIdr] = useState('350000');
  const [quotaTotal, setQuotaTotal] = useState('15');
  const [defaultGearStock, setDefaultGearStock] = useState('10');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<CreateScheduleResponse | null>(null);

  // Update schedule status form
  const [statusScheduleId, setStatusScheduleId] = useState('');
  const [nextScheduleStatus, setNextScheduleStatus] = useState('open');
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;

    apiRequest<MountainItem[]>('/admin/mountains')
      .then((res) => {
        if (active) setMountains(Array.isArray(res) ? res : []);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setMountainsError(formatApiError(err, 'Gagal memuat daftar gunung'));
      })
      .finally(() => {
        if (active) setMountainsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isAdmin, mountainsRefreshKey, onUnauthorized]);

  useEffect(() => {
    let active = true;

    apiRequest<unknown>('/expeditions')
      .then((data) => {
        if (!active) return;
        setExpeditionsRaw(data);
        const opts = extractExpeditionOptions(data);
        setExpeditionOptions(opts);
        if (opts.length > 0) {
          setExpId((prev) => prev || opts[0].id);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setExpError(formatApiError(err, 'Gagal memuat katalog ekspedisi'));
      })
      .finally(() => {
        if (active) setExpLoading(false);
      });

    return () => {
      active = false;
    };
  }, [expRefreshKey, onUnauthorized]);

  function handleRefreshExpeditions() {
    setExpLoading(true);
    setExpError(null);
    setExpRefreshKey((k) => k + 1);
  }

  function openCoverModal(m: MountainItem) {
    setEditingMountain(m);
    setCoverKeyInput(m.cover_r2_key ?? '');
    setCoverError(null);
  }

  async function handleSaveCover(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingMountain) return;
    setCoverSaving(true);
    setCoverError(null);
    try {
      // Catatan: pastikan nama field body sesuai updateMountainCoverSchema di src/routes/admin.ts
      await apiRequest(`/admin/mountains/${encodeURIComponent(editingMountain.id)}/cover`, {
        method: 'PATCH',
        body: JSON.stringify({ cover_r2_key: coverKeyInput.trim() || null }),
      });
      setEditingMountain(null);
      setMountainsLoading(true);
      setMountainsError(null);
      setMountainsRefreshKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setCoverError(formatApiError(err, 'Gagal memperbarui cover gunung'));
    } finally {
      setCoverSaving(false);
    }
  }

  async function handleCreateSchedule(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreateError(null);
    setCreateSuccess(null);

    const priceNum = Number(priceIdr);
    const quotaNum = Number(quotaTotal);
    const gearNum = Number(defaultGearStock);

    if (!expId.trim()) {
      setCreateError('Expedition ID wajib diisi.');
      return;
    }
    if (endDate < startDate) {
      setCreateError('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
      return;
    }
    if (!Number.isInteger(priceNum) || priceNum < 0) {
      setCreateError('Harga harus bilangan bulat >= 0.');
      return;
    }
    if (!Number.isInteger(quotaNum) || quotaNum < 1) {
      setCreateError('Kuota harus bilangan bulat >= 1.');
      return;
    }
    if (!Number.isInteger(gearNum) || gearNum < 0) {
      setCreateError('Stok gear default harus bilangan bulat >= 0.');
      return;
    }

    let payload: CreateSchedulePayload;
    try {
      payload = {
        expedition_id: expId.trim(),
        start_date: startDate,
        end_date: endDate,
        briefing_at: toIsoFromLocal(briefingAt),
        price_idr: priceNum,
        quota_total: quotaNum,
        registration_deadline: toIsoFromLocal(regDeadline),
        default_gear_stock: gearNum,
      };
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Format waktu tidak valid.');
      return;
    }

    setCreating(true);
    try {
      const res = await apiRequest<CreateScheduleResponse>('/admin/schedules', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setCreateSuccess(res);
      setStatusScheduleId(res.schedule_id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setCreateError(formatApiError(err, 'Gagal membuat jadwal ekspedisi'));
    } finally {
      setCreating(false);
    }
  }

  async function handleUpdateScheduleStatus(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const id = statusScheduleId.trim();
    if (!id) return;

    setStatusBusy(true);
    setStatusError(null);
    setStatusSuccess(null);
    try {
      const res = await apiRequest<{ schedule_id: string; status: string }>(
        `/admin/schedules/${encodeURIComponent(id)}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextScheduleStatus }),
        }
      );
      setStatusSuccess(`Status jadwal ${res.schedule_id} diubah menjadi "${res.status}".`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setStatusError(formatApiError(err, 'Gagal mengubah status jadwal'));
    } finally {
      setStatusBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Ekspedisi &amp; Jadwal</h2>
        <p className="text-sm text-slate-500">
          Kelola master gunung, pembukaan jadwal baru, dan cek katalog ekspedisi live
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {isAdmin && (
          <button
            type="button"
            onClick={() => setSubTab('mountains')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              subTab === 'mountains'
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Mountain className="h-4 w-4" />
            Gunung ({mountains.length})
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            onClick={() => setSubTab('schedules')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              subTab === 'schedules'
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Calendar className="h-4 w-4" />
            Jadwal
          </button>
        )}
        <button
          type="button"
          onClick={() => setSubTab('expeditions')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
            subTab === 'expeditions'
              ? 'bg-emerald-600 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Database className="h-4 w-4" />
          Katalog Ekspedisi
        </button>
      </div>

      {/* TAB: GUNUNG */}
      {subTab === 'mountains' && isAdmin && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              disabled={mountainsLoading}
              onClick={() => {
                setMountainsLoading(true);
                setMountainsError(null);
                setMountainsRefreshKey((k) => k + 1);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${mountainsLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {mountainsError && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{mountainsError}</span>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full min-w-190 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                  <tr>
                    <th className="px-5 py-3">Cover</th>
                    <th className="px-5 py-3">Gunung &amp; Slug</th>
                    <th className="px-5 py-3">Provinsi / Region</th>
                    <th className="px-5 py-3 text-right">Elevasi</th>
                    <th className="px-5 py-3">R2 Key</th>
                    <th className="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {mountainsLoading && (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                        Memuat data gunung...
                      </td>
                    </tr>
                  )}
                  {!mountainsLoading && mountains.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                        Belum ada data gunung di database.
                      </td>
                    </tr>
                  )}
                  {!mountainsLoading &&
                    mountains.map((m) => {
                      const imgUrl = buildUploadUrl(m.cover_r2_key);
                      return (
                        <tr key={m.id} className="hover:bg-slate-50">
                          <td className="px-5 py-3">
                            {imgUrl ? (
                              <img
                                src={imgUrl}
                                alt={m.name}
                                className="h-10 w-16 rounded-md border border-slate-200 object-cover"
                              />
                            ) : (
                              <div className="flex h-10 w-16 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 text-[10px] text-slate-400">
                                Kosong
                              </div>
                            )}
                          </td>
                          <td className="px-5 py-3">
                            <div className="font-semibold text-slate-900">{m.name}</div>
                            <div className="font-mono text-xs text-slate-400">
                              {m.slug} &middot; {m.id}
                            </div>
                          </td>
                          <td className="px-5 py-3 text-xs text-slate-700">
                            <div>{m.province ?? '-'}</div>
                            <div className="text-slate-400">{m.region ?? '-'}</div>
                          </td>
                          <td className="px-5 py-3 text-right text-xs font-semibold text-slate-800">
                            {m.elevation_m !== null ? `${m.elevation_m} mdpl` : '-'}
                          </td>
                          <td className="max-w-52 truncate px-5 py-3 font-mono text-xs text-slate-500">
                            {m.cover_r2_key ?? '-'}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => openCoverModal(m)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <ImageIcon className="h-3.5 w-3.5" />
                              Cover
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: JADWAL */}
      {subTab === 'schedules' && isAdmin && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <form
            onSubmit={handleCreateSchedule}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-2"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">Buka Jadwal Baru</h3>
              <p className="text-xs text-slate-500">
                <code>POST /api/v1/admin/schedules</code> — otomatis inisialisasi stok gear
                aktif ekspedisi dan menulis audit log.
              </p>
            </div>

            {createError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            {createSuccess && (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-0.5 text-xs">
                  <div className="font-semibold">
                    Jadwal berhasil dibuat:{' '}
                    <span className="font-mono">{createSuccess.schedule_id}</span>
                  </div>
                  <div>
                    Kuota: {createSuccess.quota_left}/{createSuccess.quota_total} &middot; Gear
                    diinisialisasi: {createSuccess.initialized_gear_count} item &middot; Status:{' '}
                    {createSuccess.status}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {expeditionOptions.length > 0 && (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Pilih Ekspedisi (dari /expeditions)
                  </label>
                  <select
                    value={expeditionOptions.some((o) => o.id === expId) ? expId : ''}
                    onChange={(e) => setExpId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  >
                    <option value="">-- pilih ekspedisi --</option>
                    {expeditionOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.title} ({opt.id})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  expedition_id
                </label>
                <input
                  type="text"
                  required
                  value={expId}
                  onChange={(e) => setExpId(e.target.value)}
                  placeholder="exp_..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tanggal Mulai (start_date)
                </label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tanggal Selesai (end_date)
                </label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Waktu Briefing (dikonversi ke UTC ISO)
                </label>
                <input
                  type="datetime-local"
                  required
                  value={briefingAt}
                  onChange={(e) => setBriefingAt(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Batas Registrasi (dikonversi ke UTC ISO)
                </label>
                <input
                  type="datetime-local"
                  required
                  value={regDeadline}
                  onChange={(e) => setRegDeadline(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Harga (IDR)
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  step={1000}
                  value={priceIdr}
                  onChange={(e) => setPriceIdr(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
                <span className="text-[11px] text-slate-400">
                  {formatIdr(Number(priceIdr) || 0)}
                </span>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Kuota Total
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={quotaTotal}
                  onChange={(e) => setQuotaTotal(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Stok Gear Default (per item)
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={defaultGearStock}
                  onChange={(e) => setDefaultGearStock(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {creating ? 'Membuat Jadwal...' : 'Buat Jadwal'}
            </button>
          </form>

          <form
            onSubmit={handleUpdateScheduleStatus}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">Ubah Status Jadwal</h3>
              <p className="text-xs text-slate-500">
                <code>PATCH /api/v1/admin/schedules/:scheduleId/status</code>
              </p>
            </div>

            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              Opsi status masih perlu dikonfirmasi dengan <code>updateScheduleStatusSchema</code> di
              backend.
            </p>

            {statusError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{statusError}</span>
              </div>
            )}

            {statusSuccess && (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{statusSuccess}</span>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                schedule_id
              </label>
              <input
                type="text"
                required
                value={statusScheduleId}
                onChange={(e) => setStatusScheduleId(e.target.value)}
                placeholder="sch_..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Status</label>
              <select
                value={nextScheduleStatus}
                onChange={(e) => setNextScheduleStatus(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
              >
                <option value="open">open</option>
                <option value="closed">closed</option>
                <option value="full">full</option>
                <option value="cancelled">cancelled</option>
                <option value="completed">completed</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={statusBusy || !statusScheduleId.trim()}
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {statusBusy ? 'Menyimpan...' : 'Simpan Status'}
            </button>
          </form>
        </div>
      )}

      {/* TAB: KATALOG EKSPEDISI */}
      {subTab === 'expeditions' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Data live dari <code>GET /api/v1/expeditions</code> ({expeditionOptions.length} item
              terbaca)
            </p>
            <button
              type="button"
              disabled={expLoading}
              onClick={handleRefreshExpeditions}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${expLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {expError && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{expError}</span>
            </div>
          )}

          {expeditionOptions.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                    <tr>
                      <th className="px-5 py-3">Judul</th>
                      <th className="px-5 py-3">ID</th>
                      <th className="px-5 py-3">Slug</th>
                      {isAdmin && <th className="px-5 py-3 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {expeditionOptions.map((opt) => (
                      <tr key={opt.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-medium text-slate-900">{opt.title}</td>
                        <td className="px-5 py-3 font-mono text-xs text-slate-600">{opt.id}</td>
                        <td className="px-5 py-3 font-mono text-xs text-slate-400">
                          {opt.slug ?? '-'}
                        </td>
                        {isAdmin && (
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setExpId(opt.id);
                                setSubTab('schedules');
                              }}
                              className="rounded-md bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                            >
                              Buat Jadwal
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900 shadow-xs">
            <div className="border-b border-slate-700 px-4 py-2 font-mono text-xs text-slate-300">
              Raw JSON — GET /expeditions
            </div>
            <pre className="max-h-[55vh] overflow-auto p-4 font-mono text-xs text-slate-100">
              {expLoading ? 'Memuat...' : JSON.stringify(expeditionsRaw, null, 2)}
            </pre>
          </div>
        </div>
      )}

      {/* MODAL: COVER GUNUNG */}
      {editingMountain && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                Ubah Cover — {editingMountain.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingMountain(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Mengirim field <code>cover_r2_key</code> — pastikan cocok dengan{' '}
              <code>updateMountainCoverSchema</code> di <code>src/routes/admin.ts</code>.
            </p>

            {coverError && (
              <div className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{coverError}</span>
              </div>
            )}

            <form onSubmit={handleSaveCover} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  cover_r2_key
                </label>
                <input
                  type="text"
                  value={coverKeyInput}
                  onChange={(e) => setCoverKeyInput(e.target.value)}
                  placeholder="mountains/prau/cover.jpg"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-emerald-500"
                />
              </div>

              {coverKeyInput.trim() && (
                <img
                  src={buildUploadUrl(coverKeyInput.trim()) ?? undefined}
                  alt="Preview cover"
                  className="h-36 w-full rounded-lg border border-slate-200 object-cover"
                />
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingMountain(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={coverSaving}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {coverSaving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}