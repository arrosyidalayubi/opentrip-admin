import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Globe,
  Loader2,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { ApiError, apiRequest, formatApiError } from '../lib/api';
import type {
  AdminExpeditionDetail,
  CreateExpeditionPayload,
  ExpeditionDifficulty,
  ExpeditionTimezone,
  GearCategory,
  GearItem,
  GuideItem,
  MountainItem,
  RescueRole,
  UpdateExpeditionPayload,
  WaypointKind,
} from '../types';

interface ExpeditionEditorModalProps {
  expeditionId: string | null;
  mountains: MountainItem[];
  onClose: () => void;
  onSaved: () => void;
  onUnauthorized: () => void;
}

type EditorTab = 'info' | 'itinerary' | 'waypoints' | 'rescue' | 'gear_req';

const WAYPOINT_KINDS: WaypointKind[] = [
  'gate',
  'post',
  'water',
  'camp',
  'junction',
  'summit',
  'signal',
];
const RESCUE_ROLES: RescueRole[] = ['sar', 'ranger', 'basecamp', 'medical'];
const GEAR_CATEGORIES: GearCategory[] = [
  'sleep',
  'apparel',
  'pack',
  'shelter',
  'safety',
  'lighting',
  'other',
];

interface InfoFormState {
  title: string;
  slug: string;
  mountain_id: string;
  lead_guide_id: string;
  route_name: string;
  difficulty: ExpeditionDifficulty;
  duration_days: string;
  duration_nights: string;
  distance_km: string;
  elevation_gain_m: string;
  meeting_point: string;
  timezone: ExpeditionTimezone;
  base_price_idr: string;
  inclusionsText: string;
  exclusionsText: string;
  is_published: boolean;
}

interface ItineraryDraft {
  day_number: string;
  title: string;
  description: string;
  start_elevation_m: string;
  end_elevation_m: string;
  camp_name: string;
  distance_km: string;
}

interface WaypointDraft {
  name: string;
  kind: WaypointKind;
  latitude: string;
  longitude: string;
  elevation_m: string;
  has_signal: boolean;
  note: string;
}

interface RescueDraft {
  role: RescueRole;
  name: string;
  phone_e164: string;
  description: string;
}

interface GearReqDraft {
  id?: string;
  gear_id: string;
  title: string;
  spec_label: string;
  category: GearCategory;
  is_required: boolean;
}

function splitLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const next = index + delta;
  if (next < 0 || next >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(index, 1);
  copy.splice(next, 0, item);
  return copy;
}

function optInt(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isInteger(n) ? n : Number.NaN;
}

function optFloat(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : Number.NaN;
}

