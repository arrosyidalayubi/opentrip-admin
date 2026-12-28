import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, RefreshCw, Search, XCircle } from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api';
import { formatDate, formatDateTime, formatIdr } from '../lib/format';
import type { Booking, BookingStatus, Trip } from '../types';

interface BookingsViewProps {
  onUnauthorized: () => void;
}

const BOOKING_STYLE: Record<BookingStatus, string> = {
  pending: 'bg-amber-50 text-amber-700',
  paid: 'bg-emerald-50 text-emerald-700',
  cancelled: 'bg-red-50 text-red-700',
  expired: 'bg-slate-100 text-slate-600',
};

export function BookingsView({ onUnauthorized }: BookingsViewProps) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [tripFilter, setTripFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [queryTerm, setQueryTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    apiRequest<{ data: Trip[] }>('/admin/trips')
      .then((res) => {
        if (active) setTrips(res.data);
      })
      .catch(() => {
        // dropdown opsional, error utama ditangani fetch bookings
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (tripFilter) params.set('tripId', tripFilter);
    if (queryTerm) params.set('q', queryTerm);
    const qs = params.toString();

    apiRequest<{ data: Booking[] }>(`/admin/bookings${qs ? `?${qs}` : ''}`)
      .then((res) => {
        if (active) setBookings(res.data);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setError(err instanceof Error ? err.message : 'Gagal memuat data booking');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [statusFilter, tripFilter, queryTerm, refreshKey, onUnauthorized]);

  function triggerReload() {
    setLoading(true);
    setError(null);
    setRefreshKey((k) => k + 1);
  }

  async function updateStatus(booking: Booking, nextStatus: 'paid' | 'cancelled' | 'expired') {
    const label =
      nextStatus === 'paid'
        ? `Konfirmasi LUNAS untuk ${booking.booking_code}?`
        : `Ubah status ${booking.booking_code} menjadi ${nextStatus}? Kuota akan dikembalikan otomatis.`;

    if (!window.confirm(label)) return;

    setBusyId(booking.id);
    setError(null);
    try {
      await apiRequest(`/admin/bookings/${booking.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      triggerReload();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Gagal mengubah status booking');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Verifikasi Booking</h2>
          <p className="text-sm text-slate-500">
            Konfirmasi pembayaran atau batalkan pesanan (kuota trip kembali atomik)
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

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-4">
        <select
          value={statusFilter}
          onChange={(e) => {
            setLoading(true);
            setError(null);
            setStatusFilter(e.target.value);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
        >
          <option value="">Semua Status</option>
          <option value="pending">pending</option>
          <option value="paid">paid</option>
          <option value="cancelled">cancelled</option>
          <option value="expired">expired</option>
        </select>

        <select
          value={tripFilter}
          onChange={(e) => {
            setLoading(true);
            setError(null);
            setTripFilter(e.target.value);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
        >
          <option value="">Semua Trip</option>
          {trips.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const nextQuery = searchInput.trim();
            if (nextQuery === queryTerm) {
              triggerReload();
            } else {
              setLoading(true);
              setError(null);
              setQueryTerm(nextQuery);
            }
          }}
          className="flex gap-2 md:col-span-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari kode booking, nama, atau email..."
              className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Cari
          </button>
        </form>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-225 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-3">Kode &amp; Waktu</th>
                <th className="px-5 py-3">Pemesan</th>
                <th className="px-5 py-3">Trip</th>
                <th className="px-5 py-3 text-right">Total</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    Memuat booking...
                  </td>
                </tr>
              )}
              {!loading && bookings.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    Tidak ada booking yang cocok dengan filter.
                  </td>
                </tr>
              )}
              {!loading &&
                bookings.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <div className="font-mono text-xs font-semibold text-slate-900">
                        {b.booking_code}
                      </div>
                      <div className="text-xs text-slate-400">{formatDateTime(b.created_at)}</div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{b.user_name}</div>
                      <div className="text-xs text-slate-500">{b.user_email}</div>
                      {b.user_phone && (
                        <div className="text-xs text-slate-400">{b.user_phone}</div>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <div className="text-slate-800">{b.trip_title}</div>
                      <div className="text-xs text-slate-500">
                        {formatDate(b.start_date)} &middot; {b.seats} kursi
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-slate-900">
                      {formatIdr(b.total_price_idr)}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${BOOKING_STYLE[b.status]}`}
                      >
                        {b.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {b.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === b.id}
                              onClick={() => void updateStatus(b, 'paid')}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Lunas
                            </button>
                            <button
                              type="button"
                              disabled={busyId === b.id}
                              onClick={() => void updateStatus(b, 'expired')}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              Expired
                            </button>
                          </>
                        )}
                        {(b.status === 'pending' || b.status === 'paid') && (
                          <button
                            type="button"
                            disabled={busyId === b.id}
                            onClick={() => void updateStatus(b, 'cancelled')}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Batal
                          </button>
                        )}
                        {(b.status === 'cancelled' || b.status === 'expired') && (
                          <span className="text-xs text-slate-400">Selesai</span>
                        )}
                      </div>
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
