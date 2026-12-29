import { useEffect, useRef, useState, type FormEvent } from 'react';
import { apiRequest, buildUploadUrl } from '../lib/api';
import { formatIdr } from '../lib/format';
import type { ExpeditionOption } from './SchedulesTab';

interface BookingRow {
  id: string;
  booking_code: string;
  user_id?: string;
  schedule_id?: string;
  expedition_id?: string;
  expedition_title?: string | null;
  participant_count: number;
  status: string;
  simaksi_status?: string | null;
  total_amount_idr: number;
  refund_amount_idr?: number | null;
  buyer_name?: string | null;
  buyer_email?: string | null;
  buyer_phone?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  certificate_number?: string | null;
  certificate_issued_at?: string | null;
  certificate_r2_key?: string | null;
  created_at?: string | null;
  checked_in_at?: string | null;
  cancelled_at?: string | null;
}

interface ParticipantRow {
  id?: string;
  full_name?: string;
  name?: string;
  nik?: string;
  phone?: string;
  emergency_contact?: string;
  emergency_phone?: string;
  blood_type?: string;
}

interface GearRentalRow {
  id?: string;
  gear_name?: string;
  name?: string;
  quantity?: number;
  qty?: number;
  unit_price_idr?: number;
  subtotal_idr?: number;
}

interface PaymentOrderRow {
  id?: string;
  provider?: string;
  reference?: string;
  order_code?: string;
  status?: string;
  amount_idr?: number;
  paid_at?: string | null;
  created_at?: string | null;
}

interface CertificateInfo {
  certificate_number?: string | null;
  issued_at?: string | null;
  r2_key?: string | null;
  file_key?: string | null;
}

interface NormalizedBookingDetail {
  booking: BookingRow & {
    trip_subtotal_idr?: number;
    gear_rental_subtotal_idr?: number;
    service_fee_idr?: number;
    waiver_version?: string | null;
    waiver_accepted_at?: string | null;
    checklist_confirmed_at?: string | null;
    cancellation_reason?: string | null;
    briefing_at?: string | null;
    meeting_point?: string | null;
  };
  participants: ParticipantRow[];
  gear_rentals: GearRentalRow[];
  payment_orders: PaymentOrderRow[];
  certificate: CertificateInfo | null;
}

interface Props {
  isAdmin: boolean;
  expeditions: ExpeditionOption[];
  onUnauthorized: () => void;
}

const PAGE_LIMIT = 20;

const BOOKING_STATUSES = [
  { value: 'pending_payment', label: 'Menunggu Bayar' },
  { value: 'paid', label: 'Lunas' },
  { value: 'checked_in', label: 'Check-in' },
  { value: 'completed', label: 'Selesai' },
  { value: 'cancelled', label: 'Dibatalkan' },
  { value: 'expired', label: 'Kedaluwarsa' },
  { value: 'refunded', label: 'Refund' },
] as const;

const STATUS_BADGE: Record<string, string> = {
  pending_payment: 'border-amber-200 bg-amber-50 text-amber-700',
  paid: 'border-sky-200 bg-sky-50 text-sky-700',
  checked_in: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  completed: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  cancelled: 'border-rose-200 bg-rose-50 text-rose-700',
  expired: 'border-slate-300 bg-slate-100 text-slate-600',
  refunded: 'border-purple-200 bg-purple-50 text-purple-700',
};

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

function parseBookingsResponse(res: unknown): { rows: BookingRow[]; total: number | null } {
  if (Array.isArray(res)) return { rows: res as BookingRow[], total: null };
  if (res && typeof res === 'object') {
    const obj = res as Record<string, unknown>;
    const list =
      (Array.isArray(obj.items) && (obj.items as BookingRow[])) ||
      (Array.isArray(obj.bookings) && (obj.bookings as BookingRow[])) ||
      (Array.isArray(obj.rows) && (obj.rows as BookingRow[])) ||
      [];
    const metaTotal =
      obj.meta && typeof obj.meta === 'object' && typeof (obj.meta as { total?: unknown }).total === 'number'
        ? (obj.meta as { total: number }).total
        : null;
    const total = typeof obj.total === 'number' ? obj.total : metaTotal;
    return { rows: list, total };
  }
  return { rows: [], total: 0 };
}

