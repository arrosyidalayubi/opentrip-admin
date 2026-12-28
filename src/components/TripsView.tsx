import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Ban, Pencil, Plus, RefreshCw, X } from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api';
import { formatDate, formatIdr, slugify } from '../lib/format';
import type { Trip, TripStatus } from '../types';

interface TripsViewProps {
  onUnauthorized: () => void;
}

const STATUS_STYLE: Record<TripStatus, string> = {
  draft: 'bg-slate-100 text-slate-700',
  open: 'bg-emerald-50 text-emerald-700',
  full: 'bg-amber-50 text-amber-700',
  completed: 'bg-blue-50 text-blue-700',
  cancelled: 'bg-red-50 text-red-700',
};

interface TripFormState {
  title: string;
  slug: string;
  destination: string;
  meetingPoint: string;
  startDate: string;
  endDate: string;
  priceIdr: string;
  quotaTotal: string;
  status: TripStatus;
}

const EMPTY_FORM: TripFormState = {
  title: '',
  slug: '',
  destination: '',
  meetingPoint: '',
  startDate: '',
  endDate: '',
  priceIdr: '350000',
  quotaTotal: '15',
  status: 'open',
};

export function TripsView({ onUnauthorized }: TripsViewProps) {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [form, setForm] = useState<TripFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;

    apiRequest<{ data: Trip[] }>('/admin/trips')
      .then((res) => {
        if (active) setTrips(res.data);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setError(err instanceof Error ? err.message : 'Gagal memuat daftar trip');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshKey, onUnauthorized]);

  function triggerReload() {
    setLoading(true);
    setError(null);
    setRefreshKey((k) => k + 1);
  }

  function openCreate() {
    setEditingTrip(null);
    setSlugTouched(false);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(trip: Trip) {
    setEditingTrip(trip);
    setSlugTouched(true);
    setForm({
      title: trip.title,
      slug: trip.slug,
      destination: trip.destination,
      meetingPoint: trip.meeting_point ?? '',
      startDate: trip.start_date,
      endDate: trip.end_date,
      priceIdr: String(trip.price_idr),
      quotaTotal: String(trip.quota_total),
      status: trip.status,
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);

    const priceNum = Number(form.priceIdr);
    const quotaNum = Number(form.quotaTotal);
    if (!Number.isInteger(priceNum) || priceNum < 0) {
      setFormError('Harga harus berupa bilangan bulat >= 0.');
      return;
    }
    if (!Number.isInteger(quotaNum) || quotaNum < 1 || quotaNum > 500) {
      setFormError('Kuota harus antara 1 sampai 500.');
      return;
    }
    if (form.endDate < form.startDate) {
      setFormError('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
      return;
    }

    setSaving(true);
    try {
      if (editingTrip) {
        await apiRequest(`/admin/trips/${editingTrip.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: form.title.trim(),
            destination: form.destination.trim(),
            meetingPoint: form.meetingPoint.trim() || null,
            startDate: form.startDate,
            endDate: form.endDate,
            priceIdr: priceNum,
            quotaTotal: quotaNum,
            status: form.status,
          }),
        });
      } else {
        await apiRequest('/trips', {
          method: 'POST',
          body: JSON.stringify({
            title: form.title.trim(),
            slug: form.slug.trim(),
            destination: form.destination.trim(),
            meetingPoint: form.meetingPoint.trim() || undefined,
            startDate: form.startDate,
            endDate: form.endDate,
            priceIdr: priceNum,
            quotaTotal: quotaNum,
          }),
        });
      }

      setModalOpen(false);
      triggerReload();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      if (err instanceof ApiError && err.details) {
        const firstField = Object.entries(err.details)[0];
        const msg = firstField?.[1]?.[0]
          ? `${err.message}: ${firstField[0]} — ${firstField[1][0]}`
          : err.message;
        setFormError(msg);
      } else {
        setFormError(err instanceof Error ? err.message : 'Gagal menyimpan trip');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleCancelTrip(trip: Trip) {
    if (!window.confirm(`Nonaktifkan trip "${trip.title}" (status menjadi cancelled)?`)) {
      return;
    }
    try {
      await apiRequest(`/admin/trips/${trip.id}`, { method: 'DELETE' });
      triggerReload();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Gagal membatalkan trip');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Manajemen Trip</h2>
          <p className="text-sm text-slate-500">Tambah, ubah harga/kuota, atau nonaktifkan paket</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={triggerReload}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Trip Baru
          </button>
        </div>
      </div>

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
                <th className="px-5 py-3">Trip &amp; Destinasi</th>
                <th className="px-5 py-3">Jadwal</th>
                <th className="px-5 py-3 text-right">Harga</th>
                <th className="px-5 py-3">Kuota</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    Memuat data trip...
                  </td>
                </tr>
              )}
              {!loading && trips.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    Belum ada trip. Klik &ldquo;Trip Baru&rdquo; untuk membuat paket pertama.
                  </td>
                </tr>
              )}
              {!loading &&
                trips.map((trip) => (
                  <tr key={trip.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-slate-900">{trip.title}</div>
                      <div className="text-xs text-slate-500">
                        {trip.destination} &middot; <span className="font-mono">{trip.slug}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-700">
                      <div>{formatDate(trip.start_date)}</div>
                      <div className="text-slate-400">s/d {formatDate(trip.end_date)}</div>
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-slate-900">
                      {formatIdr(trip.price_idr)}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-700">
                      <span className="font-semibold text-slate-900">{trip.quota_booked}</span> /{' '}
                      {trip.quota_total}
                      <div className="text-slate-400">Sisa {trip.quota_left}</div>
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[trip.status]}`}
                      >
                        {trip.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(trip)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        {trip.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => void handleCancelTrip(trip)}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Nonaktif
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingTrip ? 'Edit Trip' : 'Tambah Trip Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Judul Trip</label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={form.title}
                  onChange={(e) => {
                    const nextTitle = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      title: nextTitle,
                      slug: !editingTrip && !slugTouched ? slugify(nextTitle) : prev.slug,
                    }));
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  placeholder="Open Trip Gunung Prau 2H1M"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Slug (huruf kecil, angka, -)
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingTrip)}
                    pattern="^[a-z0-9-]+$"
                    value={form.slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setForm((prev) => ({ ...prev, slug: e.target.value }));
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-emerald-500 disabled:bg-slate-100 disabled:text-slate-500"
                    placeholder="prau-2h1m-feb-2027"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Destinasi
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={form.destination}
                    onChange={(e) => setForm((prev) => ({ ...prev, destination: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                    placeholder="Wonosobo, Jawa Tengah"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Meeting Point (opsional)
                </label>
                <input
                  type="text"
                  value={form.meetingPoint}
                  onChange={(e) => setForm((prev) => ({ ...prev, meetingPoint: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  placeholder="Plaza Semanggi / Stasiun Gambir"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Tanggal Mulai
                  </label>
                  <input
                    type="date"
                    required
                    value={form.startDate}
                    onChange={(e) => setForm((prev) => ({ ...prev, startDate: e.target.value }))}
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
                    value={form.endDate}
                    onChange={(e) => setForm((prev) => ({ ...prev, endDate: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Harga per Orang (IDR)
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step={1000}
                    value={form.priceIdr}
                    onChange={(e) => setForm((prev) => ({ ...prev, priceIdr: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Kuota Total{' '}
                    {editingTrip && (
                      <span className="font-normal text-slate-400">
                        (terpesan: {editingTrip.quota_booked})
                      </span>
                    )}
                  </label>
                  <input
                    type="number"
                    required
                    min={editingTrip ? Math.max(1, editingTrip.quota_booked) : 1}
                    max={500}
                    value={form.quotaTotal}
                    onChange={(e) => setForm((prev) => ({ ...prev, quotaTotal: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {editingTrip && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, status: e.target.value as TripStatus }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  >
                    <option value="draft">draft</option>
                    <option value="open">open</option>
                    <option value="full">full</option>
                    <option value="completed">completed</option>
                    <option value="cancelled">cancelled</option>
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : editingTrip ? 'Simpan Perubahan' : 'Buat Trip'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
