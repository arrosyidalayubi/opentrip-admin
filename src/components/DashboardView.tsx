import { useEffect, useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api';
import { formatDate, formatIdr } from '../lib/format';
import type { AdminStats, Booking } from '../types';

interface DashboardViewProps {
  onGoBookings: () => void;
  onUnauthorized: () => void;
}

export function DashboardView({ onGoBookings, onUnauthorized }: DashboardViewProps) {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [pendingList, setPendingList] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    Promise.all([
      apiRequest<{ data: AdminStats }>('/admin/stats'),
      apiRequest<{ data: Booking[] }>('/admin/bookings?status=pending'),
    ])
      .then(([statsRes, pendingRes]) => {
        if (!active) return;
        setStats(statsRes.data);
        setPendingList(pendingRes.data.slice(0, 5));
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan');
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

  const cards = [
    {
      label: 'Total Trip / Open',
      value: `${stats?.trips?.total_trips ?? 0} / ${stats?.trips?.open_trips ?? 0}`,
      sub: 'Trip terdaftar & aktif',
    },
    {
      label: 'Kursi Terpesan',
      value: String(stats?.trips?.total_seats_booked ?? 0),
      sub: 'Total kursi aktif',
    },
    {
      label: 'Menunggu Verifikasi',
      value: String(stats?.bookings?.pending_bookings ?? 0),
      sub: `Booking lunas: ${stats?.bookings?.paid_bookings ?? 0}`,
    },
    {
      label: 'Omzet Lunas (Paid)',
      value: formatIdr(stats?.bookings?.revenue_paid_idr ?? 0),
      sub: 'Akumulasi status paid',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Ringkasan</h2>
          <p className="text-sm text-slate-500">Pantau performa paket trip dan antrean pembayaran</p>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Muat ulang
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
              {card.label}
            </p>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {loading ? '...' : card.value}
            </p>
            <p className="mt-1 text-xs text-slate-500">{card.sub}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h3 className="text-sm font-semibold text-slate-900">Booking Pending Terbaru</h3>
          <button
            type="button"
            onClick={onGoBookings}
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
          >
            Lihat semua &rarr;
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-160 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-3">Kode</th>
                <th className="px-5 py-3">Pemesan</th>
                <th className="px-5 py-3">Trip</th>
                <th className="px-5 py-3">Kursi</th>
                <th className="px-5 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading && pendingList.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                    Tidak ada booking pending saat ini.
                  </td>
                </tr>
              )}
              {pendingList.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-800">
                    {b.booking_code}
                  </td>
                  <td className="px-5 py-3">
                    <div className="font-medium text-slate-900">{b.user_name}</div>
                    <div className="text-xs text-slate-500">{b.user_email}</div>
                  </td>
                  <td className="px-5 py-3">
                    <div className="text-slate-800">{b.trip_title}</div>
                    <div className="text-xs text-slate-500">{formatDate(b.start_date)}</div>
                  </td>
                  <td className="px-5 py-3 text-slate-700">{b.seats}</td>
                  <td className="px-5 py-3 text-right font-semibold text-slate-900">
                    {formatIdr(b.total_price_idr)}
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
