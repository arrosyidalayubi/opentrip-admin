import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  Copy,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api';
import type {
  AdminGuideItem,
  CreateGuidePayload,
  UpdateGuidePayload,
  UserRole,
} from '../types';

interface GuidesTabProps {
  role?: UserRole;
  onUnauthorized: () => void;
}

type GuideStatusFilter = 'all' | 'active' | 'inactive';
type GuideLinkFilter = 'all' | 'linked' | 'unlinked';

const PHONE_E164_REGEX = /^\+[1-9][0-9]{6,15}$/;
const PUBLIC_MEDIA_REGEX =
  /^(avatars|expeditions|mountains|gear)\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.(jpg|png|webp)$/;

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

function normalizeNullable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function GuidesTab({ role = 'admin', onUnauthorized }: GuidesTabProps) {
  const isAdmin = role === 'admin';

  const [guides, setGuides] = useState<AdminGuideItem[]>([]);
  const [loading, setLoading] = useState(isAdmin);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Filter client-side (GET /admin/guides mengembalikan array penuh)
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<GuideStatusFilter>('all');
  const [linkFilter, setLinkFilter] = useState<GuideLinkFilter>('all');

  // Modal state
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingGuide, setEditingGuide] = useState<AdminGuideItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  // Form fields
  const [displayName, setDisplayName] = useState('');
  const [nickname, setNickname] = useState('');
  const [phoneE164, setPhoneE164] = useState('');
  const [certification, setCertification] = useState('');
  const [experienceYears, setExperienceYears] = useState('0');
  const [tipBankInfo, setTipBankInfo] = useState('');
  const [tipQrisPayload, setTipQrisPayload] = useState('');
  const [avatarR2Key, setAvatarR2Key] = useState('');
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;

    apiRequest<AdminGuideItem[]>('/admin/guides')
      .then((res) => {
        if (!active) return;
        setGuides(Array.isArray(res) ? res : []);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setError(formatApiError(err, 'Gagal memuat daftar profil pemandu'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isAdmin, refreshKey, onUnauthorized]);

  useEffect(() => {
    if (!modalMode) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) {
        setModalMode(null);
        setEditingGuide(null);
        setFormError(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalMode, saving]);

  const stats = useMemo(() => {
    const total = guides.length;
    const activeCount = guides.filter((g) => g.is_active).length;
    const linkedCount = guides.filter((g) => Boolean(g.user_id)).length;
    const unlinkedCount = total - linkedCount;
    return { total, activeCount, linkedCount, unlinkedCount };
  }, [guides]);

  const filteredGuides = useMemo(() => {
    const q = search.trim().toLowerCase();
    return guides.filter((g) => {
      if (statusFilter === 'active' && !g.is_active) return false;
      if (statusFilter === 'inactive' && g.is_active) return false;
      if (linkFilter === 'linked' && !g.user_id) return false;
      if (linkFilter === 'unlinked' && g.user_id) return false;

      if (!q) return true;
      const haystack = [
        g.id,
        g.display_name,
        g.nickname ?? '',
        g.phone_e164,
        g.certification ?? '',
        g.user_full_name ?? '',
        g.user_email ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [guides, search, statusFilter, linkFilter]);

  function handleRefresh() {
    setLoading(true);
    setError(null);
    setRefreshKey((k) => k + 1);
  }

  function handleResetFilters() {
    setSearch('');
    setStatusFilter('all');
    setLinkFilter('all');
  }

  function openCreateModal() {
    setModalMode('create');
    setEditingGuide(null);
    setFormError(null);
    setCopiedId(false);
    setDisplayName('');
    setNickname('');
    setPhoneE164('');
    setCertification('');
    setExperienceYears('0');
    setTipBankInfo('');
    setTipQrisPayload('');
    setAvatarR2Key('');
    setIsActive(true);
  }

  function openEditModal(guide: AdminGuideItem) {
    setModalMode('edit');
    setEditingGuide(guide);
    setFormError(null);
    setCopiedId(false);
    setDisplayName(guide.display_name);
    setNickname(guide.nickname ?? '');
    setPhoneE164(guide.phone_e164);
    setCertification(guide.certification ?? '');
    setExperienceYears(String(guide.experience_years ?? 0));
    setTipBankInfo(guide.tip_bank_info ?? '');
    setTipQrisPayload(guide.tip_qris_payload ?? '');
    setAvatarR2Key(guide.avatar_r2_key ?? '');
    setIsActive(Boolean(guide.is_active));
  }

  function closeModal() {
    if (saving) return;
    setModalMode(null);
    setEditingGuide(null);
    setFormError(null);
  }

  async function handleCopyId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      setCopiedId(false);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);

    const nextDisplayName = displayName.trim();
    const nextPhone = phoneE164.trim();
    const nextNickname = normalizeNullable(nickname);
    const nextCertification = normalizeNullable(certification);
    const nextTipBank = normalizeNullable(tipBankInfo);
    const nextTipQris = normalizeNullable(tipQrisPayload);
    const nextAvatarKey = normalizeNullable(avatarR2Key);
    const parsedYears = Number(experienceYears.trim() === '' ? '0' : experienceYears);

    if (nextDisplayName.length < 2 || nextDisplayName.length > 120) {
      setFormError('Nama tampil wajib 2 sampai 120 karakter.');
      return;
    }
    if (!PHONE_E164_REGEX.test(nextPhone)) {
      setFormError('Nomor telepon wajib format E.164 (contoh: +6281234567890).');
      return;
    }
    if (!Number.isInteger(parsedYears) || parsedYears < 0 || parsedYears > 60) {
      setFormError('Pengalaman wajib angka bulat antara 0 sampai 60 tahun.');
      return;
    }
    if (nextNickname && nextNickname.length > 60) {
      setFormError('Nama panggilan maksimal 60 karakter.');
      return;
    }
    if (nextCertification && nextCertification.length > 160) {
      setFormError('Sertifikasi maksimal 160 karakter.');
      return;
    }
    if (nextTipBank && nextTipBank.length > 300) {
      setFormError('Info rekening tip maksimal 300 karakter.');
      return;
    }
    if (nextTipQris && nextTipQris.length > 2000) {
      setFormError('Payload QRIS tip maksimal 2000 karakter.');
      return;
    }
    if (nextAvatarKey && !PUBLIC_MEDIA_REGEX.test(nextAvatarKey)) {
      setFormError(
        'Format avatar_r2_key tidak valid. Gunakan avatars|expeditions|mountains|gear/<nama>.(jpg|png|webp).'
      );
      return;
    }

    if (modalMode === 'create') {
      const payload: CreateGuidePayload = {
        display_name: nextDisplayName,
        nickname: nextNickname,
        phone_e164: nextPhone,
        certification: nextCertification,
        experience_years: parsedYears,
        tip_bank_info: nextTipBank,
        tip_qris_payload: nextTipQris,
        avatar_r2_key: nextAvatarKey,
        is_active: isActive,
      };

      setSaving(true);
      try {
        await apiRequest<{ id: string }>('/admin/guides', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setModalMode(null);
        setEditingGuide(null);
        setNotice(`Profil pemandu "${nextDisplayName}" berhasil ditambahkan.`);
        setLoading(true);
        setError(null);
        setRefreshKey((k) => k + 1);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setFormError(formatApiError(err, 'Gagal menambahkan profil pemandu'));
      } finally {
        setSaving(false);
      }
      return;
    }

    if (modalMode === 'edit' && editingGuide) {
      const payload: UpdateGuidePayload = {};
      if (nextDisplayName !== editingGuide.display_name) payload.display_name = nextDisplayName;
      if (nextNickname !== (editingGuide.nickname ?? null)) payload.nickname = nextNickname;
      if (nextPhone !== editingGuide.phone_e164) payload.phone_e164 = nextPhone;
      if (nextCertification !== (editingGuide.certification ?? null)) {
        payload.certification = nextCertification;
      }
      if (parsedYears !== (editingGuide.experience_years ?? 0)) {
        payload.experience_years = parsedYears;
      }
      if (nextTipBank !== (editingGuide.tip_bank_info ?? null)) {
        payload.tip_bank_info = nextTipBank;
      }
      if (nextTipQris !== (editingGuide.tip_qris_payload ?? null)) {
        payload.tip_qris_payload = nextTipQris;
      }
      if (nextAvatarKey !== (editingGuide.avatar_r2_key ?? null)) {
        payload.avatar_r2_key = nextAvatarKey;
      }
      if (isActive !== Boolean(editingGuide.is_active)) {
        payload.is_active = isActive;
      }

      if (Object.keys(payload).length === 0) {
        setFormError('Tidak ada perubahan yang perlu disimpan.');
        return;
      }

      setSaving(true);
      try {
        await apiRequest<AdminGuideItem>(
          `/admin/guides/${encodeURIComponent(editingGuide.id)}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          }
        );
        setModalMode(null);
        setEditingGuide(null);
        setNotice(`Profil pemandu "${nextDisplayName}" berhasil diperbarui.`);
        setLoading(true);
        setError(null);
        setRefreshKey((k) => k + 1);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setFormError(formatApiError(err, 'Gagal memperbarui profil pemandu'));
      } finally {
        setSaving(false);
      }
    }
  }

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        Tab Profil Pemandu hanya dapat diakses oleh role admin.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-900">Profil Pemandu (Guides)</h3>
          <p className="text-sm text-slate-500">
            Lengkapi nama panggilan, sertifikasi, pengalaman, rekening/QRIS tip, dan status aktif
            pemandu. Akun pemandu dibuat otomatis dari menu Pengguna.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          <Plus className="h-4 w-4" />
          Tambah Pemandu
        </button>
      </div>

      {/* Ringkasan */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">Total Profil</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900">{stats.total}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">Profil Aktif</div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-700">{stats.activeCount}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">Terhubung Akun</div>
          <div className="mt-1.5 text-2xl font-bold text-sky-700">{stats.linkedCount}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">Tanpa Akun Login</div>
          <div className="mt-1.5 text-2xl font-bold text-amber-700">{stats.unlinkedCount}</div>
        </div>
      </div>

      {/* Filter */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="min-w-60 flex-1">
          <label className="mb-1 block text-xs font-semibold text-slate-700">Cari Pemandu</label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nama, panggilan, nomor HP, sertifikasi, email akun..."
              className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as GuideStatusFilter)}
            className="min-w-36 rounded-lg border border-slate-300 bg-white py-2 pr-8 pl-3 text-sm outline-none focus:border-emerald-500"
          >
            <option value="all">Semua status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Akun Login</label>
          <select
            value={linkFilter}
            onChange={(e) => setLinkFilter(e.target.value as GuideLinkFilter)}
            className="min-w-44 rounded-lg border border-slate-300 bg-white py-2 pr-8 pl-3 text-sm outline-none focus:border-emerald-500"
          >
            <option value="all">Semua profil</option>
            <option value="linked">Punya akun login</option>
            <option value="unlinked">Tanpa akun (standalone)</option>
          </select>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleResetFilters}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Reset
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded p-0.5 text-emerald-700 hover:bg-emerald-100"
            aria-label="Tutup notifikasi"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabel */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-220 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-3">Pemandu</th>
                <th className="px-5 py-3">Kontak</th>
                <th className="px-5 py-3">Sertifikasi &amp; Pengalaman</th>
                <th className="px-5 py-3">Info Tip</th>
                <th className="px-5 py-3">Akun Login</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                    Memuat profil pemandu...
                  </td>
                </tr>
              )}
              {!loading && filteredGuides.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                    {guides.length === 0
                      ? 'Belum ada profil pemandu. Naikkan akun menjadi guide di menu Pengguna atau tambah manual.'
                      : 'Tidak ada profil pemandu yang cocok dengan filter.'}
                  </td>
                </tr>
              )}
              {!loading &&
                filteredGuides.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                        <BadgeCheck
                          className={`h-4 w-4 shrink-0 ${
                            g.is_active ? 'text-sky-600' : 'text-slate-400'
                          }`}
                        />
                        <span>{g.display_name}</span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        {g.nickname && <span>&ldquo;{g.nickname}&rdquo; &middot;</span>}
                        <span className="font-mono text-[11px] text-slate-400">{g.id}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-700">
                      <div className="inline-flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 text-slate-400" />
                        <span className="font-mono">{g.phone_e164}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-700">
                      <div className="font-medium text-slate-800">
                        {g.certification || <span className="text-slate-400">Belum diisi</span>}
                      </div>
                      <div className="text-slate-500">{g.experience_years} tahun pengalaman</div>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      <div>
                        {g.tip_bank_info ? (
                          <span className="line-clamp-1">{g.tip_bank_info}</span>
                        ) : (
                          <span className="text-slate-400">Rekening belum diisi</span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px]">
                        {g.tip_qris_payload ? (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700">
                            QRIS tersedia
                          </span>
                        ) : (
                          <span className="text-slate-400">QRIS kosong</span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-xs">
                      {g.user_id ? (
                        <div className="space-y-0.5">
                          <div className="font-medium text-slate-800">
                            {g.user_full_name ?? g.user_id}
                          </div>
                          <div className="text-slate-500">{g.user_email ?? '-'}</div>
                          {g.user_role && (
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                g.user_role === 'guide'
                                  ? 'bg-sky-50 text-sky-700'
                                  : g.user_role === 'admin'
                                    ? 'bg-purple-50 text-purple-700'
                                    : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              role: {g.user_role}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                          Tanpa akun
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      {g.is_active ? (
                        <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          Aktif
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                          Nonaktif
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEditModal(g)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="text-xs text-slate-500">
        Menampilkan {filteredGuides.length} dari {guides.length} profil pemandu.
      </div>

      {/* Modal Tambah / Edit */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
          onClick={closeModal}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-lg font-bold text-slate-900">
                  {modalMode === 'create'
                    ? 'Tambah Profil Pemandu Manual'
                    : `Edit Profil: ${editingGuide?.display_name ?? ''}`}
                </h4>
                {modalMode === 'edit' && editingGuide && (
                  <button
                    type="button"
                    onClick={() => void handleCopyId(editingGuide.id)}
                    className="mt-1 inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700 hover:bg-slate-200"
                  >
                    {editingGuide.id}
                    <Copy className="h-3 w-3" />
                    {copiedId ? 'disalin' : ''}
                  </button>
                )}
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={closeModal}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
                aria-label="Tutup modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {modalMode === 'create' && (
                <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
                  Untuk pemandu yang sudah punya akun aplikasi, cukup naikkan role menjadi{' '}
                  <strong>guide</strong> di menu <strong>Pengguna</strong> agar profil dibuat
                  otomatis dan langsung terhubung ke akunnya.
                </p>
              )}

              {modalMode === 'edit' && editingGuide && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    editingGuide.user_id
                      ? 'border-sky-200 bg-sky-50 text-sky-800'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {editingGuide.user_id ? (
                    <>
                      Terhubung ke akun{' '}
                      <strong>{editingGuide.user_full_name ?? editingGuide.user_id}</strong> (
                      {editingGuide.user_email ?? '-'}, role:{' '}
                      <strong>{editingGuide.user_role ?? '-'}</strong>). Toggle status aktif di
                      bawah hanya mengatur profil pemandu — untuk mencabut akses login guide, ubah
                      role di menu <strong>Pengguna</strong>.
                    </>
                  ) : (
                    <>
                      Profil ini belum terhubung ke akun login aplikasi (data standalone atau demo).
                    </>
                  )}
                </div>
              )}

              {formError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nama Tampil *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    disabled={saving}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Contoh: Wayan Suarta"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nama Panggilan (opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    disabled={saving}
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="Contoh: Kancil"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nomor HP E.164 *
                  </label>
                  <input
                    type="tel"
                    required
                    disabled={saving}
                    value={phoneE164}
                    onChange={(e) => setPhoneE164(e.target.value)}
                    placeholder="+6281234567890"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-emerald-500 disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Pengalaman (tahun)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    step={1}
                    disabled={saving}
                    value={experienceYears}
                    onChange={(e) => setExperienceYears(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Sertifikasi (opsional)
                </label>
                <input
                  type="text"
                  maxLength={160}
                  disabled={saving}
                  value={certification}
                  onChange={(e) => setCertification(e.target.value)}
                  placeholder="Contoh: APGI Level Muda"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Info Rekening Tip (opsional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  disabled={saving}
                  value={tipBankInfo}
                  onChange={(e) => setTipBankInfo(e.target.value)}
                  placeholder="Contoh: BCA 1234567890 a.n. Nama Pemandu"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Payload QRIS Tip (opsional)
                </label>
                <textarea
                  rows={3}
                  maxLength={2000}
                  disabled={saving}
                  value={tipQrisPayload}
                  onChange={(e) => setTipQrisPayload(e.target.value)}
                  placeholder="String payload EMV QRIS (jika tersedia)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs outline-none focus:border-emerald-500 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Avatar R2 Key (opsional)
                </label>
                <input
                  type="text"
                  disabled={saving}
                  value={avatarR2Key}
                  onChange={(e) => setAvatarR2Key(e.target.value)}
                  placeholder="avatars/guides/nama-pemandu.webp"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs outline-none focus:border-emerald-500 disabled:bg-slate-100"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  File harus sudah ada di bucket R2 (format `.jpg`, `.png`, atau `.webp`). Biarkan
                  kosong jika belum diunggah.
                </p>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={isActive}
                  disabled={saving}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                />
                Profil pemandu aktif
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={closeModal}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {saving
                    ? 'Menyimpan...'
                    : modalMode === 'create'
                      ? 'Tambah Pemandu'
                      : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}