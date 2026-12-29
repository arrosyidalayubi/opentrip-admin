import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Database,
  Flag,
  Image as ImageIcon,
  Mountain,
  Plus,
  RefreshCw,
  Search,
  Wrench,
  X,
  Upload,
} from 'lucide-react';
import { ApiError, apiRequest, apiRequestWithMeta, buildUploadUrl } from '../lib/api';
import { formatIdr } from '../lib/format';
import type {
  CreateSchedulePayload,
  CreateScheduleResponse,
  ExpeditionItem,
  MountainItem,
  ScheduleStatus,
  TrailStatus,
  UpdateGearStockPayload,
  UpdateTrailStatusPayload,
  UserRole,
} from '../types';

interface TripsViewProps {
  role: UserRole;
  onUnauthorized: () => void;
}

type SubTab = 'mountains' | 'schedules' | 'expeditions';

const MOUNTAIN_COVER_REGEX = /^mountains\/covers\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/;
const SCHEDULE_STATUS_OPTIONS: ScheduleStatus[] = ['open', 'full', 'closed', 'cancelled'];
const TRAIL_STATUS_OPTIONS: TrailStatus[] = ['open', 'caution', 'closed'];

const TRAIL_BADGE_STYLE: Record<string, string> = {
  open: 'bg-emerald-50 text-emerald-700',
  caution: 'bg-amber-50 text-amber-800',
  closed: 'bg-red-50 text-red-700',
};

