import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Image as ImageIcon,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ApiError, apiRequest, buildUploadUrl, formatApiError } from '../lib/api';
import type {
  CreateMountainPayload,
  MountainItem,
  UpdateMountainPayload,
} from '../types';

interface MountainsTabProps {
  mountains: MountainItem[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onUnauthorized: () => void;
}

const MOUNTAIN_COVER_REGEX = /^mountains\/covers\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/;
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_COVER_BYTES = 5 * 1024 * 1024;

function validateCoverFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return 'Format file wajib JPG, PNG, atau WebP.';
  }
  if (file.size > MAX_COVER_BYTES) {
    return 'Ukuran file maksimal 5 MB.';
  }
  return null;
}

async function uploadMountainCover(file: File): Promise<string> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await apiRequest<{ r2_key: string; url: string }>(
    '/uploads/media?purpose=mountain_cover',
    { method: 'POST', body: formData }
  );
  return res.r2_key;
}

interface MountainFormState {
  name: string;
  slug: string;
  province: string;
  region: string;
  elevation_m: string;
  summit_name: string;
  latitude: string;
  longitude: string;
  description: string;
}

const EMPTY_FORM: MountainFormState = {
  name: '',
  slug: '',
  province: '',
  region: '',
  elevation_m: '',
  summit_name: '',
  latitude: '',
  longitude: '',
  description: '',
};

