import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Link2,
  RefreshCw,
  Search,
  Shield,
  Unlink,
  UserCheck,
  UserCog,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api';
import { formatDate, formatDateTime } from '../lib/format';
import type {
  AdminUserDetailResponse,
  AdminUserItem,
  AdminUserListResponse,
  AdminUserStats,
  GuideOption,
  UserRole,
  UserStatusFilter,
} from '../types';

interface UsersViewProps {
  currentUserId?: string;
  role: UserRole;
  onUnauthorized: () => void;
}

const PAGE_LIMIT = 20;

const EMPTY_STATS: AdminUserStats = {
  total_users: 0,
  hikers: 0,
  guides: 0,
  admins: 0,
  active_users: 0,
  inactive_users: 0,
};

const ROLE_BADGE: Record<UserRole, string> = {
  admin: 'bg-purple-50 text-purple-700',
  guide: 'bg-sky-50 text-sky-700',
  hiker: 'bg-slate-100 text-slate-700',
};

const BOOKING_STATUS_BADGE: Record<string, string> = {
  confirmed: 'bg-emerald-50 text-emerald-700',
  active: 'bg-sky-50 text-sky-700',
  completed: 'bg-slate-100 text-slate-700',
  pending_payment: 'bg-amber-50 text-amber-700',
  cancelled: 'bg-red-50 text-red-700',
  expired: 'bg-red-50 text-red-700',
};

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

function summarizeAuditMetadata(raw: string | null): string {
  if (!raw) return '-';
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return raw;
    const obj = parsed as Record<string, unknown>;
    const parts: string[] = [];
    if (obj.previous && typeof obj.previous === 'object') {
      const prev = obj.previous as Record<string, unknown>;
      const next = (obj.next && typeof obj.next === 'object'
        ? obj.next
        : {}) as Record<string, unknown>;
      if (prev.role !== next.role) {
        parts.push(`role: ${String(prev.role)} -> ${String(next.role)}`);
      }
      if (prev.is_active !== next.is_active) {
        parts.push(
          `status: ${prev.is_active ? 'aktif' : 'nonaktif'} -> ${next.is_active ? 'aktif' : 'nonaktif'}`
        );
      }
    }
    if (typeof obj.reason === 'string' && obj.reason.trim()) {
      parts.push(`alasan: "${obj.reason.trim()}"`);
    }
    return parts.length > 0 ? parts.join(' · ') : raw;
  } catch {
    return raw;
  }
}