const DIFFICULTY_BADGE_STYLE: Record<string, string> = {
  easy: 'bg-sky-50 text-sky-700',
  moderate: 'bg-amber-50 text-amber-700',
  hard: 'bg-red-50 text-red-700',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function asString(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

function asNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function extractExpeditions(payload: unknown): ExpeditionItem[] {
  let list: unknown[] = [];
  if (Array.isArray(payload)) {
    list = payload;
  } else if (isRecord(payload)) {
    if (Array.isArray(payload.items)) list = payload.items;
    else if (Array.isArray(payload.expeditions)) list = payload.expeditions;
    else if (Array.isArray(payload.results)) list = payload.results;
  }

  return list
    .filter(isRecord)
    .map((item): ExpeditionItem | null => {
      const id = asString(item.id);
      if (!id) return null;
      return {
        id,
        slug: asString(item.slug) ?? id,
        title: asString(item.title) ?? asString(item.name) ?? id,
        route_name: asString(item.route_name),
        difficulty: asString(item.difficulty) ?? '-',
        duration_days: asNumber(item.duration_days),
        duration_nights: asNumber(item.duration_nights),
        distance_km: asNumber(item.distance_km),
        elevation_gain_m: asNumber(item.elevation_gain_m),
        base_price_idr: asNumber(item.base_price_idr) ?? 0,
        rating_avg: asNumber(item.rating_avg),
        review_count: asNumber(item.review_count),
        trail_status: asString(item.trail_status) ?? 'open',
        meeting_point: asString(item.meeting_point),
        timezone: asString(item.timezone),
        mountain_name: asString(item.mountain_name),
        province: asString(item.province),
        region: asString(item.region),
        elevation_m: asNumber(item.elevation_m),
        cover_r2_key: asString(item.cover_r2_key),
        next_start_date: asString(item.next_start_date),
      };
    })
    .filter((item): item is ExpeditionItem => item !== null);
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

interface ExpeditionFilters {
  q: string;
  difficulty: string;
  month: string;
  sort: string;
}

function buildExpeditionsQuery(filters: ExpeditionFilters, cursor?: string | null): string {
  const params = new URLSearchParams();
  params.set('limit', '20');
  params.set('sort', filters.sort || 'popular');
  if (filters.q) params.set('q', filters.q);
  if (filters.difficulty) params.set('difficulty', filters.difficulty);
  if (filters.month) params.set('month', filters.month);
  if (cursor) params.set('cursor', cursor);
  return params.toString();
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
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);

  // Expeditions
  const [expeditions, setExpeditions] = useState<ExpeditionItem[]>([]);
  const [expeditionsRaw, setExpeditionsRaw] = useState<unknown>(null);
  const [expCursor, setExpCursor] = useState<string | null>(null);
  const [expShowRaw, setExpShowRaw] = useState(false);
  const [expLoading, setExpLoading] = useState(true);
  const [expLoadingMore, setExpLoadingMore] = useState(false);
  const [expError, setExpError] = useState<string | null>(null);
  const [expRefreshKey, setExpRefreshKey] = useState(0);

  const [expQInput, setExpQInput] = useState('');
  const [expDifficultyInput, setExpDifficultyInput] = useState('');
  const [expMonthInput, setExpMonthInput] = useState('');
  const [expSortInput, setExpSortInput] = useState('popular');
  const [appliedExpFilters, setAppliedExpFilters] = useState<ExpeditionFilters>({
    q: '',
    difficulty: '',
    month: '',
    sort: 'popular',
  });

  // Trail status modal
  const [trailTarget, setTrailTarget] = useState<ExpeditionItem | null>(null);
  const [trailStatus, setTrailStatus] = useState<TrailStatus>('open');
  const [trailReason, setTrailReason] = useState('');
  const [trailSource, setTrailSource] = useState('Tim Ops Basecamp');
  const [trailSaving, setTrailSaving] = useState(false);
  const [trailError, setTrailError] = useState<string | null>(null);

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

  // Update schedule status form
  const [statusScheduleId, setStatusScheduleId] = useState('');
  const [nextScheduleStatus, setNextScheduleStatus] = useState<ScheduleStatus>('open');
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);

  // Update gear stock form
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
    let active = true;
    const qs = buildExpeditionsQuery(appliedExpFilters);

    apiRequestWithMeta<unknown>(`/expeditions?${qs}`)
      .then((res) => {
        if (!active) return;
        setExpeditionsRaw(res.data);
        const list = extractExpeditions(res.data);
        setExpeditions(list);
        setExpCursor(res.meta?.next_cursor ?? null);
        if (list.length > 0) {
          setExpId((prev) => prev || list[0].id);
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
  }, [appliedExpFilters, expRefreshKey, onUnauthorized]);

  function handleRefreshExpeditions() {
    setExpLoading(true);
    setExpError(null);
    setExpRefreshKey((k) => k + 1);
  }

  function handleExpFilterSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next: ExpeditionFilters = {
      q: expQInput.trim(),
      difficulty: expDifficultyInput,
      month: expMonthInput.trim(),
      sort: expSortInput,
    };
    setExpLoading(true);
    setExpError(null);
    if (
      next.q === appliedExpFilters.q &&
      next.difficulty === appliedExpFilters.difficulty &&
      next.month === appliedExpFilters.month &&
      next.sort === appliedExpFilters.sort
    ) {
      setExpRefreshKey((k) => k + 1);
    } else {
      setAppliedExpFilters(next);
    }
  }

  function handleExpFilterReset() {
    const empty: ExpeditionFilters = { q: '', difficulty: '', month: '', sort: 'popular' };
    setExpQInput('');
    setExpDifficultyInput('');
    setExpMonthInput('');
    setExpSortInput('popular');
    setExpLoading(true);
    setExpError(null);
    if (
      appliedExpFilters.q === '' &&
      appliedExpFilters.difficulty === '' &&
      appliedExpFilters.month === '' &&
      appliedExpFilters.sort === 'popular'
    ) {
      setExpRefreshKey((k) => k + 1);
    } else {
      setAppliedExpFilters(empty);
    }
  }

  async function handleLoadMoreExpeditions() {
    if (!expCursor || expLoadingMore) return;
    setExpLoadingMore(true);
    setExpError(null);
    try {
      const qs = buildExpeditionsQuery(appliedExpFilters, expCursor);
      const res = await apiRequestWithMeta<unknown>(`/expeditions?${qs}`);
      const more = extractExpeditions(res.data);
      setExpeditions((prev) => [...prev, ...more]);
      setExpCursor(res.meta?.next_cursor ?? null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setExpError(formatApiError(err, 'Gagal memuat halaman ekspedisi berikutnya'));
    } finally {
      setExpLoadingMore(false);
    }
  }

  function closeCoverModal() {
  if (coverPreviewUrl) {
    URL.revokeObjectURL(coverPreviewUrl);
  }
  setEditingMountain(null);
  setCoverFile(null);
  setCoverPreviewUrl(null);
  setCoverError(null);
}

function openCoverModal(m: MountainItem) {
  if (coverPreviewUrl) {
    URL.revokeObjectURL(coverPreviewUrl);
  }
  setEditingMountain(m);
  setCoverKeyInput(m.cover_r2_key ?? '');
  setCoverFile(null);
  setCoverPreviewUrl(null);
  setCoverError(null);
}

function handleCoverFileChange(file: File | null) {
  if (coverPreviewUrl) {
    URL.revokeObjectURL(coverPreviewUrl);
  }
  setCoverError(null);
  if (!file) {
    setCoverFile(null);
    setCoverPreviewUrl(null);
    return;
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    setCoverFile(null);
    setCoverPreviewUrl(null);
    setCoverError('Format file wajib JPG, PNG, atau WebP.');
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    setCoverFile(null);
    setCoverPreviewUrl(null);
    setCoverError('Ukuran file maksimal 5 MB.');
    return;
  }
  setCoverFile(file);
  setCoverPreviewUrl(URL.createObjectURL(file));
}

async function handleUploadCoverFile() {
  if (!editingMountain || !coverFile) return;
  setCoverSaving(true);
  setCoverError(null);
  try {
    const formData = new FormData();
    formData.append('file', coverFile);

    const uploaded = await apiRequest<{ r2_key: string; url: string }>(
      '/uploads/media?purpose=mountain_cover',
      { method: 'POST', body: formData }
    );

    await apiRequest(
      `/admin/mountains/${encodeURIComponent(editingMountain.id)}/cover`,
      {
        method: 'PATCH',
        body: JSON.stringify({ cover_r2_key: uploaded.r2_key }),
      }
    );

    closeCoverModal();
    setMountainsLoading(true);
    setMountainsError(null);
    setMountainsRefreshKey((k) => k + 1);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      onUnauthorized();
      return;
    }
    setCoverError(formatApiError(err, 'Gagal mengupload cover gunung'));
  } finally {
    setCoverSaving(false);
  }
}

  async function handleSaveCover(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingMountain) return;
    const trimmed = coverKeyInput.trim();
    if (trimmed && !MOUNTAIN_COVER_REGEX.test(trimmed)) {
      setCoverError(
        'Format wajib mountains/covers/<nama_file>.(jpg|png|webp) (huruf, angka, _, -).'
      );
      return;
    }

    setCoverSaving(true);
    setCoverError(null);
    try {
      await apiRequest(`/admin/mountains/${encodeURIComponent(editingMountain.id)}/cover`, {
        method: 'PATCH',
        body: JSON.stringify({ cover_r2_key: trimmed || null }),
      });
      closeCoverModal();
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

  function openTrailModal(item: ExpeditionItem) {
    const normalized: TrailStatus =
      item.trail_status === 'caution' || item.trail_status === 'closed'
        ? item.trail_status
        : 'open';
    setTrailTarget(item);
    setTrailStatus(normalized);
    setTrailReason('');
    setTrailSource('Tim Ops Basecamp');
    setTrailError(null);
  }

  async function handleSaveTrailStatus(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!trailTarget) return;
    const sourceTrimmed = trailSource.trim();
    const reasonTrimmed = trailReason.trim();
    if (sourceTrimmed.length < 2 || sourceTrimmed.length > 120) {
      setTrailError('Sumber informasi wajib 2–120 karakter.');
      return;
    }
    if (reasonTrimmed.length > 300) {
      setTrailError('Alasan maksimal 300 karakter.');
      return;
    }

    const payload: UpdateTrailStatusPayload = {
      status: trailStatus,
      reason: reasonTrimmed || null,
      source: sourceTrimmed,
    };

    setTrailSaving(true);
    setTrailError(null);
    try {
      await apiRequest(
        `/admin/expeditions/${encodeURIComponent(trailTarget.id)}/trail-status`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      );
      setTrailTarget(null);
      handleRefreshExpeditions();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setTrailError(formatApiError(err, 'Gagal memperbarui status jalur'));
    } finally {
      setTrailSaving(false);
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
      setCreateError('end_date tidak boleh lebih awal dari start_date.');
      return;
    }
    if (!Number.isInteger(priceNum) || priceNum <= 0) {
      setCreateError('price_idr wajib bilangan bulat lebih dari 0.');
      return;
    }
    if (!Number.isInteger(quotaNum) || quotaNum < 1 || quotaNum > 200) {
      setCreateError('quota_total wajib bilangan bulat antara 1 sampai 200.');
      return;
    }
    if (!Number.isInteger(gearNum) || gearNum < 0 || gearNum > 500) {
      setCreateError('default_gear_stock wajib bilangan bulat antara 0 sampai 500.');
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

  async function handleUpdateGearStock(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setGearError(null);
    setGearSuccess(null);

    const stockNum = Number(gearStockTotal);
    if (!gearScheduleId.trim() || !gearId.trim()) {
      setGearError('schedule_id dan gear_id wajib diisi.');
      return;
    }
    if (!Number.isInteger(stockNum) || stockNum < 0 || stockNum > 1000) {
      setGearError('stock_total wajib bilangan bulat antara 0 sampai 1000.');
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

  const trimmedCoverPreview = coverKeyInput.trim();
  const isCoverPreviewValid =
    trimmedCoverPreview.length > 0 && MOUNTAIN_COVER_REGEX.test(trimmedCoverPreview);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Ekspedisi &amp; Jadwal</h2>
        <p className="text-sm text-slate-500">
          Kelola cover gunung, pembukaan &amp; status jadwal, stok gear, dan status jalur ekspedisi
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
            Jadwal &amp; Gear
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
          Katalog Ekspedisi ({expeditions.length})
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

      {/* TAB: JADWAL & GEAR */}
      {subTab === 'schedules' && isAdmin && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <form
            onSubmit={handleCreateSchedule}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-2"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">Buka Jadwal Baru</h3>
              <p className="text-xs text-slate-500">
                <code>POST /api/v1/admin/schedules</code> — otomatis inisialisasi stok gear aktif
                ekspedisi dan menulis audit log.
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
              {expeditions.length > 0 && (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Pilih Ekspedisi (dari /expeditions)
                  </label>
                  <select
                    value={expeditions.some((o) => o.id === expId) ? expId : ''}
                    onChange={(e) => setExpId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  >
                    <option value="">-- pilih ekspedisi --</option>
                    {expeditions.map((opt) => (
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
                  Waktu Briefing (UTC ISO)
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
                  Batas Registrasi (UTC ISO)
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
                  Harga (IDR, &gt; 0)
                </label>
                <input
                  type="number"
                  required
                  min={1}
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
              <div>
                <h3 className="text-base font-bold text-slate-900">Ubah Status Jadwal</h3>
                <p className="text-xs text-slate-500">
                  <code>PATCH /api/v1/admin/schedules/:scheduleId/status</code>
                </p>
              </div>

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
                  onChange={(e) => setNextScheduleStatus(e.target.value as ScheduleStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                >
                  {SCHEDULE_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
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

            <form
              onSubmit={handleUpdateGearStock}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div>
                <h3 className="flex items-center gap-1.5 text-base font-bold text-slate-900">
                  <Wrench className="h-4 w-4 text-slate-500" />
                  Update Stok Gear
                </h3>
                <p className="text-xs text-slate-500">
                  <code>PATCH /api/v1/admin/gear-stock</code>
                </p>
              </div>

              {gearError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{gearError}</span>
                </div>
              )}

              {gearSuccess && (
                <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{gearSuccess}</span>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  schedule_id
                </label>
                <input
                  type="text"
                  required
                  value={gearScheduleId}
                  onChange={(e) => setGearScheduleId(e.target.value)}
                  placeholder="sch_..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">gear_id</label>
                <input
                  type="text"
                  required
                  value={gearId}
                  onChange={(e) => setGearId(e.target.value)}
                  placeholder="gear_..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  stock_total (0–1000)
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  max={1000}
                  value={gearStockTotal}
                  onChange={(e) => setGearStockTotal(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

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

      {/* TAB: KATALOG EKSPEDISI */}
      {subTab === 'expeditions' && (
        <div className="space-y-4">
          <form
            onSubmit={handleExpFilterSubmit}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-5"
          >
            <div className="relative md:col-span-2">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={expQInput}
                onChange={(e) => setExpQInput(e.target.value)}
                placeholder="Cari judul, jalur, gunung, provinsi..."
                className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm outline-none focus:border-emerald-500"
              />
            </div>

            <select
              value={expDifficultyInput}
              onChange={(e) => setExpDifficultyInput(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
            >
              <option value="">Semua Level</option>
              <option value="easy">easy</option>
              <option value="moderate">moderate</option>
              <option value="hard">hard</option>
            </select>

            <select
              value={expSortInput}
              onChange={(e) => setExpSortInput(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
            >
              <option value="popular">Urut: Populer</option>
              <option value="price_asc">Urut: Termurah</option>
              <option value="nearest_date">Urut: Terdekat</option>
            </select>

            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                Filter
              </button>
              <button
                type="button"
                onClick={handleExpFilterReset}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Reset
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 md:col-span-5">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <label htmlFor="exp-month">Bulan jadwal:</label>
                <input
                  id="exp-month"
                  type="month"
                  value={expMonthInput}
                  onChange={(e) => setExpMonthInput(e.target.value)}
                  className="rounded-md border border-slate-300 px-2 py-1 text-xs outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setExpShowRaw((v) => !v)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {expShowRaw ? 'Tutup Raw JSON' : 'Lihat Raw JSON'}
                </button>
                <button
                  type="button"
                  disabled={expLoading}
                  onClick={handleRefreshExpeditions}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${expLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
            </div>
          </form>

          {expError && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{expError}</span>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full min-w-225 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                  <tr>
                    <th className="px-5 py-3">Ekspedisi &amp; Jalur</th>
                    <th className="px-5 py-3">Gunung / Lokasi</th>
                    <th className="px-5 py-3">Level &amp; Durasi</th>
                    <th className="px-5 py-3 text-right">Harga Dasar</th>
                    <th className="px-5 py-3">Rating</th>
                    <th className="px-5 py-3">Status Jalur</th>
                    <th className="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {expLoading && (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                        Memuat katalog ekspedisi...
                      </td>
                    </tr>
                  )}
                  {!expLoading && expeditions.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                        Tidak ada ekspedisi yang cocok.
                      </td>
                    </tr>
                  )}
                  {!expLoading &&
                    expeditions.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3">
                          <div className="font-semibold text-slate-900">{item.title}</div>
                          <div className="text-xs text-slate-500">
                            {item.route_name ?? '-'} &middot;{' '}
                            <span className="font-mono text-slate-400">{item.id}</span>
                          </div>
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-700">
                          <div className="font-medium">{item.mountain_name ?? '-'}</div>
                          <div className="text-slate-400">
                            {[item.province, item.region].filter(Boolean).join(', ') || '-'}
                            {item.elevation_m !== null ? ` · ${item.elevation_m} mdpl` : ''}
                          </div>
                        </td>
                        <td className="px-5 py-3 text-xs">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 font-semibold ${
                              DIFFICULTY_BADGE_STYLE[item.difficulty] ??
                              'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {item.difficulty}
                          </span>
                          <div className="mt-1 text-slate-500">
                            {item.duration_days ?? '-'}H{item.duration_nights ?? '-'}M
                            {item.distance_km !== null ? ` · ${item.distance_km} km` : ''}
                          </div>
                        </td>
                        <td className="px-5 py-3 text-right font-semibold text-slate-900">
                          {formatIdr(item.base_price_idr)}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-700">
                          {item.rating_avg !== null ? item.rating_avg.toFixed(1) : '-'}
                          <div className="text-slate-400">{item.review_count ?? 0} ulasan</div>
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              TRAIL_BADGE_STYLE[item.trail_status] ??
                              'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {item.trail_status}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openTrailModal(item)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Flag className="h-3.5 w-3.5" />
                              Jalur
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setExpId(item.id);
                                  setSubTab('schedules');
                                }}
                                className="rounded-md bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                              >
                                Jadwal
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            {!expLoading && expCursor && (
              <div className="border-t border-slate-100 p-4 text-center">
                <button
                  type="button"
                  disabled={expLoadingMore}
                  onClick={() => void handleLoadMoreExpeditions()}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {expLoadingMore ? 'Memuat...' : 'Muat Lebih Banyak'}
                </button>
              </div>
            )}
          </div>

          {expShowRaw && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900 shadow-xs">
              <div className="border-b border-slate-700 px-4 py-2 font-mono text-xs text-slate-300">
                Raw JSON — GET /expeditions
              </div>
              <pre className="max-h-[55vh] overflow-auto p-4 font-mono text-xs text-slate-100">
                {expLoading ? 'Memuat...' : JSON.stringify(expeditionsRaw, null, 2)}
              </pre>
            </div>
          )}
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
          onClick={closeCoverModal}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {coverError && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{coverError}</span>
        </div>
      )}

      {/* Upload langsung ke R2 */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Upload Gambar Langsung (JPG / PNG / WebP, maks 5 MB)
          </label>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => handleCoverFileChange(e.target.files?.[0] ?? null)}
            className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-emerald-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-emerald-700"
          />
        </div>

        {(coverPreviewUrl || buildUploadUrl(editingMountain.cover_r2_key)) && (
          <img
            src={coverPreviewUrl ?? buildUploadUrl(editingMountain.cover_r2_key) ?? undefined}
            alt="Preview cover"
            className="h-40 w-full rounded-lg border border-slate-200 bg-white object-cover"
          />
        )}

        <button
          type="button"
          disabled={!coverFile || coverSaving}
          onClick={() => void handleUploadCoverFile()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          <Upload className="h-4 w-4" />
          {coverSaving ? 'Mengupload...' : 'Upload & Simpan Cover'}
        </button>
      </div>

      {/* Fallback manual / hapus cover */}
      <details className="mt-4 rounded-lg border border-slate-200 p-3">
        <summary className="cursor-pointer text-xs font-semibold text-slate-600">
          Opsi lanjutan: isi atau hapus cover_r2_key manual
        </summary>
        <form onSubmit={handleSaveCover} className="mt-3 space-y-3">
          <input
            type="text"
            value={coverKeyInput}
            onChange={(e) => setCoverKeyInput(e.target.value)}
            placeholder="Kosongkan untuk menghapus cover"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs outline-none focus:border-emerald-500"
          />
          {isCoverPreviewValid && (
            <img
              src={buildUploadUrl(trimmedCoverPreview) ?? undefined}
              alt="Preview R2 key"
              className="h-28 w-full rounded-lg border border-slate-200 object-cover"
            />
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={closeCoverModal}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={coverSaving}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {coverSaving ? 'Menyimpan...' : 'Simpan Key / Hapus'}
            </button>
          </div>
        </form>
      </details>
    </div>
  </div>
)}

      {/* MODAL: TRAIL STATUS */}
      {trailTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Update Status Jalur</h3>
                <p className="text-xs text-slate-500">{trailTarget.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setTrailTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {trailError && (
              <div className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{trailError}</span>
              </div>
            )}

            <form onSubmit={handleSaveTrailStatus} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Status Jalur
                </label>
                <select
                  value={trailStatus}
                  onChange={(e) => setTrailStatus(e.target.value as TrailStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                >
                  {TRAIL_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Sumber Informasi (2–120 karakter)
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={trailSource}
                  onChange={(e) => setTrailSource(e.target.value)}
                  placeholder="Basecamp Patak Banteng / BMKG"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Alasan / Catatan (opsional, maks 300 karakter)
                </label>
                <textarea
                  rows={3}
                  maxLength={300}
                  value={trailReason}
                  onChange={(e) => setTrailReason(e.target.value)}
                  placeholder="Contoh: Angin kencang di puncak, pendakian sementara dibatasi."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTrailTarget(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={trailSaving}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {trailSaving ? 'Menyimpan...' : 'Simpan Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}