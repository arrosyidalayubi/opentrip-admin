import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Database,
  Mountain,
  Plus,
  Wrench,
} from 'lucide-react';
import { ApiError, apiRequest, formatApiError } from '../lib/api';
import { formatIdr } from '../lib/format';
import type {
  CreateSchedulePayload,
  CreateScheduleResponse,
  ExpeditionItem,
  MountainItem,
  PaginatedResponse,
  ScheduleStatus,
  UpdateGearStockPayload,
  UserRole,
} from '../types';
import { ExpeditionsTab } from './ExpeditionsTab';
import { MountainsTab } from './MountainsTab';

interface TripsViewProps {
  role: UserRole;
  onUnauthorized: () => void;
}

type SubTab = 'mountains' | 'expeditions' | 'schedules';

const SCHEDULE_STATUS_OPTIONS: ScheduleStatus[] = [
  'open',
  'full',
  'closed',
  'completed',
  'cancelled',
];

function toIsoFromLocal(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Format tanggal atau waktu tidak valid.');
  }
  return date.toISOString();
}

export function TripsView({ role, onUnauthorized }: TripsViewProps) {
  const isAdmin = role === 'admin';
  const [subTab, setSubTab] = useState<SubTab>(isAdmin ? 'expeditions' : 'expeditions');

  // Shared mountains list (dipakai tab Gunung + filter & editor Ekspedisi)
  const [mountains, setMountains] = useState<MountainItem[]>([]);
  const [mountainsLoading, setMountainsLoading] = useState(isAdmin);
  const [mountainsError, setMountainsError] = useState<string | null>(null);
  const [mountainsRefreshKey, setMountainsRefreshKey] = useState(0);

  // Dropdown ekspedisi (termasuk draft) untuk form buka jadwal baru
  const [scheduleExpeditions, setScheduleExpeditions] = useState<ExpeditionItem[]>([]);

  // Create schedule form
  const [expId, setExpId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [briefingAt, setBriefingAt] = useState('');
  const [regDeadline, setRegDeadline] = useState('');
  const [priceIdr, setPriceIdr] = useState('350000');
  const [quotaTotal, setQuotaTotal] = useState('15');
  const [defaultGearStock, setDefaultGearStock] = useState('15');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<CreateScheduleResponse | null>(null);

  // Update schedule status
  const [statusScheduleId, setStatusScheduleId] = useState('');
  const [nextScheduleStatus, setNextScheduleStatus] = useState<ScheduleStatus>('open');
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);

  // Update gear stock
  const [gearScheduleId, setGearScheduleId] = useState('');
  const [gearId, setGearId] = useState('');
  const [gearStockTotal, setGearStockTotal] = useState('15');
  const [gearBusy, setGearBusy] = useState(false);
  const [gearError, setGearError] = useState<string | null>(null);
  const [gearSuccess, setGearSuccess] = useState<string | null>(null);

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
    if (!isAdmin || subTab !== 'schedules') return;
    let active = true;
    apiRequest<PaginatedResponse<ExpeditionItem>>('/admin/expeditions?limit=100')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res.items) ? res.items : [];
        setScheduleExpeditions(list);
        if (list.length > 0) setExpId((prev) => prev || list[0].id);
      })
      .catch((err: unknown) => {
        if (active && err instanceof ApiError && err.status === 401) {
          onUnauthorized();
        }
      });

    return () => {
      active = false;
    };
  }, [isAdmin, subTab, onUnauthorized]);

  async function handleCreateSchedule(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreateError(null);
    setCreateSuccess(null);

    const priceNum = Number(priceIdr);
    const quotaNum = Number(quotaTotal);
    const gearNum = Number(defaultGearStock);

    if (!expId.trim()) {
      setCreateError('Pilih ekspedisi terlebih dulu.');
      return;
    }
    if (endDate < startDate) {
      setCreateError('Tanggal selesai nggak boleh lebih awal dari tanggal mulai.');
      return;
    }
    if (!Number.isInteger(priceNum) || priceNum < 0) {
      setCreateError('Harga wajib bilangan bulat 0 atau lebih.');
      return;
    }
    if (!Number.isInteger(quotaNum) || quotaNum < 1 || quotaNum > 200) {
      setCreateError('Kuota wajib bilangan bulat 1–200.');
      return;
    }
    if (!Number.isInteger(gearNum) || gearNum < 0 || gearNum > 500) {
      setCreateError('Stok gear default wajib bilangan bulat 0–500.');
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
      setGearScheduleId(res.schedule_id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setCreateError(formatApiError(err, 'Gagal membuat jadwal'));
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
        { method: 'PATCH', body: JSON.stringify({ status: nextScheduleStatus }) }
      );
      setStatusSuccess(`Status jadwal ${res.schedule_id} diubah ke "${res.status}".`);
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

  async function handleUpdateGearStock(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setGearError(null);
    setGearSuccess(null);
    const stockNum = Number(gearStockTotal);
    if (!gearScheduleId.trim() || !gearId.trim()) {
      setGearError('ID jadwal dan ID gear wajib diisi.');
      return;
    }
    if (!Number.isInteger(stockNum) || stockNum < 0 || stockNum > 1000) {
      setGearError('Stok total wajib bilangan bulat 0–1000.');
      return;
    }
    const payload: UpdateGearStockPayload = {
      schedule_id: gearScheduleId.trim(),
      gear_id: gearId.trim(),
      stock_total: stockNum,
    };
    setGearBusy(true);
    try {
      await apiRequest('/admin/gear-stock', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setGearSuccess(
        `Stok ${payload.gear_id} pada jadwal ${payload.schedule_id} diubah ke ${payload.stock_total}.`
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setGearError(formatApiError(err, 'Gagal memperbarui stok gear'));
    } finally {
      setGearBusy(false);
    }
  }

  function refreshMountains() {
    setMountainsLoading(true);
    setMountainsError(null);
    setMountainsRefreshKey((k) => k + 1);
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Ekspedisi &amp; Jadwal</h2>
        <p className="text-sm text-slate-500">
          Kelola data gunung, paket ekspedisi, jadwal keberangkatan, dan status jalur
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
          Ekspedisi
        </button>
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
            Jadwal &amp; Gear
          </button>
        )}
      </div>

      {subTab === 'mountains' && isAdmin && (
        <MountainsTab
          mountains={mountains}
          loading={mountainsLoading}
          error={mountainsError}
          onRefresh={refreshMountains}
          onUnauthorized={onUnauthorized}
        />
      )}

      {subTab === 'expeditions' && (
        <ExpeditionsTab
          role={role}
          mountains={mountains}
          onOpenSchedules={
            isAdmin
              ? (id) => {
                  setExpId(id);
                  setSubTab('schedules');
                }
              : undefined
          }
          onUnauthorized={onUnauthorized}
        />
      )}

      {subTab === 'schedules' && isAdmin && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <form
            onSubmit={handleCreateSchedule}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-2"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">Buka Jadwal Baru</h3>
              <p className="text-xs text-slate-500">
                Stok gear aktif ekspedisi bakal otomatis dibuat saat jadwal dibuka.
              </p>
            </div>

            {createError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            {createSuccess && (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <div className="font-semibold">
                    Jadwal dibuat: <span className="font-mono">{createSuccess.schedule_id}</span>
                  </div>
                  <div>
                    Kuota: {createSuccess.quota_left}/{createSuccess.quota_total} · Gear diinisialisasi: {createSuccess.initialized_gear_count} item
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Pilih Ekspedisi
                </label>
                <select
                  value={scheduleExpeditions.some((o) => o.id === expId) ? expId : ''}
                  onChange={(e) => setExpId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                >
                  <option value="">-- pilih ekspedisi --</option>
                  {scheduleExpeditions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.title} {opt.is_published ? '' : '(Draft)'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tanggal Mulai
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
                  Tanggal Selesai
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
                  Waktu Briefing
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
                  Batas Registrasi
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
                  Harga per Peserta (IDR)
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
                  Kuota Total (1–200)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={200}
                  value={quotaTotal}
                  onChange={(e) => setQuotaTotal(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Stok Gear Default (0–500)
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  max={500}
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

          <div className="space-y-5">
            <form
              onSubmit={handleUpdateScheduleStatus}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <h3 className="text-base font-bold text-slate-900">Ubah Status Jadwal</h3>
              {statusError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {statusError}
                </div>
              )}
              {statusSuccess && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  {statusSuccess}
                </div>
              )}
              <input
                type="text"
                required
                value={statusScheduleId}
                onChange={(e) => setStatusScheduleId(e.target.value)}
                placeholder="ID jadwal (sch_...)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-emerald-500"
              />
              <select
                value={nextScheduleStatus}
                onChange={(e) => setNextScheduleStatus(e.target.value as ScheduleStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
              >
                {SCHEDULE_STATUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={statusBusy || !statusScheduleId.trim()}
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {statusBusy ? 'Menyimpan...' : 'Simpan Status'}
              </button>
            </form>

            <form
              onSubmit={handleUpdateGearStock}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <h3 className="flex items-center gap-1.5 text-base font-bold text-slate-900">
                <Wrench className="h-4 w-4 text-slate-500" />
                Update Stok Gear
              </h3>
              {gearError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {gearError}
                </div>
              )}
              {gearSuccess && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  {gearSuccess}
                </div>
              )}
              <input
                type="text"
                required
                value={gearScheduleId}
                onChange={(e) => setGearScheduleId(e.target.value)}
                placeholder="ID jadwal (sch_...)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-emerald-500"
              />
              <input
                type="text"
                required
                value={gearId}
                onChange={(e) => setGearId(e.target.value)}
                placeholder="ID gear (gear_...)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-emerald-500"
              />
              <input
                type="number"
                required
                min={0}
                max={1000}
                value={gearStockTotal}
                onChange={(e) => setGearStockTotal(e.target.value)}
                placeholder="Total stok"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={gearBusy || !gearScheduleId.trim() || !gearId.trim()}
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {gearBusy ? 'Menyimpan...' : 'Simpan Stok Gear'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}