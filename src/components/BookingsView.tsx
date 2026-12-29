import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Battery,
  CheckCircle2,
  ExternalLink,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  Ticket,
  XCircle,
} from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api';
import { formatDate, formatDateTime, formatIdr } from '../lib/format';
import type { RescheduleRequest, SosEvent, SosStatus, UserRole } from '../types';

interface BookingsViewProps {
  role: UserRole;
  onUnauthorized: () => void;
}

type SubTab = 'reschedule' | 'sos' | 'manifest';

const RESCHEDULE_STYLE: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-700',
  approved: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-red-50 text-red-700',
  cancelled: 'bg-slate-100 text-slate-600',
};

const SOS_STYLE: Record<string, string> = {
  active: 'bg-red-100 text-red-800',
  acknowledged: 'bg-amber-50 text-amber-800',
  resolved: 'bg-emerald-50 text-emerald-700',
  cancelled_by_user: 'bg-slate-100 text-slate-600',
};

function formatApiError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  return err instanceof Error ? err.message : fallback;
}

export function BookingsView({ role, onUnauthorized }: BookingsViewProps) {
  const isAdmin = role === 'admin';
  const [subTab, setSubTab] = useState<SubTab>(isAdmin ? 'reschedule' : 'sos');

  // Reschedule state
  const [reschedules, setReschedules] = useState<RescheduleRequest[]>([]);
  const [resStatusFilter, setResStatusFilter] = useState('');
  const [resLoading, setResLoading] = useState(isAdmin);
  const [resError, setResError] = useState<string | null>(null);
  const [resBusyId, setResBusyId] = useState<string | null>(null);
  const [resRefreshKey, setResRefreshKey] = useState(0);

  // SOS state
  const [sosEvents, setSosEvents] = useState<SosEvent[]>([]);
  const [sosStatusFilter, setSosStatusFilter] = useState('');
  const [sosLoading, setSosLoading] = useState(true);
  const [sosError, setSosError] = useState<string | null>(null);
  const [sosBusyId, setSosBusyId] = useState<string | null>(null);
  const [sosRefreshKey, setSosRefreshKey] = useState(0);

  // Manifest state
  const [scheduleId, setScheduleId] = useState('');
  const [includePii, setIncludePii] = useState(false);
  const [manifestData, setManifestData] = useState<unknown>(null);
  const [manifestEndpoint, setManifestEndpoint] = useState<string | null>(null);
  const [manifestLoading, setManifestLoading] = useState(false);
  const [manifestError, setManifestError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;

    const params = new URLSearchParams({ limit: '50' });
    if (resStatusFilter) params.set('status', resStatusFilter);

    apiRequest<RescheduleRequest[]>(`/admin/reschedule-requests?${params.toString()}`)
      .then((res) => {
        if (active) setReschedules(Array.isArray(res) ? res : []);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setResError(formatApiError(err, 'Gagal memuat permintaan reschedule'));
      })
      .finally(() => {
        if (active) setResLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isAdmin, resStatusFilter, resRefreshKey, onUnauthorized]);

  useEffect(() => {
    let active = true;

    const params = new URLSearchParams();
    if (sosStatusFilter) params.set('status', sosStatusFilter);
    const qs = params.toString();

    apiRequest<SosEvent[]>(`/admin/sos${qs ? `?${qs}` : ''}`)
      .then((res) => {
        if (active) setSosEvents(Array.isArray(res) ? res : []);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setSosError(formatApiError(err, 'Gagal memuat kejadian SOS'));
      })
      .finally(() => {
        if (active) setSosLoading(false);
      });

    return () => {
      active = false;
    };
  }, [sosStatusFilter, sosRefreshKey, onUnauthorized]);

  async function decideReschedule(item: RescheduleRequest, action: 'approve' | 'reject') {
    const prompt =
      action === 'approve'
        ? `Setujui reschedule ${item.booking_code} (${formatDate(item.from_start_date)} -> ${formatDate(item.to_start_date)})?`
        : `Tolak permintaan reschedule ${item.booking_code}?`;
    if (!window.confirm(prompt)) return;

    setResBusyId(item.id);
    setResError(null);
    try {
      await apiRequest(`/admin/reschedule-requests/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      setResLoading(true);
      setResRefreshKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setResError(formatApiError(err, 'Gagal memproses reschedule'));
    } finally {
      setResBusyId(null);
    }
  }

  async function updateSosStatus(ev: SosEvent, nextStatus: Exclude<SosStatus, 'active' | 'cancelled_by_user'>) {
    const label =
      nextStatus === 'acknowledged'
        ? `Tandai SOS ${ev.booking_code ?? ev.id} sudah ditangani (acknowledged)?`
        : `Tandai SOS ${ev.booking_code ?? ev.id} selesai (resolved)?`;
    if (!window.confirm(label)) return;

    setSosBusyId(ev.id);
    setSosError(null);
    try {
      await apiRequest(`/admin/sos/${encodeURIComponent(ev.id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setSosLoading(true);
      setSosRefreshKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setSosError(formatApiError(err, 'Gagal memperbarui status SOS'));
    } finally {
      setSosBusyId(null);
    }
  }

  async function handleManifestSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const id = scheduleId.trim();
    if (!id) return;

    const endpoint = `/admin/schedules/${encodeURIComponent(id)}/manifest?include_pii=${includePii ? 'true' : 'false'}`;
    setManifestEndpoint(endpoint);
    setManifestLoading(true);
    setManifestError(null);
    setManifestData(null);

    try {
      const data = await apiRequest<unknown>(endpoint);
      setManifestData(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setManifestError(formatApiError(err, 'Gagal memuat manifest jadwal'));
    } finally {
      setManifestLoading(false);
    }
  }

  const activeSosCount = sosEvents.filter((s) => s.status === 'active').length;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Operasional &amp; Booking</h2>
        <p className="text-sm text-slate-500">
          Kelola reschedule booking, pantau insiden SOS real-time, dan cek manifest per jadwal.
          <span className="ml-1 text-slate-400">
            (Verifikasi pembayaran manual global membutuhkan endpoint baru{' '}
            <code>GET /admin/bookings</code> di backend.)
          </span>
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {isAdmin && (
          <button
            type="button"
            onClick={() => setSubTab('reschedule')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              subTab === 'reschedule'
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Ticket className="h-4 w-4" />
            Reschedule ({reschedules.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => setSubTab('sos')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
            subTab === 'sos'
              ? 'bg-red-600 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ShieldAlert className="h-4 w-4" />
          SOS ({activeSosCount > 0 ? `${activeSosCount} aktif` : sosEvents.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('manifest')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
            subTab === 'manifest'
              ? 'bg-emerald-600 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Search className="h-4 w-4" />
          Manifest Jadwal
        </button>
      </div>

      {/* TAB: RESCHEDULE */}
      {subTab === 'reschedule' && isAdmin && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={resStatusFilter}
              onChange={(e) => {
                setResLoading(true);
                setResError(null);
                setResStatusFilter(e.target.value);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
            >
              <option value="">Semua Status</option>
              <option value="pending">pending</option>
              <option value="approved">approved</option>
              <option value="rejected">rejected</option>
              <option value="cancelled">cancelled</option>
            </select>
            <button
              type="button"
              disabled={resLoading}
              onClick={() => {
                setResLoading(true);
                setResError(null);
                setResRefreshKey((k) => k + 1);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${resLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {resError && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{resError}</span>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full min-w-225 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                  <tr>
                    <th className="px-5 py-3">Kode &amp; Waktu</th>
                    <th className="px-5 py-3">Pemesan</th>
                    <th className="px-5 py-3">Perubahan Jadwal</th>
                    <th className="px-5 py-3 text-right">Selisih Harga</th>
                    <th className="px-5 py-3">Alasan</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {resLoading && (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                        Memuat permintaan reschedule...
                      </td>
                    </tr>
                  )}
                  {!resLoading && reschedules.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                        Tidak ada permintaan reschedule.
                      </td>
                    </tr>
                  )}
                  {!resLoading &&
                    reschedules.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3">
                          <div className="font-mono text-xs font-semibold text-slate-900">
                            {item.booking_code}
                          </div>
                          <div className="text-xs text-slate-400">
                            {formatDateTime(item.created_at)}
                          </div>
                        </td>
                        <td className="px-5 py-3 font-medium text-slate-800">
                          {item.user_name}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-700">
                          <div>{formatDate(item.from_start_date)} &rarr; {formatDate(item.to_start_date)}</div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {item.from_schedule_id} &rarr; {item.to_schedule_id}
                          </div>
                        </td>
                        <td className="px-5 py-3 text-right font-semibold text-slate-900">
                          {item.price_diff_idr === 0
                            ? 'Rp0'
                            : formatIdr(item.price_diff_idr)}
                        </td>
                        <td className="max-w-52 px-5 py-3 text-xs text-slate-600">
                          {item.reason ?? '-'}
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              RESCHEDULE_STYLE[item.status] ?? 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          {item.status === 'pending' ? (
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                disabled={resBusyId === item.id}
                                onClick={() => void decideReschedule(item, 'approve')}
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Setujui
                              </button>
                              <button
                                type="button"
                                disabled={resBusyId === item.id}
                                onClick={() => void decideReschedule(item, 'reject')}
                                className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Tolak
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Diproses</span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: SOS */}
      {subTab === 'sos' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={sosStatusFilter}
              onChange={(e) => {
                setSosLoading(true);
                setSosError(null);
                setSosStatusFilter(e.target.value);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
            >
              <option value="">Semua Status SOS</option>
              <option value="active">active</option>
              <option value="acknowledged">acknowledged</option>
              <option value="resolved">resolved</option>
              <option value="cancelled_by_user">cancelled_by_user</option>
            </select>
            <button
              type="button"
              disabled={sosLoading}
              onClick={() => {
                setSosLoading(true);
                setSosError(null);
                setSosRefreshKey((k) => k + 1);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${sosLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {sosError && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{sosError}</span>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full min-w-225 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                  <tr>
                    <th className="px-5 py-3">Diterima &amp; Status</th>
                    <th className="px-5 py-3">Pendaki &amp; Ekspedisi</th>
                    <th className="px-5 py-3">Koordinat &amp; Telemetri</th>
                    <th className="px-5 py-3">Catatan</th>
                    <th className="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sosLoading && (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                        Memuat kejadian SOS...
                      </td>
                    </tr>
                  )}
                  {!sosLoading && sosEvents.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                        Tidak ada kejadian SOS.
                      </td>
                    </tr>
                  )}
                  {!sosLoading &&
                    sosEvents.map((ev) => {
                      const hasCoords = ev.latitude !== null && ev.longitude !== null;
                      const mapsUrl = hasCoords
                        ? `https://www.google.com/maps?q=${encodeURIComponent(`${ev.latitude},${ev.longitude}`)}`
                        : null;
                      return (
                        <tr key={ev.id} className="align-top hover:bg-slate-50">
                          <td className="px-5 py-3">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                SOS_STYLE[ev.status] ?? 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {ev.status}
                            </span>
                            <div className="mt-1 text-xs text-slate-500">
                              {formatDateTime(ev.received_at)}
                            </div>
                            {ev.transport_mode && (
                              <div className="font-mono text-[11px] text-slate-400">
                                via {ev.transport_mode}
                              </div>
                            )}
                          </td>
                          <td className="px-5 py-3">
                            <div className="font-semibold text-slate-900">
                              {ev.hiker_name ?? ev.user_id ?? 'Anonim'}
                            </div>
                            <div className="text-xs text-slate-500">
                              {ev.hiker_phone ?? '-'}
                            </div>
                            <div className="mt-1 text-xs text-slate-700">
                              {ev.expedition_title ?? '-'}
                            </div>
                            {ev.booking_code && (
                              <div className="font-mono text-[11px] text-slate-400">
                                {ev.booking_code}
                              </div>
                            )}
                          </td>
                          <td className="px-5 py-3 text-xs text-slate-700">
                            {hasCoords && mapsUrl ? (
                              <a
                                href={mapsUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-mono font-semibold text-emerald-700 hover:underline"
                              >
                                <MapPin className="h-3.5 w-3.5" />
                                {ev.latitude}, {ev.longitude}
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <span className="text-slate-400">Koordinat kosong</span>
                            )}
                            <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-slate-500">
                              {ev.altitude_m !== null && <span>Elev: {ev.altitude_m} m</span>}
                              {ev.accuracy_m !== null && <span>Akurasi: ±{ev.accuracy_m} m</span>}
                              {ev.battery_pct !== null && (
                                <span className="inline-flex items-center gap-0.5">
                                  <Battery className="h-3 w-3" /> {ev.battery_pct}%
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="max-w-52 px-5 py-3 text-xs text-slate-600">
                            {ev.note ?? '-'}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              {ev.status === 'active' && (
                                <button
                                  type="button"
                                  disabled={sosBusyId === ev.id}
                                  onClick={() => void updateSosStatus(ev, 'acknowledged')}
                                  className="rounded-md bg-amber-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
                                >
                                  Tangani
                                </button>
                              )}
                              {(ev.status === 'active' || ev.status === 'acknowledged') && (
                                <button
                                  type="button"
                                  disabled={sosBusyId === ev.id}
                                  onClick={() => void updateSosStatus(ev, 'resolved')}
                                  className="rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  Selesai
                                </button>
                              )}
                              {(ev.status === 'resolved' || ev.status === 'cancelled_by_user') && (
                                <span className="text-xs text-slate-400">Ditutup</span>
                              )}
                            </div>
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

      {/* TAB: MANIFEST */}
      {subTab === 'manifest' && (
        <div className="space-y-4">
          <form
            onSubmit={handleManifestSubmit}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="relative min-w-64 flex-1">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={scheduleId}
                onChange={(e) => setScheduleId(e.target.value)}
                placeholder="Masukkan schedule_id (cth: sch_...)"
                className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 font-mono text-sm outline-none focus:border-emerald-500"
              />
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={includePii}
                onChange={(e) => setIncludePii(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600"
              />
              Sertakan PII (<code>include_pii=true</code>)
            </label>

            <button
              type="submit"
              disabled={manifestLoading || !scheduleId.trim()}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {manifestLoading ? 'Memuat...' : 'Cek Manifest'}
            </button>
          </form>

          {manifestError && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{manifestError}</span>
            </div>
          )}

          {manifestEndpoint && !manifestLoading && !manifestError && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900 shadow-xs">
              <div className="border-b border-slate-700 px-4 py-2 font-mono text-xs text-slate-300">
                GET {manifestEndpoint}
              </div>
              <pre className="max-h-[60vh] overflow-auto p-4 font-mono text-xs text-slate-100">
                {JSON.stringify(manifestData, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}