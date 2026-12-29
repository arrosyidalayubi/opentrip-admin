import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../lib/api';
import { formatIdr } from '../lib/format';

export interface ExpeditionOption {
  id: string;
  title: string;
  slug?: string;
  mountain_name?: string | null;
  is_published?: number | boolean;
}

interface ScheduleRow {
  id: string;
  expedition_id: string;
  expedition_title?: string | null;
  expedition_slug?: string | null;
  mountain_name?: string | null;
  start_date: string;
  end_date: string;
  briefing_at?: string | null;
  registration_deadline?: string | null;
  price_idr: number;
  quota_total: number;
  quota_left: number;
  status: string;
  gear_stock_count?: number;
  active_bookings_count?: number;
}

interface ScheduleGearStockRow {
  schedule_id: string;
  gear_id: string;
  stock_total: number;
  stock_reserved: number;
  stock_available?: number;
  name: string;
  spec_label?: string | null;
  category?: string | null;
  package_price_idr?: number;
  pickup_point?: string | null;
  is_active?: number | boolean;
}

interface Props {
  isAdmin: boolean;
  expeditions: ExpeditionOption[];
  onUnauthorized: () => void;
}

const SCHEDULE_STATUSES = [
  { value: 'open', label: 'Open' },
  { value: 'full', label: 'Penuh' },
  { value: 'closed', label: 'Ditutup' },
  { value: 'completed', label: 'Selesai' },
  { value: 'cancelled', label: 'Dibatalkan' },
] as const;

const STATUS_BADGE: Record<string, string> = {
  open: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  full: 'bg-amber-50 text-amber-700 border-amber-200',
  closed: 'bg-slate-100 text-slate-700 border-slate-300',
  completed: 'bg-sky-50 text-sky-700 border-sky-200',
  cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
};

function extractList<T>(res: unknown, keys: string[]): T[] {
  if (Array.isArray(res)) return res as T[];
  if (res && typeof res === 'object') {
    const obj = res as Record<string, unknown>;
    for (const key of keys) {
      if (Array.isArray(obj[key])) return obj[key] as T[];
    }
  }
  return [];
}

function isUnauthorizedError(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && (err as { status?: number }).status === 401);
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallback;
}

function toDateInput(value?: string | null): string {
  return value ? value.slice(0, 10) : '';
}