function normalizeBookingDetail(res: unknown): NormalizedBookingDetail {
  const obj = (res && typeof res === 'object' ? res : {}) as Record<string, unknown>;
  const booking = (obj.booking && typeof obj.booking === 'object' ? obj.booking : obj) as NormalizedBookingDetail['booking'];
  const participants = Array.isArray(obj.participants) ? (obj.participants as ParticipantRow[]) : [];
  const gearRentals = Array.isArray(obj.gear_rentals) ? (obj.gear_rentals as GearRentalRow[]) : [];
  const paymentOrders = Array.isArray(obj.payment_orders) ? (obj.payment_orders as PaymentOrderRow[]) : [];
  const certificate =
    obj.certificate && typeof obj.certificate === 'object'
      ? (obj.certificate as CertificateInfo)
      : booking.certificate_number || booking.certificate_r2_key
        ? {
            certificate_number: booking.certificate_number,
            issued_at: booking.certificate_issued_at,
            r2_key: booking.certificate_r2_key,
          }
        : null;

  return { booking, participants, gear_rentals: gearRentals, payment_orders: paymentOrders, certificate };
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

function canCompleteStatus(status: string): boolean {
  return status === 'paid' || status === 'checked_in';
}

export function GlobalBookingsTab({ isAdmin, expeditions, onUnauthorized }: Props) {
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  const [qInput, setQInput] = useState('');
  const [statusInput, setStatusInput] = useState('');
  const [expInput, setExpInput] = useState('');
  const [applied, setApplied] = useState({ q: '', status: '', expedition_id: '' });

  const [completeBusyId, setCompleteBusyId] = useState<string | null>(null);
  const [detailBookingId, setDetailBookingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    params.set('limit', String(PAGE_LIMIT));
    params.set('offset', String(offset));
    if (applied.q) params.set('q', applied.q);
    if (applied.status) params.set('status', applied.status);
    if (applied.expedition_id) params.set('expedition_id', applied.expedition_id);

    apiRequest<unknown>(`/admin/bookings?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        const parsed = parseBookingsResponse(res);
        setRows(parsed.rows);
        setTotal(parsed.total);
      })
      .catch((err) => {
        if (!active) return;
        if (isUnauthorizedError(err)) {
          onUnauthorized();
          return;
        }
        setError(getErrorMessage(err, 'Gagal memuat daftar booking.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applied, offset, refreshKey, onUnauthorized]);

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
    setApplied({ q: qInput.trim(), status: statusInput, expedition_id: expInput });
  }

  function handleReset() {
    setBanner(null);
    setQInput('');
    setStatusInput('');
    setExpInput('');
    setLoading(true);
    setError(null);
    setOffset(0);
    setApplied({ q: '', status: '', expedition_id: '' });
  }

  async function handleQuickComplete(row: BookingRow) {
    if (!isAdmin) return;
    if (!window.confirm(`Tandai booking ${row.booking_code} sebagai Selesai Trip?`)) return;
    setBanner(null);
    setError(null);
    setCompleteBusyId(row.id);
    try {
      await apiRequest(`/admin/bookings/${encodeURIComponent(row.id)}/complete`, {
        method: 'PATCH',
      });
      setBanner(`Booking ${row.booking_code} berhasil ditandai Selesai Trip.`);
      reload();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized();
        return;
      }
      setError(getErrorMessage(err, `Gagal menyelesaikan booking ${row.booking_code}.`));
    } finally {
      setCompleteBusyId(null);
    }
  }

  const hasNext = total !== null ? offset + PAGE_LIMIT < total : rows.length === PAGE_LIMIT;

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleFilterSubmit}
        className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4"
      >
        <div className="min-w-50 flex-1">
          <label className="mb-1 block text-xs font-medium text-slate-600">Cari Booking</label>
          <input
            type="text"
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            placeholder="Kode booking, nama, atau email..."
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="w-44">
          <label className="mb-1 block text-xs font-medium text-slate-600">Status</label>
          <select
            value={statusInput}
            onChange={(e) => setStatusInput(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Semua status</option>
            {BOOKING_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-45">
          <label className="mb-1 block text-xs font-medium text-slate-600">Ekspedisi</label>
          <select
            value={expInput}
            onChange={(e) => setExpInput(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Semua ekspedisi</option>
            {expeditions.map((exp) => (
              <option key={exp.id} value={exp.id}>
                {exp.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex gap-2">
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
              <th className="px-4 py-3">Kode</th>
              <th className="px-4 py-3">Pemesan</th>
              <th className="px-4 py-3">Ekspedisi & Jadwal</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Sertifikat</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  Memuat daftar booking...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  Belum ada booking yang cocok sama filter.
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const badgeClass =
                  STATUS_BADGE[row.status] ?? 'border-slate-300 bg-slate-100 text-slate-700';
                return (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono text-xs font-semibold text-slate-900">
                        {row.booking_code}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateTimeId(row.created_at)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{row.buyer_name || '-'}</div>
                      <div className="text-xs text-slate-500">{row.buyer_email || '-'}</div>
                      {row.buyer_phone && <div className="text-xs text-slate-500">{row.buyer_phone}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{row.expedition_title || '-'}</div>
                      <div className="text-xs text-slate-500">
                        {formatDateId(row.start_date)} • {row.participant_count} peserta
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-900">
                      {formatIdr(row.total_amount_idr)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeClass}`}>
                        {row.status}
                      </span>
                      {row.simaksi_status && (
                        <div className="mt-1 text-[11px] text-slate-500">
                          SIMAKSI: {row.simaksi_status}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {row.certificate_number || row.certificate_issued_at ? (
                        <div>
                          <div className="font-medium text-emerald-700">
                            {row.certificate_number || 'Terbit'}
                          </div>
                          <div>{formatDateId(row.certificate_issued_at)}</div>
                        </div>
                      ) : (
                        <span className="text-slate-400">Belum ada</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex gap-2">
                        {isAdmin && canCompleteStatus(row.status) && (
                          <button
                            type="button"
                            disabled={completeBusyId === row.id}
                            onClick={() => handleQuickComplete(row)}
                            className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {completeBusyId === row.id ? '...' : 'Selesai Trip'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDetailBookingId(row.id)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Detail
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm text-slate-600">
        <div>
          {total !== null
            ? `Menampilkan ${rows.length} dari ${total} booking (offset ${offset})`
            : `Menampilkan ${rows.length} booking (offset ${offset})`}
        </div>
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
            disabled={!hasNext || loading}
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

      {detailBookingId && (
        <BookingDetailModal
          key={detailBookingId}
          bookingId={detailBookingId}
          isAdmin={isAdmin}
          onClose={() => setDetailBookingId(null)}
          onUnauthorized={onUnauthorized}
          onUpdated={() => reload()}
        />
      )}
    </div>
  );
}

interface BookingDetailModalProps {
  bookingId: string;
  isAdmin: boolean;
  onClose: () => void;
  onUnauthorized: () => void;
  onUpdated: () => void;
}

function BookingDetailModal({
  bookingId,
  isAdmin,
  onClose,
  onUnauthorized,
  onUpdated,
}: BookingDetailModalProps) {
  const [detail, setDetail] = useState<NormalizedBookingDetail | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);

  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentKey = `${bookingId}:${refreshKey}`;
  const loading = settledKey !== currentKey;

  useEffect(() => {
    let active = true;

    apiRequest<unknown>(`/admin/bookings/${encodeURIComponent(bookingId)}`)
      .then((res) => {
        if (!active) return;
        setDetail(normalizeBookingDetail(res));
      })
      .catch((err) => {
        if (!active) return;
        if (isUnauthorizedError(err)) {
          onUnauthorized();
          return;
        }
        setLoadError(getErrorMessage(err, 'Gagal memuat detail booking.'));
      })
      .finally(() => {
        if (active) setSettledKey(currentKey);
      });

    return () => {
      active = false;
    };
  }, [bookingId, currentKey, onUnauthorized]);

  async function handleComplete() {
    if (!detail) return;
    if (!window.confirm(`Tandai booking ${detail.booking.booking_code} sebagai Selesai Trip?`)) return;

    setActionError(null);
    setActionSuccess(null);
    setCompleting(true);
    try {
      await apiRequest(`/admin/bookings/${encodeURIComponent(bookingId)}/complete`, {
        method: 'PATCH',
      });
      setActionSuccess('Trip berhasil ditandai selesai.');
      setLoadError(null);
      setRefreshKey((k) => k + 1);
      onUpdated();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized();
        return;
      }
      setActionError(getErrorMessage(err, 'Gagal menyelesaikan trip.'));
    } finally {
      setCompleting(false);
    }
  }

  async function handleUploadCertificate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setActionError(null);
    setActionSuccess(null);

    if (!pdfFile) {
      setActionError('Pilih file PDF sertifikat dulu.');
      return;
    }
    const isPdf = pdfFile.type === 'application/pdf' || pdfFile.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setActionError('File sertifikat wajib berformat PDF.');
      return;
    }
    if (pdfFile.size > 10 * 1024 * 1024) {
      setActionError('Ukuran file PDF maksimal 10 MB.');
      return;
    }

    const formData = new FormData();
    formData.append('file', pdfFile);

    setUploadingPdf(true);
    try {
      await apiRequest(`/admin/bookings/${encodeURIComponent(bookingId)}/certificate`, {
        method: 'POST',
        body: formData,
      });
      setActionSuccess('Sertifikat PDF berhasil diupload.');
      setPdfFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setLoadError(null);
      setRefreshKey((k) => k + 1);
      onUpdated();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized();
        return;
      }
      setActionError(getErrorMessage(err, 'Gagal upload sertifikat PDF.'));
    } finally {
      setUploadingPdf(false);
    }
  }

  const certKey = detail?.certificate?.r2_key || detail?.certificate?.file_key || null;
  const certUrl = certKey ? buildUploadUrl(certKey) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">
              Detail Booking {detail ? `• ${detail.booking.booking_code}` : ''}
            </h3>
            {detail && (
              <p className="text-sm text-slate-500">
                {detail.booking.expedition_title || '-'} • {formatDateId(detail.booking.start_date)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
          >
            Tutup
          </button>
        </div>

        {actionSuccess && (
          <div className="mb-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            {actionSuccess}
          </div>
        )}
        {actionError && (
          <div className="mb-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {actionError}
          </div>
        )}
        {loadError && (
          <div className="mb-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {loadError}
          </div>
        )}

        {loading && !detail ? (
          <div className="py-10 text-center text-sm text-slate-500">Memuat detail booking...</div>
        ) : !detail ? (
          <div className="py-10 text-center text-sm text-slate-500">Data detail nggak tersedia.</div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <div>
                <div className="text-xs font-medium uppercase text-slate-500">Pemesan</div>
                <div className="mt-1 font-medium text-slate-900">{detail.booking.buyer_name || '-'}</div>
                <div className="text-xs text-slate-600">{detail.booking.buyer_email || '-'}</div>
                <div className="text-xs text-slate-600">{detail.booking.buyer_phone || '-'}</div>
              </div>
              <div>
                <div className="text-xs font-medium uppercase text-slate-500">Ringkasan Biaya</div>
                <div className="mt-1 space-y-0.5 text-xs text-slate-700">
                  <div>Trip: {formatIdr(detail.booking.trip_subtotal_idr ?? 0)}</div>
                  <div>Sewa Gear: {formatIdr(detail.booking.gear_rental_subtotal_idr ?? 0)}</div>
                  <div>Biaya Layanan: {formatIdr(detail.booking.service_fee_idr ?? 0)}</div>
                  <div className="font-semibold text-slate-900">
                    Total: {formatIdr(detail.booking.total_amount_idr)}
                  </div>
                </div>
              </div>
              <div>
                <div className="text-xs font-medium uppercase text-slate-500">Operasional</div>
                <div className="mt-1 text-xs text-slate-700">
                  Status: <span className="font-semibold">{detail.booking.status}</span>
                </div>
                <div className="text-xs text-slate-700">
                  Meeting Point: {detail.booking.meeting_point || '-'}
                </div>
                <div className="text-xs text-slate-700">
                  Briefing: {formatDateTimeId(detail.booking.briefing_at)}
                </div>
              </div>
              <div className="flex flex-col items-start justify-end gap-2 sm:items-end">
                {isAdmin && canCompleteStatus(detail.booking.status) && (
                  <button
                    type="button"
                    disabled={completing}
                    onClick={handleComplete}
                    className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {completing ? 'Memproses...' : 'Tandai Selesai Trip'}
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-4">
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-900">Sertifikat PDF</h4>
                {certUrl && (
                  <a
                    href={certUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-medium text-emerald-700 underline hover:text-emerald-800"
                  >
                    Buka PDF
                  </a>
                )}
              </div>
              <div className="mb-3 text-xs text-slate-600">
                {detail.certificate?.certificate_number
                  ? `Nomor: ${detail.certificate.certificate_number} • Terbit: ${formatDateTimeId(detail.certificate.issued_at)}`
                  : 'Sertifikat belum diupload.'}
              </div>

              {isAdmin && (
                <form onSubmit={handleUploadCertificate} className="flex flex-wrap items-center gap-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
                    className="block flex-1 text-xs text-slate-600 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-medium hover:file:bg-slate-50"
                  />
                  <button
                    type="submit"
                    disabled={uploadingPdf || !pdfFile}
                    className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {uploadingPdf ? 'Uploading...' : 'Upload Sertifikat'}
                  </button>
                </form>
              )}
            </div>

            <div>
              <h4 className="mb-2 text-sm font-semibold text-slate-900">
                Peserta ({detail.participants.length})
              </h4>
              {detail.participants.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada data peserta.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50 text-left text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Nama</th>
                        <th className="px-3 py-2">NIK</th>
                        <th className="px-3 py-2">HP</th>
                        <th className="px-3 py-2">Kontak Darurat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detail.participants.map((p, idx) => (
                        <tr key={p.id ?? idx}>
                          <td className="px-3 py-2 font-medium text-slate-900">
                            {p.full_name || p.name || '-'}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{p.nik || '-'}</td>
                          <td className="px-3 py-2 text-slate-600">{p.phone || '-'}</td>
                          <td className="px-3 py-2 text-slate-600">
                            {p.emergency_contact || p.emergency_phone || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {detail.gear_rentals.length > 0 && (
              <div>
                <h4 className="mb-2 text-sm font-semibold text-slate-900">
                  Sewa Gear ({detail.gear_rentals.length})
                </h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50 text-left text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Gear</th>
                        <th className="px-3 py-2">Qty</th>
                        <th className="px-3 py-2">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detail.gear_rentals.map((g, idx) => (
                        <tr key={g.id ?? idx}>
                          <td className="px-3 py-2 text-slate-900">{g.gear_name || g.name || '-'}</td>
                          <td className="px-3 py-2 text-slate-700">{g.quantity ?? g.qty ?? 1}</td>
                          <td className="px-3 py-2 font-medium text-slate-900">
                            {formatIdr(g.subtotal_idr ?? (g.unit_price_idr ?? 0) * (g.quantity ?? g.qty ?? 1))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {detail.payment_orders.length > 0 && (
              <div>
                <h4 className="mb-2 text-sm font-semibold text-slate-900">
                  Riwayat Pembayaran ({detail.payment_orders.length})
                </h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50 text-left text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Referensi</th>
                        <th className="px-3 py-2">Nominal</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Waktu</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detail.payment_orders.map((po, idx) => (
                        <tr key={po.id ?? idx}>
                          <td className="px-3 py-2 font-mono text-slate-800">
                            {po.reference || po.order_code || po.id || '-'}
                          </td>
                          <td className="px-3 py-2 text-slate-900">{formatIdr(po.amount_idr ?? 0)}</td>
                          <td className="px-3 py-2 text-slate-700">{po.status || '-'}</td>
                          <td className="px-3 py-2 text-slate-600">
                            {formatDateTimeId(po.paid_at || po.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}