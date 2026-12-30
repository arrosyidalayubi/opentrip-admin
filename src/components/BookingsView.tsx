import { Fragment, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Battery,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  MapPin,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  Ticket,
  XCircle,
} from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api';
import { formatDate, formatDateTime, formatIdr } from '../lib/format';
import type { CheckinPayload, RescheduleRequest, SosEvent, UserRole } from '../types';

interface BookingsViewProps {
  role: UserRole;
  onUnauthorized: () => void;
}

type SubTab = 'reschedule' | 'sos' | 'manifest' | 'checkin';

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

interface ManifestParticipant {
  id: string;
  full_name: string;
  id_type: string | null;
  id_number_last4: string | null;
  id_number_plain?: string | null;
  phone_e164: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone_e164: string | null;
}

interface ManifestBookingRow {
  booking_id: string;
  booking_code: string;
  status: string;
  simaksi_status: string | null;
  participant_count: number;
  checked_in_at: string | null;
  checklist_confirmed_at: string | null;
  buyer_name: string;
  buyer_phone: string | null;
  buyer_email: string;
  participants: ManifestParticipant[];
}

interface ManifestGearRow {
  gear_id: string;
  name: string;
  spec_label: string | null;
  pickup_point: string | null;
  total_units_ordered: number;
}

interface ManifestParsed {
  schedule: Record<string, unknown> | null;
  bookings: ManifestBookingRow[];
  gears: ManifestGearRow[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

function str(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function parseManifestPayload(raw: unknown): ManifestParsed {
  if (!isRecord(raw)) {
    return { schedule: null, bookings: [], gears: [] };
  }

  const schedule = isRecord(raw.schedule) ? raw.schedule : null;
  const rawBookings = Array.isArray(raw.manifest)
    ? raw.manifest
    : Array.isArray(raw.bookings)
      ? raw.bookings
      : Array.isArray(raw.items)
        ? raw.items
        : [];
  const rawGears = Array.isArray(raw.gear_prep_summary)
    ? raw.gear_prep_summary
    : Array.isArray(raw.gear_summary)
      ? raw.gear_summary
      : Array.isArray(raw.gearSummary)
        ? raw.gearSummary
        : Array.isArray(raw.gears)
          ? raw.gears
          : [];

  const bookings: ManifestBookingRow[] = rawBookings.filter(isRecord).map((b) => {
    const rawParticipants = Array.isArray(b.participants) ? b.participants : [];
    const participants: ManifestParticipant[] = rawParticipants.filter(isRecord).map((p) => ({
      id: str(p.id) ?? '',
      full_name: str(p.full_name) ?? '-',
      id_type: str(p.id_type),
      id_number_last4: str(p.id_number_last4),
      id_number_plain: str(p.id_number_plain),
      phone_e164: str(p.phone_e164),
      emergency_contact_name: str(p.emergency_contact_name),
      emergency_contact_phone_e164: str(p.emergency_contact_phone_e164),
    }));

    return {
      booking_id: str(b.booking_id) ?? str(b.id) ?? '',
      booking_code: str(b.booking_code) ?? '-',
      status: str(b.status) ?? '-',
      simaksi_status: str(b.simaksi_status),
      participant_count: num(b.participant_count),
      checked_in_at: str(b.checked_in_at),
      checklist_confirmed_at: str(b.checklist_confirmed_at),
      buyer_name: str(b.buyer_name) ?? '-',
      buyer_phone: str(b.buyer_phone),
      buyer_email: str(b.buyer_email) ?? '-',
      participants,
    };
  });

  const gears: ManifestGearRow[] = rawGears.filter(isRecord).map((g) => ({
    gear_id: str(g.gear_id) ?? str(g.id) ?? '',
    name: str(g.name) ?? '-',
    spec_label: str(g.spec_label),
    pickup_point: str(g.pickup_point),
    total_units_ordered: num(g.total_units_ordered),
  }));

  return { schedule, bookings, gears };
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
  const [manifestShowRaw, setManifestShowRaw] = useState(false);
  const [expandedBookingId, setExpandedBookingId] = useState<string | null>(null);

  // Check-in QR state
  const [bookingCode, setBookingCode] = useState('');
  const [qrToken, setQrToken] = useState('');
  const [markGearPickedUp, setMarkGearPickedUp] = useState(true);
  const [checkinBusy, setCheckinBusy] = useState(false);
  const [checkinError, setCheckinError] = useState<string | null>(null);
  const [checkinResult, setCheckinResult] = useState<unknown>(null);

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

  async function updateSosStatus(ev: SosEvent, nextStatus: 'acknowledged' | 'resolved') {
    const label =
      nextStatus === 'acknowledged'
        ? `Tandai SOS ${ev.booking_code ?? ev.id} sudah ditangani (acknowledged)? Notifikasi akan dikirim ke pendaki.`
        : `Tandai SOS ${ev.booking_code ?? ev.id} selesai (resolved)? Notifikasi akan dikirim ke pendaki.`;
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

    const piiFlag = isAdmin && includePii;
    if (
      piiFlag &&
      !window.confirm(
        'Melihat NIK/paspor terdekripsi (include_pii=true) akan dicatat di audit_logs (admin.manifest_pii_viewed). Lanjutkan?'
      )
    ) {
      return;
    }

    const endpoint = `/admin/schedules/${encodeURIComponent(id)}/manifest?include_pii=${piiFlag ? 'true' : 'false'}`;
    setManifestEndpoint(endpoint);
    setManifestLoading(true);
    setManifestError(null);
    setManifestData(null);
    setExpandedBookingId(null);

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

  async function handleCheckinSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCheckinError(null);
    setCheckinResult(null);

    const code = bookingCode.trim();
    const token = qrToken.trim();
    if (code.length < 4 || code.length > 40) {
      setCheckinError('booking_code wajib 4–40 karakter.');
      return;
    }
    if (token.length < 16 || token.length > 200) {
      setCheckinError('qr_token wajib 16–200 karakter.');
      return;
    }

    const payload: CheckinPayload = {
      booking_code: code,
      qr_token: token,
      mark_gear_picked_up: markGearPickedUp,
    };

    setCheckinBusy(true);
    try {
      const res = await apiRequest<unknown>('/admin/checkin/scan', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setCheckinResult(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setCheckinError(formatApiError(err, 'Gagal melakukan check-in QR'));
    } finally {
      setCheckinBusy(false);
    }
  }

  const activeSosCount = sosEvents.filter((s) => s.status === 'active').length;
  const parsedManifest = manifestData ? parseManifestPayload(manifestData) : null;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Operasional &amp; Booking</h2>
        <p className="text-sm text-slate-500">
          Reschedule booking, insiden SOS real-time, manifest per jadwal, dan check-in QR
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
        <button
          type="button"
          onClick={() => setSubTab('checkin')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
            subTab === 'checkin'
              ? 'bg-emerald-600 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <QrCode className="h-4 w-4" />
          Check-in QR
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
                        <td className="px-5 py-3 font-medium text-slate-800">{item.user_name}</td>
                        <td className="px-5 py-3 text-xs text-slate-700">
                          <div>
                            {formatDate(item.from_start_date)} &rarr;{' '}
                            {formatDate(item.to_start_date)}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {item.from_schedule_id} &rarr; {item.to_schedule_id}
                          </div>
                        </td>
                        <td className="px-5 py-3 text-right font-semibold text-slate-900">
                          {item.price_diff_idr === 0 ? 'Rp0' : formatIdr(item.price_diff_idr)}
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
                            <div className="text-xs text-slate-500">{ev.hiker_phone ?? '-'}</div>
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

            {isAdmin && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={includePii}
                  onChange={(e) => setIncludePii(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                />
                Dekripsi NIK/Paspor (diaudit)
              </label>
            )}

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

          {manifestEndpoint && !manifestLoading && !manifestError && parsedManifest && (
            <div className="space-y-4">
              {parsedManifest.schedule && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {str(parsedManifest.schedule.expedition_title) ?? 'Jadwal Ekspedisi'}
                    </div>
                    <div className="text-xs text-slate-500">
                      {formatDate(str(parsedManifest.schedule.start_date) ?? '')} &rarr;{' '}
                      {formatDate(str(parsedManifest.schedule.end_date) ?? '')} &middot; Meeting:{' '}
                      {str(parsedManifest.schedule.meeting_point) ?? '-'}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
                      {str(parsedManifest.schedule.status) ?? '-'}
                    </span>
                    <span className="text-slate-600">
                      Kuota tersisa:{' '}
                      <strong>
                        {num(parsedManifest.schedule.quota_left)} /{' '}
                        {num(parsedManifest.schedule.quota_total)}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setManifestShowRaw((v) => !v)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {manifestShowRaw ? 'Tutup JSON' : 'Raw JSON'}
                    </button>
                  </div>
                </div>
              )}

              {parsedManifest.bookings.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                  <div className="border-b border-slate-100 px-5 py-3 text-sm font-semibold text-slate-900">
                    Daftar Booking ({parsedManifest.bookings.length})
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-225 text-left text-sm">
                      <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                        <tr>
                          <th className="px-5 py-3">Kode</th>
                          <th className="px-5 py-3">Pemesan</th>
                          <th className="px-5 py-3">Status &amp; SIMAKSI</th>
                          <th className="px-5 py-3">Check-in</th>
                          <th className="px-5 py-3 text-right">Peserta</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedManifest.bookings.map((b) => {
                          const open = expandedBookingId === b.booking_id;
                          return (
                            <Fragment key={b.booking_id}>
                              <tr className="hover:bg-slate-50">
                                <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900">
                                  {b.booking_code}
                                </td>
                                <td className="px-5 py-3">
                                  <div className="font-medium text-slate-900">{b.buyer_name}</div>
                                  <div className="text-xs text-slate-500">{b.buyer_email}</div>
                                  {b.buyer_phone && (
                                    <div className="text-xs text-slate-400">{b.buyer_phone}</div>
                                  )}
                                </td>
                                <td className="px-5 py-3 text-xs">
                                  <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                                    {b.status}
                                  </span>
                                  <div className="mt-1 text-slate-500">
                                    SIMAKSI: {b.simaksi_status ?? '-'}
                                  </div>
                                </td>
                                <td className="px-5 py-3 text-xs text-slate-600">
                                  {b.checked_in_at ? formatDateTime(b.checked_in_at) : 'Belum'}
                                </td>
                                <td className="px-5 py-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedBookingId(open ? null : b.booking_id)
                                    }
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                  >
                                    {b.participant_count} org
                                    {open ? (
                                      <ChevronUp className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                </td>
                              </tr>
                              {open && (
                                <tr className="bg-slate-50">
                                  <td colSpan={5} className="px-5 py-3">
                                    {b.participants.length === 0 ? (
                                      <p className="text-xs text-slate-500">
                                        Data peserta tidak ada pada respons.
                                      </p>
                                    ) : (
                                      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                                        <table className="w-full text-left text-xs">
                                          <thead className="bg-slate-100 text-[11px] font-medium text-slate-500 uppercase">
                                            <tr>
                                              <th className="px-3 py-2">Nama</th>
                                              <th className="px-3 py-2">Identitas</th>
                                              <th className="px-3 py-2">Telepon</th>
                                              <th className="px-3 py-2">Kontak Darurat</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-100">
                                            {b.participants.map((p) => (
                                              <tr key={p.id || p.full_name}>
                                                <td className="px-3 py-2 font-medium text-slate-800">
                                                  {p.full_name}
                                                </td>
                                                <td className="px-3 py-2 font-mono text-slate-600">
                                                  {p.id_type ?? '-'}:{' '}
                                                  {p.id_number_plain
                                                    ? p.id_number_plain
                                                    : `••••${p.id_number_last4 ?? ''}`}
                                                </td>
                                                <td className="px-3 py-2 text-slate-600">
                                                  {p.phone_e164 ?? '-'}
                                                </td>
                                                <td className="px-3 py-2 text-slate-600">
                                                  {p.emergency_contact_name ?? '-'} (
                                                  {p.emergency_contact_phone_e164 ?? '-'})
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {parsedManifest.gears.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                  <div className="border-b border-slate-100 px-5 py-3 text-sm font-semibold text-slate-900">
                    Rekap Gear Sewa ({parsedManifest.gears.length} item)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                        <tr>
                          <th className="px-5 py-3">Gear</th>
                          <th className="px-5 py-3">Spesifikasi</th>
                          <th className="px-5 py-3">Titik Ambil</th>
                          <th className="px-5 py-3 text-right">Total Unit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedManifest.gears.map((g) => (
                          <tr key={g.gear_id || g.name}>
                            <td className="px-5 py-3 font-medium text-slate-900">{g.name}</td>
                            <td className="px-5 py-3 text-xs text-slate-600">
                              {g.spec_label ?? '-'}
                            </td>
                            <td className="px-5 py-3 text-xs text-slate-600">
                              {g.pickup_point ?? '-'}
                            </td>
                            <td className="px-5 py-3 text-right font-semibold text-slate-900">
                              {g.total_units_ordered}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {(manifestShowRaw ||
                (!parsedManifest.schedule && parsedManifest.bookings.length === 0)) && (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900 shadow-xs">
                  <div className="border-b border-slate-700 px-4 py-2 font-mono text-xs text-slate-300">
                    Raw JSON — GET {manifestEndpoint}
                  </div>
                  <pre className="max-h-[60vh] overflow-auto p-4 font-mono text-xs text-slate-100">
                    {JSON.stringify(manifestData, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB: CHECK-IN QR */}
      {subTab === 'checkin' && (
        <div className="max-w-xl space-y-4">
          <form
            onSubmit={handleCheckinSubmit}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">Check-in Peserta (QR)</h3>
              <p className="text-xs text-slate-500">
                <code>POST /api/v1/admin/checkin/scan</code>
              </p>
            </div>

            {checkinError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{checkinError}</span>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                booking_code (4–40 karakter)
              </label>
              <input
                type="text"
                required
                minLength={4}
                maxLength={40}
                value={bookingCode}
                onChange={(e) => setBookingCode(e.target.value)}
                placeholder="OTP-XXXX"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                qr_token (16–200 karakter)
              </label>
              <textarea
                rows={3}
                required
                minLength={16}
                maxLength={200}
                value={qrToken}
                onChange={(e) => setQrToken(e.target.value)}
                placeholder="Tempel token QR dari e-ticket pendaki"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-emerald-500"
              />
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={markGearPickedUp}
                onChange={(e) => setMarkGearPickedUp(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600"
              />
              Tandai gear sewa sudah diambil (<code>mark_gear_picked_up</code>)
            </label>

            <button
              type="submit"
              disabled={checkinBusy}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <QrCode className="h-4 w-4" />
              {checkinBusy ? 'Memverifikasi...' : 'Verifikasi Check-in'}
            </button>
          </form>

          {checkinResult !== null && (
            <div className="overflow-hidden rounded-xl border border-emerald-200 bg-slate-900 shadow-xs">
              <div className="flex items-center gap-2 border-b border-slate-700 px-4 py-2 text-xs font-semibold text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                Check-in berhasil — respons server
              </div>
              <pre className="max-h-72 overflow-auto p-4 font-mono text-xs text-slate-100">
                {JSON.stringify(checkinResult, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}