export function ExpeditionEditorModal({
  expeditionId,
  mountains,
  onClose,
  onSaved,
  onUnauthorized,
}: ExpeditionEditorModalProps) {
  const [activeExpId, setActiveExpId] = useState<string | null>(expeditionId);
  const [tab, setTab] = useState<EditorTab>('info');
  const [settledExpId, setSettledExpId] = useState<string | null>(null);
  const loading = Boolean(activeExpId && settledExpId !== activeExpId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const [guides, setGuides] = useState<GuideItem[]>([]);
  const [gears, setGears] = useState<GearItem[]>([]);

  const [info, setInfo] = useState<InfoFormState>(() => ({
    title: '',
    slug: '',
    mountain_id: mountains[0]?.id ?? '',
    lead_guide_id: '',
    route_name: '',
    difficulty: 'moderate',
    duration_days: '2',
    duration_nights: '1',
    distance_km: '',
    elevation_gain_m: '',
    meeting_point: '',
    timezone: 'Asia/Jakarta',
    base_price_idr: '0',
    inclusionsText: '',
    exclusionsText: '',
    is_published: false,
  }));

  const [itinerary, setItinerary] = useState<ItineraryDraft[]>([]);
  const [waypoints, setWaypoints] = useState<WaypointDraft[]>([]);
  const [rescue, setRescue] = useState<RescueDraft[]>([]);
  const [gearReqs, setGearReqs] = useState<GearReqDraft[]>([]);

  // Ambil daftar guide & gear untuk dropdown
  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<GuideItem[]>('/admin/guides').catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) throw err;
        return [] as GuideItem[];
      }),
      apiRequest<GearItem[]>('/admin/gears?include_inactive=false').catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) throw err;
        return [] as GearItem[];
      }),
    ])
      .then(([guideRows, gearRows]) => {
        if (!active) return;
        setGuides(Array.isArray(guideRows) ? guideRows : []);
        setGears(Array.isArray(gearRows) ? gearRows : []);
      })
      .catch((err: unknown) => {
        if (active && err instanceof ApiError && err.status === 401) {
          onUnauthorized();
        }
      });

    return () => {
      active = false;
    };
  }, [onUnauthorized]);

  // Ambil detail ekspedisi kalau lagi mode Edit
  useEffect(() => {
    if (!activeExpId) return;
    let active = true;

    apiRequest<AdminExpeditionDetail>(`/admin/expeditions/${encodeURIComponent(activeExpId)}`)
      .then((res) => {
        if (!active) return;
        const e = res.expedition;
        const diff: ExpeditionDifficulty =
          e.difficulty === 'easy' || e.difficulty === 'hard' ? e.difficulty : 'moderate';
        const tz: ExpeditionTimezone =
          e.timezone === 'Asia/Jakarta' || e.timezone === 'Asia/Jayapura'
            ? e.timezone
            : 'Asia/Makassar';

        setInfo({
          title: e.title,
          slug: e.slug,
          mountain_id: e.mountain_id ?? mountains[0]?.id ?? '',
          lead_guide_id: e.lead_guide_id ?? '',
          route_name: e.route_name ?? '',
          difficulty: diff,
          duration_days: String(e.duration_days ?? 1),
          duration_nights: String(e.duration_nights ?? 0),
          distance_km: e.distance_km !== null ? String(e.distance_km) : '',
          elevation_gain_m: e.elevation_gain_m !== null ? String(e.elevation_gain_m) : '',
          meeting_point: e.meeting_point ?? '',
          timezone: tz,
          base_price_idr: String(e.base_price_idr ?? 0),
          inclusionsText: (e.inclusions ?? []).join('\n'),
          exclusionsText: (e.exclusions ?? []).join('\n'),
          is_published: Boolean(e.is_published),
        });

        setItinerary(
          res.itinerary_days.map((d) => ({
            day_number: String(d.day_number),
            title: d.title,
            description: d.description,
            start_elevation_m:
              d.start_elevation_m !== null ? String(d.start_elevation_m) : '',
            end_elevation_m: d.end_elevation_m !== null ? String(d.end_elevation_m) : '',
            camp_name: d.camp_name ?? '',
            distance_km: d.distance_km !== null ? String(d.distance_km) : '',
          }))
        );

        setWaypoints(
          res.waypoints.map((w) => ({
            name: w.name,
            kind: w.kind,
            latitude: String(w.latitude),
            longitude: String(w.longitude),
            elevation_m: w.elevation_m !== null ? String(w.elevation_m) : '',
            has_signal: Boolean(w.has_signal),
            note: w.note ?? '',
          }))
        );

        setRescue(
          res.rescue_contacts.map((rc) => ({
            role: rc.role,
            name: rc.name,
            phone_e164: rc.phone_e164,
            description: rc.description ?? '',
          }))
        );

        setGearReqs(
          res.gear_requirements.map((gr) => ({
            id: gr.id,
            gear_id: gr.gear_id ?? '',
            title: gr.title,
            spec_label: gr.spec_label ?? '',
            category: gr.category,
            is_required: Boolean(gr.is_required),
          }))
        );
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setError(formatApiError(err, 'Gagal memuat detail ekspedisi'));
      })
      .finally(() => {
        if (active) setSettledExpId(activeExpId);
      });

    return () => {
      active = false;
    };
  }, [activeExpId, mountains, onUnauthorized]);

  function switchTab(next: EditorTab) {
    setError(null);
    setNotice(null);
    setTab(next);
  }

  async function handleSaveInfo(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const days = Number(info.duration_days);
    const nights = Number(info.duration_nights);
    const dist = Number(info.distance_km);
    const elevGain = Number(info.elevation_gain_m);
    const price = Number(info.base_price_idr);

    if (!info.mountain_id) {
      setError('Pilih gunung terlebih dulu.');
      return;
    }
    if (!Number.isInteger(days) || days < 1 || days > 30) {
      setError('Durasi hari wajib bilangan bulat 1–30.');
      return;
    }
    if (!Number.isInteger(nights) || nights < 0 || nights > 29) {
      setError('Durasi malam wajib bilangan bulat 0–29.');
      return;
    }
    if (!Number.isFinite(dist) || dist <= 0 || dist > 500) {
      setError('Jarak tempuh wajib lebih dari 0 dan maksimal 500 km.');
      return;
    }
    if (!Number.isInteger(elevGain) || elevGain < 0 || elevGain > 10000) {
      setError('Elevation gain wajib bilangan bulat 0–10000 m.');
      return;
    }
    if (!Number.isInteger(price) || price < 0) {
      setError('Harga dasar wajib bilangan bulat 0 atau lebih.');
      return;
    }

    const slugTrimmed = info.slug.trim();
    if (slugTrimmed && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slugTrimmed)) {
      setError('Slug hanya boleh huruf kecil, angka, dan tanda hubung.');
      return;
    }

    setSaving(true);
    try {
      if (activeExpId) {
        const payload: UpdateExpeditionPayload = {
          ...(slugTrimmed ? { slug: slugTrimmed } : {}),
          mountain_id: info.mountain_id,
          lead_guide_id: info.lead_guide_id || null,
          title: info.title.trim(),
          route_name: info.route_name.trim(),
          difficulty: info.difficulty,
          duration_days: days,
          duration_nights: nights,
          distance_km: dist,
          elevation_gain_m: elevGain,
          meeting_point: info.meeting_point.trim(),
          timezone: info.timezone,
          base_price_idr: price,
          inclusions: splitLines(info.inclusionsText),
          exclusions: splitLines(info.exclusionsText),
          is_published: info.is_published,
        };
        await apiRequest(`/admin/expeditions/${encodeURIComponent(activeExpId)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setNotice('Info ekspedisi berhasil disimpan.');
        onSaved();
      } else {
        const payload: CreateExpeditionPayload = {
          ...(slugTrimmed ? { slug: slugTrimmed } : {}),
          mountain_id: info.mountain_id,
          lead_guide_id: info.lead_guide_id || null,
          title: info.title.trim(),
          route_name: info.route_name.trim(),
          difficulty: info.difficulty,
          duration_days: days,
          duration_nights: nights,
          distance_km: dist,
          elevation_gain_m: elevGain,
          meeting_point: info.meeting_point.trim(),
          timezone: info.timezone,
          base_price_idr: price,
          inclusions: splitLines(info.inclusionsText),
          exclusions: splitLines(info.exclusionsText),
          is_published: info.is_published,
        };
        const created = await apiRequest<{ id: string }>(
          '/admin/expeditions',
          { method: 'POST', body: JSON.stringify(payload) }
        );
        setActiveExpId(created.id);
        setNotice('Ekspedisi dibuat. Sekarang tab Itinerary, Waypoints, Rescue, dan Syarat Alat udah kebuka.');
        onSaved();
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(formatApiError(err, 'Gagal menyimpan info ekspedisi'));
    } finally {
      setSaving(false);
    }
  }

  async function handleTogglePublish() {
    if (!activeExpId) return;
    const nextState = !info.is_published;
    setSaving(true);
    setError(null);
    setNotice(null);
    setWarnings([]);
    try {
      const res = await apiRequest<{ is_published: boolean; warnings: string[] }>(
        `/admin/expeditions/${encodeURIComponent(activeExpId)}/publish`,
        {
          method: 'PATCH',
          body: JSON.stringify({ is_published: nextState }),
        }
      );
      setInfo((prev) => ({ ...prev, is_published: res.is_published }));
      setWarnings(res.warnings ?? []);
      setNotice(
        res.is_published
          ? 'Ekspedisi sekarang tayang di katalog.'
          : 'Ekspedisi dikembalikan ke draft.'
      );
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(formatApiError(err, 'Gagal mengubah status tayang'));
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveItinerary() {
    if (!activeExpId) return;
    setError(null);
    setNotice(null);

    const seen = new Set<number>();
    const daysPayload = [];
    for (const d of itinerary) {
      const dayNum = Number(d.day_number);
      const startElev = optInt(d.start_elevation_m);
      const endElev = optInt(d.end_elevation_m);
      const dist = optFloat(d.distance_km);

      if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 30) {
        setError('Nomor hari wajib bilangan bulat 1–30.');
        return;
      }
      if (seen.has(dayNum)) {
        setError(`Nomor hari ${dayNum} duplikat.`);
        return;
      }
      seen.add(dayNum);

      if (d.title.trim().length < 2 || d.description.trim().length < 2) {
        setError(`Judul dan deskripsi Hari ${dayNum} minimal 2 karakter.`);
        return;
      }
      if (Number.isNaN(startElev) || Number.isNaN(endElev)) {
        setError(`Elevasi Hari ${dayNum} tidak valid.`);
        return;
      }
      if (Number.isNaN(dist)) {
        setError(`Jarak tempuh Hari ${dayNum} tidak valid.`);
        return;
      }

      daysPayload.push({
        day_number: dayNum,
        title: d.title.trim(),
        description: d.description.trim(),
        start_elevation_m: startElev,
        end_elevation_m: endElev,
        camp_name: d.camp_name.trim() || null,
        distance_km: dist,
      });
    }

    setSaving(true);
    try {
      await apiRequest(`/admin/expeditions/${encodeURIComponent(activeExpId)}/itinerary`, {
        method: 'PUT',
        body: JSON.stringify({ days: daysPayload }),
      });
      setNotice('Itinerary harian tersimpan.');
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(formatApiError(err, 'Gagal menyimpan itinerary'));
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveWaypoints() {
    if (!activeExpId) return;
    setError(null);
    setNotice(null);

    const payload = [];
    for (let i = 0; i < waypoints.length; i++) {
      const w = waypoints[i];
      const lat = Number(w.latitude);
      const lng = Number(w.longitude);
      const elev = optInt(w.elevation_m);
      if (w.name.trim().length < 2) {
        setError(`Nama waypoint baris ${i + 1} minimal 2 karakter.`);
        return;
      }
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
        setError(`Latitude waypoint "${w.name}" tidak valid.`);
        return;
      }
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
        setError(`Longitude waypoint "${w.name}" tidak valid.`);
        return;
      }
      if (Number.isNaN(elev)) {
        setError(`Elevasi waypoint "${w.name}" tidak valid.`);
        return;
      }
      payload.push({
        name: w.name.trim(),
        kind: w.kind,
        latitude: lat,
        longitude: lng,
        elevation_m: elev,
        has_signal: w.has_signal,
        note: w.note.trim() || null,
        sort_order: i + 1,
      });
    }

    setSaving(true);
    try {
      await apiRequest(`/admin/expeditions/${encodeURIComponent(activeExpId)}/waypoints`, {
        method: 'PUT',
        body: JSON.stringify({ waypoints: payload }),
      });
      setNotice('Waypoints peta tersimpan.');
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(formatApiError(err, 'Gagal menyimpan waypoints'));
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveRescue() {
    if (!activeExpId) return;
    setError(null);
    setNotice(null);

    const payload = [];
    for (let i = 0; i < rescue.length; i++) {
      const rc = rescue[i];
      const phone = rc.phone_e164.trim();
      if (rc.name.trim().length < 2) {
        setError(`Nama kontak baris ${i + 1} minimal 2 karakter.`);
        return;
      }
      if (!/^\+?[0-9]{3,16}$/.test(phone)) {
        setError(`Nomor "${phone}" tidak valid (contoh: 115 atau +6281234567890).`);
        return;
      }
      payload.push({
        role: rc.role,
        name: rc.name.trim(),
        phone_e164: phone,
        description: rc.description.trim() || null,
        sort_order: i + 1,
      });
    }

    setSaving(true);
    try {
      await apiRequest(
        `/admin/expeditions/${encodeURIComponent(activeExpId)}/rescue-contacts`,
        {
          method: 'PUT',
          body: JSON.stringify({ contacts: payload }),
        }
      );
      setNotice('Kontak darurat tersimpan.');
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(formatApiError(err, 'Gagal menyimpan kontak darurat'));
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveGearReqs() {
    if (!activeExpId) return;
    setError(null);
    setNotice(null);

    const payload = [];
    for (let i = 0; i < gearReqs.length; i++) {
      const gr = gearReqs[i];
      if (gr.title.trim().length < 2) {
        setError(`Nama syarat alat baris ${i + 1} minimal 2 karakter.`);
        return;
      }
      payload.push({
        ...(gr.id ? { id: gr.id } : {}),
        gear_id: gr.gear_id || null,
        title: gr.title.trim(),
        spec_label: gr.spec_label.trim() || null,
        category: gr.category,
        is_required: gr.is_required,
        sort_order: i + 1,
      });
    }

    setSaving(true);
    try {
      const updated = await apiRequest<
        Array<{
          id: string;
          gear_id: string | null;
          title: string;
          spec_label: string | null;
          category: GearCategory;
          is_required: number | boolean;
        }>
      >(`/admin/expeditions/${encodeURIComponent(activeExpId)}/gear-requirements`, {
        method: 'PUT',
        body: JSON.stringify({ requirements: payload }),
      });
      setGearReqs(
        updated.map((gr) => ({
          id: gr.id,
          gear_id: gr.gear_id ?? '',
          title: gr.title,
          spec_label: gr.spec_label ?? '',
          category: gr.category,
          is_required: Boolean(gr.is_required),
        }))
      );
      setNotice('Syarat perlengkapan tersimpan.');
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(formatApiError(err, 'Gagal menyimpan syarat perlengkapan'));
    } finally {
      setSaving(false);
    }
  }

  const tabs: { key: EditorTab; label: string; disabled?: boolean }[] = [
    { key: 'info', label: 'Info Dasar' },
    { key: 'itinerary', label: `Itinerary (${itinerary.length})`, disabled: !activeExpId },
    { key: 'waypoints', label: `Waypoints (${waypoints.length})`, disabled: !activeExpId },
    { key: 'rescue', label: `Kontak Darurat (${rescue.length})`, disabled: !activeExpId },
    { key: 'gear_req', label: `Syarat Alat (${gearReqs.length})`, disabled: !activeExpId },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div className="min-w-0">
            <h3 className="truncate text-lg font-bold text-slate-900">
              {activeExpId ? `Kelola Ekspedisi` : 'Tambah Ekspedisi Baru'}
            </h3>
            {activeExpId && (
              <p className="truncate text-xs text-slate-500">
                {info.title || activeExpId} &middot;{' '}
                <span className={info.is_published ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
                  {info.is_published ? 'Tayang' : 'Draft'}
                </span>
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {activeExpId && (
              <button
                type="button"
                disabled={saving || loading}
                onClick={() => void handleTogglePublish()}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                  info.is_published
                    ? 'border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                {info.is_published ? 'Jadikan Draft' : 'Tayangkan'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Sub-tab bar */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-slate-200 bg-slate-50 px-6 py-2.5">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              disabled={t.disabled}
              onClick={() => switchTab(t.key)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === t.key
                  ? 'bg-slate-900 text-white'
                  : t.disabled
                    ? 'cursor-not-allowed text-slate-300'
                    : 'bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {warnings.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
              <div className="font-semibold">Catatan kelengkapan:</div>
              <ul className="mt-1 list-disc pl-4">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat detail ekspedisi...
            </div>
          ) : (
            <>
              {/* TAB 1: INFO DASAR */}
              {tab === 'info' && (
                <form id="exp-info-form" onSubmit={handleSaveInfo} className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Judul Ekspedisi *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={160}
                        value={info.title}
                        onChange={(e) => setInfo({ ...info, title: e.target.value })}
                        placeholder="Ekspedisi Puncak Prau via Patak Banteng"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Gunung *
                      </label>
                      <select
                        required
                        value={info.mountain_id}
                        onChange={(e) => setInfo({ ...info, mountain_id: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                      >
                        <option value="">-- pilih gunung --</option>
                        {mountains.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.province ?? '-'})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Pemandu Utama (opsional)
                      </label>
                      <select
                        value={info.lead_guide_id}
                        onChange={(e) => setInfo({ ...info, lead_guide_id: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                      >
                        <option value="">-- belum ditentukan --</option>
                        {guides
                          .filter((g) => g.is_active !== false || g.id === info.lead_guide_id)
                          .map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.display_name}
                              {g.nickname ? ` (${g.nickname})` : ''}
                              {g.is_active === false ? ' [nonaktif]' : ''}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Nama Jalur *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={160}
                        value={info.route_name}
                        onChange={(e) => setInfo({ ...info, route_name: e.target.value })}
                        placeholder="Patak Banteng - Bukit Teletubbies"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Slug (opsional)
                      </label>
                      <input
                        type="text"
                        value={info.slug}
                        onChange={(e) => setInfo({ ...info, slug: e.target.value })}
                        placeholder="Otomatis dari judul jika kosong"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Tingkat Kesulitan *
                      </label>
                      <select
                        value={info.difficulty}
                        onChange={(e) =>
                          setInfo({ ...info, difficulty: e.target.value as ExpeditionDifficulty })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                      >
                        <option value="easy">Easy (Pemula)</option>
                        <option value="moderate">Moderate (Menengah)</option>
                        <option value="hard">Hard (Berat)</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Zona Waktu *
                      </label>
                      <select
                        value={info.timezone}
                        onChange={(e) =>
                          setInfo({ ...info, timezone: e.target.value as ExpeditionTimezone })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                      >
                        <option value="Asia/Jakarta">WIB (Asia/Jakarta)</option>
                        <option value="Asia/Makassar">WITA (Asia/Makassar)</option>
                        <option value="Asia/Jayapura">WIT (Asia/Jayapura)</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Hari *
                        </label>
                        <input
                          type="number"
                          required
                          min={1}
                          max={30}
                          value={info.duration_days}
                          onChange={(e) => setInfo({ ...info, duration_days: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Malam *
                        </label>
                        <input
                          type="number"
                          required
                          min={0}
                          max={29}
                          value={info.duration_nights}
                          onChange={(e) => setInfo({ ...info, duration_nights: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Jarak (km) *
                        </label>
                        <input
                          type="number"
                          required
                          step="any"
                          min={0.1}
                          max={500}
                          value={info.distance_km}
                          onChange={(e) => setInfo({ ...info, distance_km: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Gain (m) *
                        </label>
                        <input
                          type="number"
                          required
                          min={0}
                          max={10000}
                          value={info.elevation_gain_m}
                          onChange={(e) => setInfo({ ...info, elevation_gain_m: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Titik Kumpul *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={200}
                        value={info.meeting_point}
                        onChange={(e) => setInfo({ ...info, meeting_point: e.target.value })}
                        placeholder="Basecamp Patak Banteng, Dieng"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Harga Dasar (IDR) *
                      </label>
                      <input
                        type="number"
                        required
                        min={0}
                        step={1000}
                        value={info.base_price_idr}
                        onChange={(e) => setInfo({ ...info, base_price_idr: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Termasuk (1 baris = 1 poin)
                      </label>
                      <textarea
                        rows={4}
                        value={info.inclusionsText}
                        onChange={(e) => setInfo({ ...info, inclusionsText: e.target.value })}
                        placeholder={'Tiket & SIMAKSI\nPemandu lokal\nMakan 3x sehari'}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Tidak Termasuk (1 baris = 1 poin)
                      </label>
                      <textarea
                        rows={4}
                        value={info.exclusionsText}
                        onChange={(e) => setInfo({ ...info, exclusionsText: e.target.value })}
                        placeholder={'Transport ke basecamp\nPerlengkapan pribadi\nTip pemandu'}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={info.is_published}
                      onChange={(e) => setInfo({ ...info, is_published: e.target.checked })}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                    />
                    Langsung tayangkan di katalog setelah disimpan
                  </label>
                </form>
              )}

              {/* TAB 2: ITINERARY */}
              {tab === 'itinerary' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-500">
                      Rencana perjalanan per hari untuk halaman detail ekspedisi.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setItinerary((prev) => [
                          ...prev,
                          {
                            day_number: String(
                              prev.reduce((max, d) => Math.max(max, Number(d.day_number) || 0), 0) + 1
                            ),
                            title: '',
                            description: '',
                            start_elevation_m: '',
                            end_elevation_m: '',
                            camp_name: '',
                            distance_km: '',
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambah Hari
                    </button>
                  </div>

                  {itinerary.length === 0 && (
                    <p className="rounded-lg border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500">
                      Belum ada itinerary harian.
                    </p>
                  )}

                  {itinerary.map((d, idx) => (
                    <div
                      key={idx}
                      className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-700">Hari ke-</span>
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={d.day_number}
                            onChange={(e) =>
                              setItinerary((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, day_number: e.target.value } : row
                                )
                              )
                            }
                            className="w-16 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs outline-none focus:border-emerald-500"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setItinerary((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-md p-1 text-red-600 hover:bg-red-50"
                          title="Hapus hari"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <input
                        type="text"
                        placeholder="Judul (cth: Basecamp ke Pos 3)"
                        value={d.title}
                        onChange={(e) =>
                          setItinerary((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, title: e.target.value } : row
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-emerald-500"
                      />

                      <textarea
                        rows={2}
                        placeholder="Deskripsi aktivitas hari tersebut..."
                        value={d.description}
                        onChange={(e) =>
                          setItinerary((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, description: e.target.value } : row
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-emerald-500"
                      />

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <input
                          type="number"
                          placeholder="Elev awal (m)"
                          value={d.start_elevation_m}
                          onChange={(e) =>
                            setItinerary((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, start_elevation_m: e.target.value } : row
                              )
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                        />
                        <input
                          type="number"
                          placeholder="Elev akhir (m)"
                          value={d.end_elevation_m}
                          onChange={(e) =>
                            setItinerary((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, end_elevation_m: e.target.value } : row
                              )
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                        />
                        <input
                          type="text"
                          placeholder="Lokasi camp"
                          value={d.camp_name}
                          onChange={(e) =>
                            setItinerary((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, camp_name: e.target.value } : row
                              )
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                        />
                        <input
                          type="number"
                          step="any"
                          placeholder="Jarak (km)"
                          value={d.distance_km}
                          onChange={(e) =>
                            setItinerary((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, distance_km: e.target.value } : row
                              )
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* TAB 3: WAYPOINTS */}
              {tab === 'waypoints' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-500">
                      Urutan titik jalur (gerbang, pos air, camp, puncak, sinyal).
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setWaypoints((prev) => [
                          ...prev,
                          {
                            name: '',
                            kind: 'post',
                            latitude: '',
                            longitude: '',
                            elevation_m: '',
                            has_signal: false,
                            note: '',
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambah Titik
                    </button>
                  </div>

                  {waypoints.length === 0 && (
                    <p className="rounded-lg border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500">
                      Belum ada waypoint peta.
                    </p>
                  )}

                  {waypoints.map((w, idx) => (
                    <div
                      key={idx}
                      className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-600">#{idx + 1}</span>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => setWaypoints((prev) => moveItem(prev, idx, -1))}
                            className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === waypoints.length - 1}
                            onClick={() => setWaypoints((prev) => moveItem(prev, idx, 1))}
                            className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setWaypoints((prev) => prev.filter((_, i) => i !== idx))}
                            className="rounded p-1 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input
                          type="text"
                          placeholder="Nama titik"
                          value={w.name}
                          onChange={(e) =>
                            setWaypoints((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, name: e.target.value } : row
                              )
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500 sm:col-span-2"
                        />
                        <select
                          value={w.kind}
                          onChange={(e) =>
                            setWaypoints((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, kind: e.target.value as WaypointKind }
                                  : row
                              )
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                        >
                          {WAYPOINT_KINDS.map((k) => (
                            <option key={k} value={k}>
                              {k}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <input
                          type="number"
                          step="any"
                          placeholder="Latitude"
                          value={w.latitude}
                          onChange={(e) =>
                            setWaypoints((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, latitude: e.target.value } : row
                              )
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                        />
                        <input
                          type="number"
                          step="any"
                          placeholder="Longitude"
                          value={w.longitude}
                          onChange={(e) =>
                            setWaypoints((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, longitude: e.target.value } : row
                              )
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                        />
                        <input
                          type="number"
                          placeholder="Elevasi (m)"
                          value={w.elevation_m}
                          onChange={(e) =>
                            setWaypoints((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, elevation_m: e.target.value } : row
                              )
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                        />
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={w.has_signal}
                            onChange={(e) =>
                              setWaypoints((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, has_signal: e.target.checked } : row
                                )
                              )
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                          />
                          Ada sinyal
                        </label>
                      </div>

                      <input
                        type="text"
                        placeholder="Catatan (opsional)"
                        value={w.note}
                        onChange={(e) =>
                          setWaypoints((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, note: e.target.value } : row
                            )
                          )
                        }
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* TAB 4: KONTAK DARURAT */}
              {tab === 'rescue' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-500">
                      Bisa pakai kode pendek seperti <code>115</code> atau format <code>+62...</code>.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setRescue((prev) => [
                          ...prev,
                          { role: 'basecamp', name: '', phone_e164: '', description: '' },
                        ])
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambah Kontak
                    </button>
                  </div>

                  {rescue.length === 0 && (
                    <p className="rounded-lg border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500">
                      Belum ada kontak darurat.
                    </p>
                  )}

                  {rescue.map((rc, idx) => (
                    <div
                      key={idx}
                      className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-600">#{idx + 1}</span>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => setRescue((prev) => moveItem(prev, idx, -1))}
                            className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === rescue.length - 1}
                            onClick={() => setRescue((prev) => moveItem(prev, idx, 1))}
                            className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRescue((prev) => prev.filter((_, i) => i !== idx))}
                            className="rounded p-1 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <select
                          value={rc.role}
                          onChange={(e) =>
                            setRescue((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, role: e.target.value as RescueRole } : row
                              )
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                        >
                          {RESCUE_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          placeholder="Nama instansi / pos"
                          value={rc.name}
                          onChange={(e) =>
                            setRescue((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, name: e.target.value } : row
                              )
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                        />
                        <input
                          type="text"
                          placeholder="115 atau +62812..."
                          value={rc.phone_e164}
                          onChange={(e) =>
                            setRescue((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, phone_e164: e.target.value } : row
                              )
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-emerald-500"
                        />
                      </div>

                      <input
                        type="text"
                        placeholder="Keterangan layanan (opsional)"
                        value={rc.description}
                        onChange={(e) =>
                          setRescue((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, description: e.target.value } : row
                            )
                          )
                        }
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* TAB 5: SYARAT PERLENGKAPAN */}
              {tab === 'gear_req' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-500">
                      Checklist perlengkapan peserta. Item lama tetap terjaga biar nggak mutus link checklist booking.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setGearReqs((prev) => [
                          ...prev,
                          {
                            gear_id: '',
                            title: '',
                            spec_label: '',
                            category: 'other',
                            is_required: true,
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambah Syarat
                    </button>
                  </div>

                  {gearReqs.length === 0 && (
                    <p className="rounded-lg border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500">
                      Belum ada syarat perlengkapan.
                    </p>
                  )}

                  {gearReqs.map((gr, idx) => (
                    <div
                      key={gr.id ?? `new-${idx}`}
                      className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-600">#{idx + 1}</span>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => setGearReqs((prev) => moveItem(prev, idx, -1))}
                            className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === gearReqs.length - 1}
                            onClick={() => setGearReqs((prev) => moveItem(prev, idx, 1))}
                            className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setGearReqs((prev) => prev.filter((_, i) => i !== idx))}
                            className="rounded p-1 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input
                          type="text"
                          placeholder="Nama perlengkapan"
                          value={gr.title}
                          onChange={(e) =>
                            setGearReqs((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, title: e.target.value } : row
                              )
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                        />
                        <input
                          type="text"
                          placeholder="Spesifikasi (cth: -5°C Comfort)"
                          value={gr.spec_label}
                          onChange={(e) =>
                            setGearReqs((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, spec_label: e.target.value } : row
                              )
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                        />
                        <select
                          value={gr.category}
                          onChange={(e) =>
                            setGearReqs((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, category: e.target.value as GearCategory }
                                  : row
                              )
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                        >
                          {GEAR_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <select
                          value={gr.gear_id}
                          onChange={(e) =>
                            setGearReqs((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, gear_id: e.target.value } : row
                              )
                            )
                          }
                          className="min-w-52 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                        >
                          <option value="">-- tanpa tautan gear sewa --</option>
                          {gr.gear_id && !gears.some((g) => g.id === gr.gear_id) && (
                            <option value={gr.gear_id}>{gr.gear_id} (tersimpan)</option>
                          )}
                          {gears.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                              {g.spec_label ? ` (${g.spec_label})` : ''}
                            </option>
                          ))}
                        </select>

                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
                          <input
                            type="checkbox"
                            checked={gr.is_required}
                            onChange={(e) =>
                              setGearReqs((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, is_required: e.target.checked } : row
                                )
                              )
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                          />
                          Wajib dibawa
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Tutup
          </button>

          {tab === 'info' && (
            <button
              type="submit"
              form="exp-info-form"
              disabled={saving || loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Menyimpan...' : activeExpId ? 'Simpan Info' : 'Buat Ekspedisi'}
            </button>
          )}
          {tab === 'itinerary' && (
            <button
              type="button"
              disabled={saving || loading}
              onClick={() => void handleSaveItinerary()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Menyimpan...' : 'Simpan Itinerary'}
            </button>
          )}
          {tab === 'waypoints' && (
            <button
              type="button"
              disabled={saving || loading}
              onClick={() => void handleSaveWaypoints()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Menyimpan...' : 'Simpan Waypoints'}
            </button>
          )}
          {tab === 'rescue' && (
            <button
              type="button"
              disabled={saving || loading}
              onClick={() => void handleSaveRescue()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Menyimpan...' : 'Simpan Kontak'}
            </button>
          )}
          {tab === 'gear_req' && (
            <button
              type="button"
              disabled={saving || loading}
              onClick={() => void handleSaveGearReqs()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Menyimpan...' : 'Simpan Syarat Alat'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}