export function UsersView({ currentUserId, role, onUnauthorized }: UsersViewProps) {
  const isAdmin = role === 'admin';

  // Filter & list state
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<UserStatusFilter>('all');
  const [offset, setOffset] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<AdminUserStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(isAdmin);
  const [error, setError] = useState<string | null>(null);

  // Detail & management modal state
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminUserDetailResponse | null>(null);
  const [guides, setGuides] = useState<GuideOption[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailSuccess, setDetailSuccess] = useState<string | null>(null);
  const [detailRefreshKey, setDetailRefreshKey] = useState(0);

  // Edit user form state
  const [draftRole, setDraftRole] = useState<UserRole>('hiker');
  const [draftActive, setDraftActive] = useState(true);
  const [draftReason, setDraftReason] = useState('');
  const [savingUser, setSavingUser] = useState(false);

  // Guide linking state
  const [selectedGuideId, setSelectedGuideId] = useState('');
  const [guideBusy, setGuideBusy] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;

    const params = new URLSearchParams({
      limit: String(PAGE_LIMIT),
      offset: String(offset),
      status: statusFilter,
    });
    if (appliedSearch) params.set('q', appliedSearch);
    if (roleFilter) params.set('role', roleFilter);

    apiRequest<AdminUserListResponse>(`/admin/users?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setUsers(Array.isArray(res.items) ? res.items : []);
        setTotal(typeof res.total === 'number' ? res.total : 0);
        setStats(res.stats ?? EMPTY_STATS);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setError(formatApiError(err, 'Gagal memuat daftar pengguna'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isAdmin, appliedSearch, roleFilter, statusFilter, offset, refreshKey, onUnauthorized]);

  useEffect(() => {
    if (!isAdmin || !selectedUserId) return;
    let active = true;

    Promise.all([
      apiRequest<AdminUserDetailResponse>(`/admin/users/${encodeURIComponent(selectedUserId)}`),
      apiRequest<GuideOption[]>('/admin/guides'),
    ])
      .then(([userDetail, guideList]) => {
        if (!active) return;
        setDetail(userDetail);
        setDraftRole(userDetail.user.role);
        setDraftActive(userDetail.user.is_active);
        const safeGuides = Array.isArray(guideList) ? guideList : [];
        setGuides(safeGuides);
        setSelectedGuideId(userDetail.user.guide_id ?? '');
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setDetailError(formatApiError(err, 'Gagal memuat detail pengguna'));
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isAdmin, selectedUserId, detailRefreshKey, onUnauthorized]);

  useEffect(() => {
    if (!selectedUserId) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSelectedUserId(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedUserId]);

  function openUserModal(userId: string) {
    setSelectedUserId(userId);
    setDetail(null);
    setDetailError(null);
    setDetailSuccess(null);
    setDraftReason('');
    setCopiedId(false);
    setDetailLoading(true);
    setDetailRefreshKey((k) => k + 1);
  }

  function closeModal() {
    setSelectedUserId(null);
    setDetail(null);
    setDetailError(null);
    setDetailSuccess(null);
  }

  function handleFilterSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setOffset(0);
    setAppliedSearch(searchInput.trim());
    setRefreshKey((k) => k + 1);
  }

  function handleReset() {
    setLoading(true);
    setError(null);
    setSearchInput('');
    setAppliedSearch('');
    setRoleFilter('');
    setStatusFilter('all');
    setOffset(0);
    setRefreshKey((k) => k + 1);
  }

  function handleRefresh() {
    setLoading(true);
    setError(null);
    setRefreshKey((k) => k + 1);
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

  async function handleSaveUser(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!detail) return;
    const target = detail.user;
    if (target.deleted_at) return;

    const roleChanged = draftRole !== target.role;
    const activeChanged = draftActive !== target.is_active;

    if (!roleChanged && !activeChanged) {
      setDetailSuccess('Tidak ada perubahan role atau status.');
      return;
    }

    if (roleChanged && draftRole === 'admin') {
      if (
        !window.confirm(
          `Naikkan ${target.full_name} menjadi ADMIN? Akun admin memiliki akses penuh ke seluruh data dan pengaturan.`
        )
      ) {
        return;
      }
    }
    if (activeChanged && !draftActive) {
      if (
        !window.confirm(
          `Nonaktifkan akun ${target.full_name}? Pengguna tidak bisa login atau mengakses endpoint terlindungi selama nonaktif.`
        )
      ) {
        return;
      }
    }

    const payload: { role?: UserRole; is_active?: boolean; reason?: string } = {};
    if (roleChanged) payload.role = draftRole;
    if (activeChanged) payload.is_active = draftActive;
    if (draftReason.trim()) payload.reason = draftReason.trim();

    setSavingUser(true);
    setDetailError(null);
    setDetailSuccess(null);

    try {
      await apiRequest(`/admin/users/${encodeURIComponent(target.id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setDraftReason('');
      setDetailSuccess('Perubahan akun berhasil disimpan dan dicatat ke audit log.');
      setDetailLoading(true);
      setDetailRefreshKey((k) => k + 1);
      setLoading(true);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setDetailError(formatApiError(err, 'Gagal menyimpan perubahan pengguna'));
    } finally {
      setSavingUser(false);
    }
  }

  async function handleLinkGuide() {
    if (!detail || !selectedGuideId) return;
    const target = detail.user;
    const guide = guides.find((g) => g.id === selectedGuideId);
    if (!guide) return;

    if (
      !window.confirm(
        `Hubungkan ${target.full_name} ke profil pemandu "${guide.display_name}"? Role hiker akan otomatis naik menjadi guide.`
      )
    ) {
      return;
    }

    setGuideBusy(true);
    setDetailError(null);
    setDetailSuccess(null);
    try {
      await apiRequest(`/admin/guides/${encodeURIComponent(guide.id)}/link-user`, {
        method: 'PATCH',
        body: JSON.stringify({ user_id: target.id }),
      });
      setDetailSuccess(`Berhasil dihubungkan ke profil pemandu ${guide.display_name}.`);
      setDetailLoading(true);
      setDetailRefreshKey((k) => k + 1);
      setLoading(true);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setDetailError(formatApiError(err, 'Gagal menghubungkan profil pemandu'));
    } finally {
      setGuideBusy(false);
    }
  }

  async function handleUnlinkGuide(guideId: string, guideName: string) {
    if (
      !window.confirm(
        `Lepaskan link profil pemandu "${guideName}" dari akun ini? Role akun tidak otomatis berubah — ubah manual di form jika perlu.`
      )
    ) {
      return;
    }

    setGuideBusy(true);
    setDetailError(null);
    setDetailSuccess(null);
    try {
      await apiRequest(`/admin/guides/${encodeURIComponent(guideId)}/link-user`, {
        method: 'DELETE',
      });
      setDetailSuccess(`Link profil pemandu ${guideName} berhasil dilepas.`);
      setDetailLoading(true);
      setDetailRefreshKey((k) => k + 1);
      setLoading(true);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setDetailError(formatApiError(err, 'Gagal melepas link profil pemandu'));
    } finally {
      setGuideBusy(false);
    }
  }

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        Halaman Manajemen Pengguna hanya dapat diakses oleh role admin.
      </div>
    );
  }

  const targetUser = detail?.user ?? null;
  const isSelf = Boolean(targetUser && currentUserId && targetUser.id === currentUserId);
  const isDeleted = Boolean(targetUser?.deleted_at);
  const hasPrev = offset > 0;
  const hasNext = offset + PAGE_LIMIT < total;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Manajemen Pengguna</h2>
        <p className="text-sm text-slate-500">
          Kelola role akun, status aktif, relasi profil pemandu, dan riwayat booking pengguna
        </p>
      </div>

      {/* Ringkasan */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Users className="h-4 w-4 text-emerald-600" />
            Total Aktif/Terdaftar
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900">{stats.total_users}</div>
          <div className="mt-0.5 text-xs text-slate-500">{stats.active_users} aktif</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <UserCheck className="h-4 w-4 text-slate-600" />
            Hiker
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900">{stats.hikers}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <UserCog className="h-4 w-4 text-sky-600" />
            Guide / Admin
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900">
            {stats.guides} / {stats.admins}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <UserX className="h-4 w-4 text-red-600" />
            Akun Nonaktif
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900">{stats.inactive_users}</div>
        </div>
      </div>

      {/* Filter Bar */}
      <form
        onSubmit={handleFilterSubmit}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
      >
        <div className="min-w-64 flex-1">
          <label className="mb-1 block text-xs font-semibold text-slate-700">Cari Pengguna</label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Nama, email, atau nomor HP..."
              className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Role</label>
          <select
            value={roleFilter}
            onChange={(e) => {
              setLoading(true);
              setError(null);
              setOffset(0);
              setRoleFilter(e.target.value);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
          >
            <option value="">Semua role</option>
            <option value="hiker">hiker</option>
            <option value="guide">guide</option>
            <option value="admin">admin</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => {
              setLoading(true);
              setError(null);
              setOffset(0);
              setStatusFilter(e.target.value as UserStatusFilter);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
          >
            <option value="all">Aktif &amp; nonaktif</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
            <option value="deleted">Dihapus</option>
          </select>
        </div>

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            Terapkan
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleReset}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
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
      </form>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabel */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-225 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-3">Pengguna</th>
                <th className="px-5 py-3">Role</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Profil Guide</th>
                <th className="px-5 py-3 text-right">Booking</th>
                <th className="px-5 py-3">Terdaftar</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                    Memuat daftar pengguna...
                  </td>
                </tr>
              )}
              {!loading && users.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                    {appliedSearch || roleFilter || statusFilter !== 'all'
                      ? 'Tidak ada pengguna yang cocok dengan filter.'
                      : 'Belum ada data pengguna.'}
                  </td>
                </tr>
              )}
              {!loading &&
                users.map((u) => {
                  const rowIsSelf = Boolean(currentUserId && u.id === currentUserId);
                  return (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2 font-semibold text-slate-900">
                          <span>{u.full_name}</span>
                          {rowIsSelf && (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              Anda
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                        {u.phone_e164 && (
                          <div className="text-xs text-slate-400">{u.phone_e164}</div>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            ROLE_BADGE[u.role] ?? 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        {u.deleted_at ? (
                          <span className="inline-flex rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                            Dihapus
                          </span>
                        ) : u.is_active ? (
                          <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                            Aktif
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                            Nonaktif
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-700">
                        {u.guide_name ? (
                          <span className="inline-flex items-center gap-1 font-medium text-sky-700">
                            <Link2 className="h-3.5 w-3.5" />
                            {u.guide_name}
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold text-slate-900">
                        {u.booking_count}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">
                        {u.created_at ? formatDateTime(u.created_at) : '-'}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openUserModal(u.id)}
                          className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Kelola
                        </button>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
        <div>
          Menampilkan {users.length} dari {total} pengguna (offset {offset})
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!hasPrev || loading}
            onClick={() => {
              setLoading(true);
              setOffset((o) => Math.max(0, o - PAGE_LIMIT));
            }}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Sebelumnya
          </button>
          <button
            type="button"
            disabled={!hasNext || loading}
            onClick={() => {
              setLoading(true);
              setOffset((o) => o + PAGE_LIMIT);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Berikutnya
          </button>
        </div>
      </div>

      {/* Modal Detail & Kelola */}
      {selectedUserId && (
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
                <h3 className="text-lg font-bold text-slate-900">
                  {targetUser?.full_name ?? 'Detail Pengguna'}
                </h3>
                {targetUser && (
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>{targetUser.email}</span>
                    <span>&middot;</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyId(targetUser.id)}
                      className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700 hover:bg-slate-200"
                    >
                      {targetUser.id}
                      <Copy className="h-3 w-3" />
                      {copiedId ? 'disalin' : ''}
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                aria-label="Tutup modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-5">
              {detailLoading && (
                <div className="py-10 text-center text-sm text-slate-500">
                  Memuat detail pengguna...
                </div>
              )}

              {detailError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{detailError}</span>
                </div>
              )}

              {detailSuccess && (
                <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-700">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{detailSuccess}</span>
                </div>
              )}

              {!detailLoading && detail && targetUser && (
                <>
                  {/* Form Role & Status */}
                  <form
                    onSubmit={handleSaveUser}
                    className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <Shield className="h-4 w-4 text-emerald-600" />
                      Hak Akses &amp; Status Akun
                    </div>

                    {isSelf && (
                      <p className="text-xs text-amber-700">
                        Ini akun admin yang sedang Anda pakai. Role dan status aktifnya dikunci agar
                        tidak terkunci keluar.
                      </p>
                    )}
                    {isDeleted && (
                      <p className="text-xs text-red-700">
                        Akun ini sudah dihapus pada{' '}
                        {targetUser.deleted_at ? formatDateTime(targetUser.deleted_at) : '-'} dan
                        tidak dapat diubah.
                      </p>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Role
                        </label>
                        <select
                          value={draftRole}
                          disabled={isSelf || isDeleted || savingUser}
                          onChange={(e) => setDraftRole(e.target.value as UserRole)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 disabled:bg-slate-100 disabled:text-slate-500"
                        >
                          <option value="hiker" disabled={Boolean(targetUser.guide_id)}>
                            hiker {targetUser.guide_id ? '(lepas link guide dulu)' : ''}
                          </option>
                          <option value="guide">guide</option>
                          <option value="admin">admin</option>
                        </select>
                      </div>

                      <div className="flex items-end pb-1.5">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
                          <input
                            type="checkbox"
                            checked={draftActive}
                            disabled={isSelf || isDeleted || savingUser}
                            onChange={(e) => setDraftActive(e.target.checked)}
                            className="h-4 w-4 rounded border-slate-300 text-emerald-600 disabled:opacity-50"
                          />
                          Akun aktif
                        </label>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Alasan perubahan (opsional, tercatat di audit log)
                      </label>
                      <input
                        type="text"
                        maxLength={300}
                        disabled={isSelf || isDeleted || savingUser}
                        value={draftReason}
                        onChange={(e) => setDraftReason(e.target.value)}
                        placeholder="Contoh: Diangkat jadi pemandu lapangan"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 disabled:bg-slate-100"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isSelf || isDeleted || savingUser}
                      className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {savingUser ? 'Menyimpan...' : 'Simpan Perubahan'}
                    </button>
                  </form>

                  {/* Relasi Profil Guide */}
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <Link2 className="h-4 w-4 text-sky-600" />
                      Relasi Profil Pemandu (Guide)
                    </div>

                    {targetUser.guide_id && targetUser.guide_name ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs">
                        <div>
                          <div className="font-semibold text-sky-900">{targetUser.guide_name}</div>
                          <div className="font-mono text-[11px] text-sky-700">
                            {targetUser.guide_id}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={guideBusy}
                          onClick={() =>
                            void handleUnlinkGuide(targetUser.guide_id!, targetUser.guide_name!)
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Unlink className="h-3.5 w-3.5" />
                          Lepas Link
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <select
                          value={selectedGuideId}
                          disabled={guideBusy || !targetUser.is_active || isDeleted}
                          onChange={(e) => setSelectedGuideId(e.target.value)}
                          className="min-w-52 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 disabled:bg-slate-100"
                        >
                          <option value="">Pilih profil pemandu...</option>
                          {guides.map((g) => {
                            const takenByOther = Boolean(g.user_id && g.user_id !== targetUser.id);
                            const inactiveLabel = g.is_active === false ? ' [nonaktif]' : '';
                            const ownerLabel = g.user_full_name ?? g.user_email ?? g.user_id;

                            return (
                                <option key={g.id} value={g.id} disabled={takenByOther}>
                                {g.display_name}
                                {inactiveLabel}
                                {takenByOther ? ` (dipakai: ${ownerLabel})` : ''}
                                </option>
                            );
                            })}
                        </select>
                        <button
                          type="button"
                          disabled={
                            guideBusy ||
                            !selectedGuideId ||
                            !targetUser.is_active ||
                            isDeleted
                          }
                          onClick={() => void handleLinkGuide()}
                          className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          {guideBusy ? 'Memproses...' : 'Hubungkan Guide'}
                        </button>
                      </div>
                    )}
                    {!targetUser.guide_id && (!targetUser.is_active || isDeleted) && (
                      <p className="text-xs text-slate-500">
                        Aktifkan akun terlebih dahulu sebelum menghubungkan ke profil pemandu.
                      </p>
                    )}
                  </div>

                  {/* Ringkasan & Riwayat Booking */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-slate-900">
                        Riwayat Booking ({targetUser.booking_count})
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(detail.booking_summary).map(([status, cnt]) => (
                          <span
                            key={status}
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              BOOKING_STATUS_BADGE[status] ?? 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {status}: {cnt}
                          </span>
                        ))}
                      </div>
                    </div>

                    {detail.recent_bookings.length === 0 ? (
                      <p className="text-xs text-slate-500">Pengguna ini belum memiliki booking.</p>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-[11px] font-medium text-slate-500 uppercase">
                            <tr>
                              <th className="px-3 py-2">Kode</th>
                              <th className="px-3 py-2">Ekspedisi &amp; Tanggal</th>
                              <th className="px-3 py-2">Peserta</th>
                              <th className="px-3 py-2">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {detail.recent_bookings.map((b) => (
                              <tr key={b.id}>
                                <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                                  {b.booking_code}
                                </td>
                                <td className="px-3 py-2 text-slate-700">
                                  <div>{b.expedition_title}</div>
                                  <div className="text-[11px] text-slate-400">
                                    {formatDate(b.start_date)} &rarr; {formatDate(b.end_date)}
                                  </div>
                                </td>
                                <td className="px-3 py-2 text-slate-700">
                                  {b.participant_count} org
                                </td>
                                <td className="px-3 py-2">
                                  <span
                                    className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                      BOOKING_STATUS_BADGE[b.status] ??
                                      'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {b.status}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Audit Log User */}
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold text-slate-900">
                      Riwayat Perubahan (Audit Log)
                    </h4>
                    {detail.recent_audit_logs.length === 0 ? (
                      <p className="text-xs text-slate-500">Belum ada catatan perubahan admin.</p>
                    ) : (
                      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white text-xs">
                        {detail.recent_audit_logs.map((log) => (
                          <li key={log.id} className="space-y-0.5 px-3 py-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono font-semibold text-slate-800">
                                {log.action}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {formatDateTime(log.created_at)}
                              </span>
                            </div>
                            <div className="text-slate-600">
                              Oleh: {log.actor_name ?? log.actor_user_id ?? '-'}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {summarizeAuditMetadata(log.metadata_json)}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}