export function MountainsTab({
  mountains,
  loading,
  error,
  onRefresh,
  onUnauthorized,
}: MountainsTabProps) {
  const [actionError, setActionError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Modal Tambah / Edit Gunung
  const [formOpen, setFormOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<MountainItem | null>(null);
  const [form, setForm] = useState<MountainFormState>(EMPTY_FORM);
  const [formFile, setFormFile] = useState<File | null>(null);
  const [formPreviewUrl, setFormPreviewUrl] = useState<string | null>(null);
  const [clearCoverOnSave, setClearCoverOnSave] = useState(false);
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Modal Cepat Ganti Cover
  const [coverTarget, setCoverTarget] = useState<MountainItem | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [coverKeyInput, setCoverKeyInput] = useState('');
  const [coverSaving, setCoverSaving] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (formPreviewUrl) URL.revokeObjectURL(formPreviewUrl);
    };
  }, [formPreviewUrl]);

  useEffect(() => {
    return () => {
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    };
  }, [coverPreviewUrl]);

  function openCreateModal() {
    setEditingTarget(null);
    setForm(EMPTY_FORM);
    setFormFile(null);
    setFormPreviewUrl(null);
    setClearCoverOnSave(false);
    setFormError(null);
    setFormOpen(true);
  }

  function openEditModal(m: MountainItem) {
    setEditingTarget(m);
    setForm({
      name: m.name,
      slug: m.slug,
      province: m.province ?? '',
      region: m.region ?? '',
      elevation_m: m.elevation_m !== null ? String(m.elevation_m) : '',
      summit_name: m.summit_name ?? '',
      latitude: m.latitude !== undefined ? String(m.latitude) : '',
      longitude: m.longitude !== undefined ? String(m.longitude) : '',
      description: m.description ?? '',
    });
    setFormFile(null);
    setFormPreviewUrl(null);
    setClearCoverOnSave(false);
    setFormError(null);
    setFormOpen(true);
  }

  function closeFormModal() {
    setFormOpen(false);
    setEditingTarget(null);
    setFormFile(null);
    setFormPreviewUrl(null);
    setFormError(null);
  }

  function handleFormFileChange(file: File | null) {
    setFormError(null);
    if (!file) {
      setFormFile(null);
      setFormPreviewUrl(null);
      return;
    }
    const err = validateCoverFile(file);
    if (err) {
      setFormFile(null);
      setFormPreviewUrl(null);
      setFormError(err);
      return;
    }
    setClearCoverOnSave(false);
    setFormFile(file);
    setFormPreviewUrl(URL.createObjectURL(file));
  }

  async function handleSaveMountain(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);

    const elev = Number(form.elevation_m);
    const lat = Number(form.latitude);
    const lng = Number(form.longitude);

    if (!Number.isInteger(elev) || elev < 1 || elev > 9000) {
      setFormError('Elevasi wajib bilangan bulat antara 1–9000 mdpl.');
      return;
    }
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      setFormError('Latitude wajib antara -90 sampai 90.');
      return;
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      setFormError('Longitude wajib antara -180 sampai 180.');
      return;
    }
    if (form.description.trim().length < 10) {
      setFormError('Deskripsi minimal 10 karakter.');
      return;
    }

    const slugTrimmed = form.slug.trim();
    if (slugTrimmed && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slugTrimmed)) {
      setFormError('Slug hanya boleh huruf kecil, angka, dan tanda hubung.');
      return;
    }

    setFormSaving(true);
    try {
      let uploadedKey: string | undefined;
      if (formFile) {
        uploadedKey = await uploadMountainCover(formFile);
      }

      if (editingTarget) {
        const payload: UpdateMountainPayload = {
          name: form.name.trim(),
          ...(slugTrimmed ? { slug: slugTrimmed } : {}),
          province: form.province.trim(),
          region: form.region.trim(),
          elevation_m: elev,
          summit_name: form.summit_name.trim() || null,
          latitude: lat,
          longitude: lng,
          description: form.description.trim(),
          ...(uploadedKey !== undefined
            ? { cover_r2_key: uploadedKey }
            : clearCoverOnSave
              ? { cover_r2_key: null }
              : {}),
        };
        await apiRequest(`/admin/mountains/${encodeURIComponent(editingTarget.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        const payload: CreateMountainPayload = {
          name: form.name.trim(),
          ...(slugTrimmed ? { slug: slugTrimmed } : {}),
          province: form.province.trim(),
          region: form.region.trim(),
          elevation_m: elev,
          summit_name: form.summit_name.trim() || null,
          latitude: lat,
          longitude: lng,
          description: form.description.trim(),
          ...(uploadedKey !== undefined ? { cover_r2_key: uploadedKey } : {}),
        };
        await apiRequest('/admin/mountains', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }

      closeFormModal();
      onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setFormError(formatApiError(err, 'Gagal menyimpan data gunung'));
    } finally {
      setFormSaving(false);
    }
  }

  async function handleDeleteMountain(m: MountainItem) {
    if (!window.confirm(`Hapus gunung "${m.name}"? Aksi ini permanen.`)) return;
    setDeletingId(m.id);
    setActionError(null);
    try {
      await apiRequest(`/admin/mountains/${encodeURIComponent(m.id)}`, {
        method: 'DELETE',
      });
      onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setActionError(formatApiError(err, 'Gagal menghapus gunung'));
    } finally {
      setDeletingId(null);
    }
  }

  function openCoverModal(m: MountainItem) {
    setCoverTarget(m);
    setCoverFile(null);
    setCoverPreviewUrl(null);
    setCoverKeyInput(m.cover_r2_key ?? '');
    setCoverError(null);
  }

  function closeCoverModal() {
    setCoverTarget(null);
    setCoverFile(null);
    setCoverPreviewUrl(null);
    setCoverError(null);
  }

  function handleCoverFileChange(file: File | null) {
    setCoverError(null);
    if (!file) {
      setCoverFile(null);
      setCoverPreviewUrl(null);
      return;
    }
    const err = validateCoverFile(file);
    if (err) {
      setCoverFile(null);
      setCoverPreviewUrl(null);
      setCoverError(err);
      return;
    }
    setCoverFile(file);
    setCoverPreviewUrl(URL.createObjectURL(file));
  }

  async function handleUploadCover() {
    if (!coverTarget || !coverFile) return;
    setCoverSaving(true);
    setCoverError(null);
    try {
      const r2Key = await uploadMountainCover(coverFile);
      await apiRequest(`/admin/mountains/${encodeURIComponent(coverTarget.id)}/cover`, {
        method: 'PATCH',
        body: JSON.stringify({ cover_r2_key: r2Key }),
      });
      closeCoverModal();
      onRefresh();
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

  async function handleSaveManualCover(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!coverTarget) return;
    const trimmed = coverKeyInput.trim();
    if (trimmed && !MOUNTAIN_COVER_REGEX.test(trimmed)) {
      setCoverError('Format key wajib mountains/covers/<nama>.(jpg|png|webp).');
      return;
    }
    setCoverSaving(true);
    setCoverError(null);
    try {
      await apiRequest(`/admin/mountains/${encodeURIComponent(coverTarget.id)}/cover`, {
        method: 'PATCH',
        body: JSON.stringify({ cover_r2_key: trimmed || null }),
      });
      closeCoverModal();
      onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setCoverError(formatApiError(err, 'Gagal memperbarui cover'));
    } finally {
      setCoverSaving(false);
    }
  }

  const trimmedPreview = coverKeyInput.trim();
  const isManualPreviewValid =
    trimmedPreview.length > 0 && MOUNTAIN_COVER_REGEX.test(trimmedPreview);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">
          Daftar master gunung beserta koordinat dan foto sampul.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setActionError(null);
              onRefresh();
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Tambah Gunung
          </button>
        </div>
      </div>

      {(error || actionError) && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{actionError ?? error}</span>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-205 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-3">Cover</th>
                <th className="px-5 py-3">Gunung</th>
                <th className="px-5 py-3">Provinsi / Wilayah</th>
                <th className="px-5 py-3 text-right">Elevasi</th>
                <th className="px-5 py-3">Koordinat</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    Memuat data gunung...
                  </td>
                </tr>
              )}
              {!loading && mountains.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    Belum ada data gunung. Klik &quot;Tambah Gunung&quot; untuk mulai.
                  </td>
                </tr>
              )}
              {!loading &&
                mountains.map((m) => {
                  const imgUrl = buildUploadUrl(m.cover_r2_key);
                  return (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3">
                        {imgUrl ? (
                          <img
                            src={imgUrl}
                            alt={m.name}
                            className="h-11 w-16 rounded-md border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-11 w-16 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 text-[10px] text-slate-400">
                            Kosong
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <div className="font-semibold text-slate-900">{m.name}</div>
                        <div className="text-xs text-slate-400">
                          {m.summit_name ? `${m.summit_name} · ` : ''}
                          <span className="font-mono">{m.slug}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-700">
                        <div>{m.province ?? '-'}</div>
                        <div className="text-slate-400">{m.region ?? '-'}</div>
                      </td>
                      <td className="px-5 py-3 text-right text-xs font-semibold text-slate-800">
                        {m.elevation_m !== null ? `${m.elevation_m.toLocaleString('id-ID')} mdpl` : '-'}
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-500">
                        {m.latitude !== undefined && m.longitude !== undefined
                          ? `${m.latitude}, ${m.longitude}`
                          : '-'}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openCoverModal(m)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <ImageIcon className="h-3.5 w-3.5" />
                            Cover
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(m)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === m.id}
                            onClick={() => void handleDeleteMountain(m)}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL TAMBAH / EDIT GUNUNG */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-lg font-bold text-slate-900">
                {editingTarget ? `Edit Gunung — ${editingTarget.name}` : 'Tambah Gunung Baru'}
              </h3>
              <button
                type="button"
                onClick={closeFormModal}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveMountain}
              className="flex-1 space-y-4 overflow-y-auto px-6 py-5"
            >
              {formError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nama Gunung *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Gunung Prau"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Slug (opsional)
                  </label>
                  <input
                    type="text"
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    placeholder="Otomatis dari nama jika kosong"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Provinsi *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.province}
                    onChange={(e) => setForm({ ...form, province: e.target.value })}
                    placeholder="Jawa Tengah"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Wilayah / Pulau *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.region}
                    onChange={(e) => setForm({ ...form, region: e.target.value })}
                    placeholder="Dieng / Jawa"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Elevasi (mdpl) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={9000}
                    value={form.elevation_m}
                    onChange={(e) => setForm({ ...form, elevation_m: e.target.value })}
                    placeholder="2590"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nama Puncak (opsional)
                  </label>
                  <input
                    type="text"
                    value={form.summit_name}
                    onChange={(e) => setForm({ ...form, summit_name: e.target.value })}
                    placeholder="Puncak Anjani"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Latitude *
                  </label>
                  <input
                    type="number"
                    required
                    step="any"
                    min={-90}
                    max={90}
                    value={form.latitude}
                    onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                    placeholder="-7.1872"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Longitude *
                  </label>
                  <input
                    type="number"
                    required
                    step="any"
                    min={-180}
                    max={180}
                    value={form.longitude}
                    onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                    placeholder="109.9221"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Deskripsi (minimal 10 karakter) *
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={10}
                  maxLength={4000}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Ringkasan karakter gunung, panorama, dan musim terbaik..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <label className="block text-xs font-semibold text-slate-700">
                  Foto Cover (opsional, JPG / PNG / WebP, maks 5 MB)
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleFormFileChange(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-emerald-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-emerald-700"
                />
                {(formPreviewUrl ||
                  (!clearCoverOnSave && buildUploadUrl(editingTarget?.cover_r2_key))) && (
                  <img
                    src={
                      formPreviewUrl ??
                      buildUploadUrl(editingTarget?.cover_r2_key) ??
                      undefined
                    }
                    alt="Preview cover"
                    className="h-36 w-full rounded-lg border border-slate-200 bg-white object-cover"
                  />
                )}
                {editingTarget?.cover_r2_key && !formFile && (
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={clearCoverOnSave}
                      onChange={(e) => setClearCoverOnSave(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-red-600"
                    />
                    Hapus foto cover saat ini
                  </label>
                )}
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={closeFormModal}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={formSaving}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {formSaving ? 'Menyimpan...' : editingTarget ? 'Simpan Perubahan' : 'Tambah Gunung'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CEPAT GANTI COVER */}
      {coverTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                Cover — {coverTarget.name}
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

              {(coverPreviewUrl || buildUploadUrl(coverTarget.cover_r2_key)) && (
                <img
                  src={coverPreviewUrl ?? buildUploadUrl(coverTarget.cover_r2_key) ?? undefined}
                  alt="Preview cover"
                  className="h-40 w-full rounded-lg border border-slate-200 bg-white object-cover"
                />
              )}

              <button
                type="button"
                disabled={!coverFile || coverSaving}
                onClick={() => void handleUploadCover()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Upload className="h-4 w-4" />
                {coverSaving ? 'Mengupload...' : 'Upload & Simpan Cover'}
              </button>
            </div>

            <details className="mt-4 rounded-lg border border-slate-200 p-3">
              <summary className="cursor-pointer text-xs font-semibold text-slate-600">
                Opsi lanjutan: isi key manual atau hapus cover
              </summary>
              <form onSubmit={handleSaveManualCover} className="mt-3 space-y-3">
                <input
                  type="text"
                  value={coverKeyInput}
                  onChange={(e) => setCoverKeyInput(e.target.value)}
                  placeholder="Kosongkan untuk menghapus cover"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs outline-none focus:border-emerald-500"
                />
                {isManualPreviewValid && (
                  <img
                    src={buildUploadUrl(trimmedPreview) ?? undefined}
                    alt="Preview key"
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
                    {coverSaving ? 'Menyimpan...' : 'Simpan / Hapus'}
                  </button>
                </div>
              </form>
            </details>
          </div>
        </div>
      )}
    </div>
  );
}