function toLocalDatetimeInput(value?: string | null): string {
  if (!value) return '';
  const normalized = value.includes(' ') && !value.includes('T') ? value.replace(' ', 'T') : value;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toIsoOrNull(localValue: string): string | null {
  if (!localValue.trim()) return null;
  const date = new Date(localValue);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function formatDateId(value?: string | null): string {
  if (!value) return '-';
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatDateTimeId(value?: string | null): string {
  if (!value) return '-';
  const normalized = value.includes(' ') && !value.includes('T') ? value.replace(' ', 'T') : value;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SchedulesTab({ isAdmin, expeditions, onUnauthorized }: Props) {
  const [items, setItems] = useState<ScheduleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [expFilterInput, setExpFilterInput] = useState('');
  const [statusFilterInput, setStatusFilterInput] = useState('');
  const [monthFilterInput, setMonthFilterInput] = useState('');
  const [applied, setApplied] = useState({ expedition_id: '', status: '', month: '' });

  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);
  const [formTarget, setFormTarget] = useState<'new' | ScheduleRow | null>(null);
  const [stockTarget, setStockTarget] = useState<ScheduleRow | null>(null);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (applied.expedition_id) params.set('expedition_id', applied.expedition_id);
    if (applied.status) params.set('status', applied.status);
    if (applied.month) params.set('month', applied.month);
    const qs = params.toString();

    apiRequest<unknown>(`/admin/schedules${qs ? `?${qs}` : ''}`)
      .then((res) => {
        if (!active) return;
        setItems(extractList<ScheduleRow>(res, ['schedules', 'items', 'rows']));
      })
      .catch((err) => {
        if (!active) return;
        if (isUnauthorizedError(err)) {
          onUnauthorized();
          return;
        }
        setError(getErrorMessage(err, 'Gagal memuat daftar jadwal.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applied, refreshKey, onUnauthorized]);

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
    setApplied({
      expedition_id: expFilterInput,
      status: statusFilterInput,
      month: monthFilterInput,
    });
  }

  function handleReset() {
    setBanner(null);
    setExpFilterInput('');
    setStatusFilterInput('');
    setMonthFilterInput('');
    setLoading(true);
    setError(null);
    setApplied({ expedition_id: '', status: '', month: '' });
  }

  async function handleQuickStatus(row: ScheduleRow, nextStatus: string) {
    if (!isAdmin || nextStatus === row.status) return;
    setBanner(null);
    setError(null);
    setStatusBusyId(row.id);
    try {
      await apiRequest(`/admin/schedules/${encodeURIComponent(row.id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setBanner(`Status jadwal ${formatDateId(row.start_date)} diubah ke ${nextStatus}.`);
      reload();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized();
        return;
      }
      setError(getErrorMessage(err, 'Gagal mengubah status jadwal.'));
    } finally {
      setStatusBusyId(null);
    }
  }

  const expeditionNameById = new Map(expeditions.map((exp) => [exp.id, exp.title]));

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleFilterSubmit}
        className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4"
      >
        <div className="min-w-50 flex-1">
          <label className="mb-1 block text-xs font-medium text-slate-600">Ekspedisi</label>
          <select
            value={expFilterInput}
            onChange={(e) => setExpFilterInput(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Semua ekspedisi</option>
            {expeditions.map((exp) => (
              <option key={exp.id} value={exp.id}>
                {exp.title}
                {exp.is_published === false || exp.is_published === 0 ? ' [Draft]' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="w-40">
          <label className="mb-1 block text-xs font-medium text-slate-600">Status</label>
          <select
            value={statusFilterInput}
            onChange={(e) => setStatusFilterInput(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Semua status</option>
            {SCHEDULE_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="w-44">
          <label className="mb-1 block text-xs font-medium text-slate-600">Bulan</label>
          <input
            type="month"
            value={monthFilterInput}
            onChange={(e) => setMonthFilterInput(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={loading}
            className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            Terapkan
          </button>
          <button
            type="button"
            onClick={handleReset}
            disabled={loading}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={reload}
            disabled={loading}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Refresh
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setBanner(null);
                setFormTarget('new');
              }}
              className="rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700"
            >
              + Jadwal Baru
            </button>
          )}
        </div>
      </form>

      {banner && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {banner}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
            <tr>
              <th className="px-4 py-3">Ekspedisi</th>
              <th className="px-4 py-3">Tanggal Trip</th>
              <th className="px-4 py-3">Briefing / Deadline</th>
              <th className="px-4 py-3">Harga</th>
              <th className="px-4 py-3">Kuota</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  Memuat jadwal...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  Belum ada jadwal yang cocok sama filter.
                </td>
              </tr>
            ) : (
              items.map((row) => {
                const title =
                  row.expedition_title || expeditionNameById.get(row.expedition_id) || row.expedition_id;
                const badgeClass =
                  STATUS_BADGE[row.status] ?? 'bg-slate-100 text-slate-700 border-slate-300';
                const lowQuota = row.quota_left <= 3 && row.status === 'open';
                return (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{title}</div>
                      <div className="text-xs text-slate-500">
                        {row.mountain_name || '-'}
                        {typeof row.active_bookings_count === 'number'
                          ? ` • ${row.active_bookings_count} booking aktif`
                          : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-800">
                      <div>{formatDateId(row.start_date)}</div>
                      <div className="text-xs text-slate-500">s/d {formatDateId(row.end_date)}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>Briefing: {formatDateTimeId(row.briefing_at)}</div>
                      <div>Tutup: {formatDateTimeId(row.registration_deadline)}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-900">
                      {formatIdr(row.price_idr)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={lowQuota ? 'font-semibold text-amber-700' : 'text-slate-800'}>
                        {row.quota_left} / {row.quota_total}
                      </span>
                      <div className="text-xs text-slate-500">sisa / total</div>
                    </td>
                    <td className="px-4 py-3">
                      {isAdmin ? (
                        <select
                          value={row.status}
                          disabled={statusBusyId === row.id}
                          onChange={(e) => handleQuickStatus(row, e.target.value)}
                          className={`rounded-md border px-2 py-1 text-xs font-medium ${badgeClass}`}
                        >
                          {SCHEDULE_STATUSES.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeClass}`}>
                          {row.status}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex gap-2">
                        <button
                          type="button"
                          onClick={() => setStockTarget(row)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Stok Gear{typeof row.gear_stock_count === 'number' ? ` (${row.gear_stock_count})` : ''}
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setFormTarget(row)}
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {formTarget && (
        <ScheduleFormModal
          key={formTarget === 'new' ? 'new' : formTarget.id}
          schedule={formTarget === 'new' ? null : formTarget}
          expeditions={expeditions}
          onClose={() => setFormTarget(null)}
          onUnauthorized={onUnauthorized}
          onSaved={(message) => {
            setFormTarget(null);
            setBanner(message);
            reload();
          }}
        />
      )}

      {stockTarget && (
        <ScheduleGearStockModal
          key={stockTarget.id}
          schedule={stockTarget}
          isAdmin={isAdmin}
          expeditionLabel={
            stockTarget.expedition_title ||
            expeditionNameById.get(stockTarget.expedition_id) ||
            stockTarget.expedition_id
          }
          onClose={() => setStockTarget(null)}
          onUnauthorized={onUnauthorized}
          onUpdated={() => reload()}
        />
      )}
    </div>
  );
}

interface ScheduleFormModalProps {
  schedule: ScheduleRow | null;
  expeditions: ExpeditionOption[];
  onClose: () => void;
  onUnauthorized: () => void;
  onSaved: (message: string) => void;
}

function ScheduleFormModal({
  schedule,
  expeditions,
  onClose,
  onUnauthorized,
  onSaved,
}: ScheduleFormModalProps) {
  const isEdit = Boolean(schedule);
  const [expeditionId, setExpeditionId] = useState(schedule?.expedition_id ?? expeditions[0]?.id ?? '');
  const [startDate, setStartDate] = useState(toDateInput(schedule?.start_date));
  const [endDate, setEndDate] = useState(toDateInput(schedule?.end_date));
  const [briefingAt, setBriefingAt] = useState(toLocalDatetimeInput(schedule?.briefing_at));
  const [deadlineAt, setDeadlineAt] = useState(toLocalDatetimeInput(schedule?.registration_deadline));
  const [priceIdr, setPriceIdr] = useState(String(schedule?.price_idr ?? 0));
  const [quotaTotal, setQuotaTotal] = useState(String(schedule?.quota_total ?? 10));
  const [defaultGearStock, setDefaultGearStock] = useState('10');
  const [status, setStatus] = useState(schedule?.status ?? 'open');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (!isEdit && !expeditionId) {
      setError('Pilih ekspedisi dulu.');
      return;
    }
    if (!startDate || !endDate) {
      setError('Tanggal mulai dan selesai wajib diisi.');
      return;
    }
    if (endDate < startDate) {
      setError('Tanggal selesai nggak boleh lebih awal dari tanggal mulai.');
      return;
    }

    const parsedPrice = Number(priceIdr);
    const parsedQuota = Number(quotaTotal);
    const parsedGearStock = Number(defaultGearStock);

    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError('Harga harus angka 0 atau lebih.');
      return;
    }
    if (!Number.isInteger(parsedQuota) || parsedQuota < 1) {
      setError('Kuota total minimal 1.');
      return;
    }

    setSaving(true);
    try {
      if (isEdit && schedule) {
        await apiRequest(`/admin/schedules/${encodeURIComponent(schedule.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            start_date: startDate,
            end_date: endDate,
            briefing_at: toIsoOrNull(briefingAt),
            registration_deadline: toIsoOrNull(deadlineAt),
            price_idr: parsedPrice,
            quota_total: parsedQuota,
            status,
          }),
        });
        onSaved('Jadwal berhasil diperbarui.');
      } else {
        if (!Number.isInteger(parsedGearStock) || parsedGearStock < 0) {
          setError('Stok default gear harus angka bulat 0 atau lebih.');
          setSaving(false);
          return;
        }
        await apiRequest('/admin/schedules', {
          method: 'POST',
          body: JSON.stringify({
            expedition_id: expeditionId,
            start_date: startDate,
            end_date: endDate,
            briefing_at: toIsoOrNull(briefingAt),
            registration_deadline: toIsoOrNull(deadlineAt),
            price_idr: parsedPrice,
            quota_total: parsedQuota,
            default_gear_stock: parsedGearStock,
          }),
        });
        onSaved('Jadwal baru berhasil dibuat beserta stok gear awalnya.');
      }
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized();
        return;
      }
      setError(getErrorMessage(err, 'Gagal menyimpan jadwal.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-900">
            {isEdit ? 'Edit Jadwal' : 'Tambah Jadwal Baru'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
          >
            Tutup
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isEdit && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Ekspedisi</label>
              <select
                value={expeditionId}
                onChange={(e) => setExpeditionId(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                required
              >
                <option value="">-- Pilih ekspedisi --</option>
                {expeditions.map((exp) => (
                  <option key={exp.id} value={exp.id}>
                    {exp.title}
                    {exp.is_published === false || exp.is_published === 0 ? ' [Draft]' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Tanggal Mulai</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Tanggal Selesai</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Waktu Briefing</label>
              <input
                type="datetime-local"
                value={briefingAt}
                onChange={(e) => setBriefingAt(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Deadline Daftar</label>
              <input
                type="datetime-local"
                value={deadlineAt}
                onChange={(e) => setDeadlineAt(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Harga (IDR)</label>
              <input
                type="number"
                min={0}
                value={priceIdr}
                onChange={(e) => setPriceIdr(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Kuota Total</label>
              <input
                type="number"
                min={1}
                value={quotaTotal}
                onChange={(e) => setQuotaTotal(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
          </div>

          {!isEdit ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Stok Default Tiap Gear
              </label>
              <input
                type="number"
                min={0}
                value={defaultGearStock}
                onChange={(e) => setDefaultGearStock(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
              <p className="mt-1 text-xs text-slate-500">
                Stok awal otomatis diisikan ke gear aktif yang terhubung ke ekspedisi ini.
              </p>
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {SCHEDULE_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : isEdit ? 'Simpan Perubahan' : 'Buat Jadwal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ScheduleGearStockModalProps {
  schedule: ScheduleRow;
  expeditionLabel: string;
  isAdmin: boolean;
  onClose: () => void;
  onUnauthorized: () => void;
  onUpdated: () => void;
}

function ScheduleGearStockModal({
  schedule,
  expeditionLabel,
  isAdmin,
  onClose,
  onUnauthorized,
  onUpdated,
}: ScheduleGearStockModalProps) {
  const [rows, setRows] = useState<ScheduleGearStockRow[]>([]);
  const [draftTotals, setDraftTotals] = useState<Record<string, string>>({});
  const [refreshKey, setRefreshKey] = useState(0);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [savingGearId, setSavingGearId] = useState<string | null>(null);

  const currentKey = `${schedule.id}:${refreshKey}`;
  const loading = settledKey !== currentKey;

  useEffect(() => {
    let active = true;

    apiRequest<unknown>(`/admin/schedules/${encodeURIComponent(schedule.id)}/gear-stock`)
      .then((res) => {
        if (!active) return;
        const list = extractList<ScheduleGearStockRow>(res, ['gear_stock', 'items', 'gears', 'rows']);
        setRows(list);
        const initialDraft: Record<string, string> = {};
        for (const item of list) {
          initialDraft[item.gear_id] = String(item.stock_total);
        }
        setDraftTotals(initialDraft);
      })
      .catch((err) => {
        if (!active) return;
        if (isUnauthorizedError(err)) {
          onUnauthorized();
          return;
        }
        setError(getErrorMessage(err, 'Gagal memuat stok gear jadwal ini.'));
      })
      .finally(() => {
        if (active) setSettledKey(currentKey);
      });

    return () => {
      active = false;
    };
  }, [schedule.id, currentKey, onUnauthorized]);

  async function saveRow(item: ScheduleGearStockRow) {
    const nextVal = Number(draftTotals[item.gear_id] ?? item.stock_total);
    if (!Number.isInteger(nextVal) || nextVal < item.stock_reserved) {
      setError(`Stok ${item.name} minimal ${item.stock_reserved} sesuai jumlah yang udah dibooking.`);
      return;
    }

    setError(null);
    setSuccess(null);
    setSavingGearId(item.gear_id);
    try {
      await apiRequest('/admin/gear-stock', {
        method: 'PATCH',
        body: JSON.stringify({
          schedule_id: schedule.id,
          gear_id: item.gear_id,
          stock_total: nextVal,
        }),
      });
      setSuccess(`Stok ${item.name} disimpan jadi ${nextVal}.`);
      setRefreshKey((k) => k + 1);
      onUpdated();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized();
        return;
      }
      setError(getErrorMessage(err, `Gagal menyimpan stok ${item.name}.`));
    } finally {
      setSavingGearId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Stok Gear Jadwal</h3>
            <p className="text-sm text-slate-500">
              {expeditionLabel} • {formatDateId(schedule.start_date)} s/d {formatDateId(schedule.end_date)}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setSuccess(null);
                setRefreshKey((k) => k + 1);
              }}
              className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
            >
              Tutup
            </button>
          </div>
        </div>

        {success && (
          <div className="mb-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            {success}
          </div>
        )}
        {error && (
          <div className="mb-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-3 py-2.5">Gear</th>
                <th className="px-3 py-2.5">Pickup</th>
                <th className="px-3 py-2.5">Terpesan</th>
                <th className="px-3 py-2.5">Tersedia</th>
                <th className="px-3 py-2.5">Total Stok</th>
                {isAdmin && <th className="px-3 py-2.5 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="px-3 py-6 text-center text-slate-500">
                    Memuat stok gear...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="px-3 py-6 text-center text-slate-500">
                    Belum ada gear terpasang di jadwal ini.
                  </td>
                </tr>
              ) : (
                rows.map((item) => {
                  const available =
                    typeof item.stock_available === 'number'
                      ? item.stock_available
                      : Math.max(0, item.stock_total - item.stock_reserved);
                  return (
                    <tr key={item.gear_id}>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-slate-900">{item.name}</div>
                        <div className="text-xs text-slate-500">
                          {item.category || '-'} {item.spec_label ? `• ${item.spec_label}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600">
                        {item.pickup_point || '-'}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{item.stock_reserved}</td>
                      <td className="px-3 py-2.5 font-medium text-emerald-700">{available}</td>
                      <td className="px-3 py-2.5">
                        {isAdmin ? (
                          <input
                            type="number"
                            min={item.stock_reserved}
                            value={draftTotals[item.gear_id] ?? String(item.stock_total)}
                            onChange={(e) =>
                              setDraftTotals((prev) => ({
                                ...prev,
                                [item.gear_id]: e.target.value,
                              }))
                            }
                            className="w-20 rounded-md border border-slate-300 px-2 py-1 text-sm"
                          />
                        ) : (
                          item.stock_total
                        )}
                      </td>
                      {isAdmin && (
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            disabled={savingGearId === item.gear_id}
                            onClick={() => saveRow(item)}
                            className="rounded-md bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            {savingGearId === item.gear_id ? '...' : 'Simpan'}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}