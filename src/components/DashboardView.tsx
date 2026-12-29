import { useEffect, useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api';
import { formatIdr } from '../lib/format';
import type { AdminOverview } from '../types';

interface DashboardViewProps {
  onGoBookings: () => void;
  onGoAudit: () => void;
  onUnauthorized: () => void;
}

const BOOKING_STATUS_META: Record<string, { label: string; style: string }> = {
  pending_payment: {
    label: 'Menunggu Pembayaran',
    style: 'bg-amber-50 text-amber-700',
  },
  confirmed: {
    label: 'Terkonfirmasi',
    style: 'bg-emerald-50 text-emerald-700',
  },
  active: {
    label: 'Sedang Berjalan',
    style: 'bg-sky-50 text-sky-700',
  },
  completed: {
    label: 'Selesai',
    style: 'bg-blue-50 text-blue-700',
  },
  cancelled: {
    label: 'Dibatalkan',
    style: 'bg-red-50 text-red-700',
  },
  expired: {
    label: 'Kedaluwarsa',
    style: 'bg-slate-100 text-slate-600',
  },
};

export function DashboardView({
  onGoBookings,
  onGoAudit,
  onUnauthorized,
}: DashboardViewProps) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    apiRequest<AdminOverview>('/admin/overview')
      .then((res) => {
        if (active) setOverview(res);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan admin');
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

  const bookingEntries = Object.entries(overview?.bookings_by_status ?? {});
  const revenueEntries = Object.entries(overview?.revenue?.by_order_type ?? {});
  const totalBookings = bookingEntries.reduce((acc, [, count]) => acc + count, 0);

  const cards = [
    {
      label: 'Ekspedisi Published',
      value: String(overview?.published_expeditions ?? 0),
      sub: 'Expedition aktif di katalog',
    },
    {
      label: 'Jadwal Dibuka',
      value: String(overview?.open_schedules ?? 0),
      sub: 'Status open & belum melewati deadline',
    },
    {
      label: 'Reschedule Pending',
      value: String(overview?.pending_reschedule_requests ?? 0),
      sub: `Total booking tercatat: ${totalBookings}`,
    },
    {
      label: `Omzet Lunas (${overview?.currency ?? 'IDR'})`,
      value: formatIdr(overview?.revenue?.gross_paid_idr ?? 0),
      sub: 'Akumulasi payment_orders berstatus paid',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Ringkasan</h2>
          <p className="text-sm text-slate-500">
            Data live dari <code>/api/v1/admin/overview</code>
          </p>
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

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h3 className="text-sm font-semibold text-slate-900">Booking per Status</h3>
            <button
              type="button"
              onClick={onGoBookings}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
            >
              Operasional &rarr;
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Jumlah</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && (
                  <tr>
                    <td colSpan={2} className="px-5 py-8 text-center text-slate-500">
                      Memuat ringkasan...
                    </td>
                  </tr>
                )}
                {!loading && bookingEntries.length === 0 && (
                  <tr>
                    <td colSpan={2} className="px-5 py-8 text-center text-slate-500">
                      Belum ada booking di database.
                    </td>
                  </tr>
                )}
                {!loading &&
                  bookingEntries.map(([status, count]) => {
                    const meta = BOOKING_STATUS_META[status] ?? {
                      label: status,
                      style: 'bg-slate-100 text-slate-700',
                    };
                    return (
                      <tr key={status} className="hover:bg-slate-50">
                        <td className="px-5 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.style}`}
                          >
                            {meta.label}
                          </span>
                          <span className="ml-2 font-mono text-xs text-slate-400">
                            {status}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right font-semibold text-slate-900">
                          {count}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Pendapatan per Jenis Order
            </h3>
            <button
              type="button"
              onClick={onGoAudit}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
            >
              Audit Log &rarr;
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3">Jenis Order</th>
                  <th className="px-5 py-3 text-right">Transaksi</th>
                  <th className="px-5 py-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && (
                  <tr>
                    <td colSpan={3} className="px-5 py-8 text-center text-slate-500">
                      Memuat pendapatan...
                    </td>
                  </tr>
                )}
                {!loading && revenueEntries.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-5 py-8 text-center text-slate-500">
                      Belum ada transaksi paid di <code>payment_orders</code>.
                    </td>
                  </tr>
                )}
                {!loading &&
                  revenueEntries.map(([orderType, info]) => (
                    <tr key={orderType} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-800">
                        {orderType}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-700">
                        {info.tx_count}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold text-slate-900">
                        {formatIdr(info.total_idr)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}