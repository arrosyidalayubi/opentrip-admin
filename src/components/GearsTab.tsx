import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { apiRequest, buildUploadUrl } from '../lib/api';
import { formatIdr } from '../lib/format';
import type { ExpeditionOption } from './SchedulesTab';

interface GearRow {
  id: string;
  expedition_id?: string | null;
  expedition_title?: string | null;
  name: string;
  spec_label?: string | null;
  category: string;
  description?: string | null;
  package_price_idr: number;
  pickup_point?: string | null;
  image_r2_key?: string | null;
  is_active: number | boolean;
}

interface Props {
  isAdmin: boolean;
  expeditions: ExpeditionOption[];
  onUnauthorized: () => void;
}

const GEAR_CATEGORIES = [
  'tenda',
  'sleeping',
  'carrier',
  'masak',
  'penerangan',
  'navigasi',
  'pakaian',
  'keselamatan',
  'lainnya',
];

function extractList<T>(res: unknown, keys: string[]): T[] {
  if (Array.isArray(res)) return res as T[];
  if (res && typeof res === 'object') {
    const obj = res as Record<string, unknown>;
    for (const key of keys) {
      if (Array.isArray(obj[key])) return obj[key] as T[];
    }
  }
  return [];
}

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

function isGearActive(value: number | boolean): boolean {
  return value === true || value === 1;
}

export function GearsTab({ isAdmin, expeditions, onUnauthorized }: Props) {
  const [gears, setGears] = useState<GearRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [includeInactive, setIncludeInactive] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const [searchInput, setSearchInput] = useState('');
  const [expFilter, setExpFilter] = useState('all');
  const [toggleBusyId, setToggleBusyId] = useState<string | null>(null);
  const [modalTarget, setModalTarget] = useState<'new' | GearRow | null>(null);

  useEffect(() => {
    let active = true;

    apiRequest<unknown>(`/admin/gears?include_inactive=${includeInactive ? 'true' : 'false'}`)
      .then((res) => {
        if (!active) return;
        setGears(extractList<GearRow>(res, ['gears', 'items', 'rows']));
      })
      .catch((err) => {
        if (!active) return;
        if (isUnauthorizedError(err)) {
          onUnauthorized();
          return;
        }
        setError(getErrorMessage(err, 'Gagal memuat katalog gear.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [includeInactive, refreshKey, onUnauthorized]);

  function reload() {
    setLoading(true);
    setError(null);
    setRefreshKey((k) => k + 1);
  }

  async function handleToggleActive(item: GearRow) {
    if (!isAdmin) return;
    const nextActive = !isGearActive(item.is_active);
    setBanner(null);
    setError(null);
    setToggleBusyId(item.id);
    try {
      await apiRequest(`/admin/gears/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: nextActive }),
      });
      setBanner(`Gear "${item.name}" berhasil di${nextActive ? 'aktifkan' : 'nonaktifkan'}.`);
      reload();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized();
        return;
      }
      setError(getErrorMessage(err, 'Gagal mengubah status aktif gear.'));
    } finally {
      setToggleBusyId(null);
    }
  }

  const expeditionNameById = new Map(expeditions.map((e) => [e.id, e.title]));
  const query = searchInput.trim().toLowerCase();
  const filteredGears = gears.filter((g) => {
    if (expFilter === 'global' && g.expedition_id) return false;
    if (expFilter !== 'all' && expFilter !== 'global' && g.expedition_id !== expFilter) return false;
    if (!query) return true;
    const haystack = `${g.name} ${g.spec_label ?? ''} ${g.category} ${g.pickup_point ?? ''}`.toLowerCase();
    return haystack.includes(query);
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="min-w-50 flex-1">
          <label className="mb-1 block text-xs font-medium text-slate-600">Cari Gear</label>
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Nama, spesifikasi, kategori, lokasi ambil..."
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="w-52">
          <label className="mb-1 block text-xs font-medium text-slate-600">Lingkup Ekspedisi</label>
          <select
            value={expFilter}
            onChange={(e) => setExpFilter(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="all">Semua</option>
            <option value="global">Global saja</option>
            {expeditions.map((exp) => (
              <option key={exp.id} value={exp.id}>
                {exp.title}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => {
              setLoading(true);
              setError(null);
              setIncludeInactive(e.target.checked);
            }}
            className="rounded border-slate-300"
          />
          Tampilkan nonaktif
        </label>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={reload}
            disabled={loading}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Refresh
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setBanner(null);
                setModalTarget('new');
              }}
              className="rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700"
            >
              + Tambah Gear
            </button>
          )}
        </div>
      </div>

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
              <th className="px-4 py-3">Gear</th>
              <th className="px-4 py-3">Kategori</th>
              <th className="px-4 py-3">Ekspedisi</th>
              <th className="px-4 py-3">Harga Paket</th>
              <th className="px-4 py-3">Pickup</th>
              <th className="px-4 py-3">Status</th>
              {isAdmin && <th className="px-4 py-3 text-right">Aksi</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={isAdmin ? 7 : 6} className="px-4 py-8 text-center text-slate-500">
                  Memuat katalog gear...
                </td>
              </tr>
            ) : filteredGears.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 7 : 6} className="px-4 py-8 text-center text-slate-500">
                  Belum ada data gear yang cocok.
                </td>
              </tr>
            ) : (
              filteredGears.map((item) => {
                const activeFlag = isGearActive(item.is_active);
                const imgUrl = item.image_r2_key ? buildUploadUrl(item.image_r2_key) : null;
                const expLabel = item.expedition_id
                  ? item.expedition_title || expeditionNameById.get(item.expedition_id) || item.expedition_id
                  : 'Global';

                return (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {imgUrl ? (
                          <img
                            src={imgUrl}
                            alt={item.name}
                            className="h-10 w-10 rounded-md border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 text-[10px] text-slate-400">
                            No img
                          </div>
                        )}
                        <div>
                          <div className="font-medium text-slate-900">{item.name}</div>
                          <div className="text-xs text-slate-500">{item.spec_label || '-'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-700">{item.category}</td>
                    <td className="px-4 py-3 text-slate-700">{expLabel}</td>
                    <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-900">
                      {formatIdr(item.package_price_idr)}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{item.pickup_point || '-'}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                          activeFlag
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-slate-300 bg-slate-100 text-slate-600'
                        }`}
                      >
                        {activeFlag ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex gap-2">
                          <button
                            type="button"
                            onClick={() => setModalTarget(item)}
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={toggleBusyId === item.id}
                            onClick={() => handleToggleActive(item)}
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            {toggleBusyId === item.id
                              ? '...'
                              : activeFlag
                                ? 'Nonaktifkan'
                                : 'Aktifkan'}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {modalTarget && (
        <GearFormModal
          key={modalTarget === 'new' ? 'new' : modalTarget.id}
          gear={modalTarget === 'new' ? null : modalTarget}
          expeditions={expeditions}
          onClose={() => setModalTarget(null)}
          onUnauthorized={onUnauthorized}
          onSaved={(message) => {
            setModalTarget(null);
            setBanner(message);
            reload();
          }}
        />
      )}
    </div>
  );
}

interface GearFormModalProps {
  gear: GearRow | null;
  expeditions: ExpeditionOption[];
  onClose: () => void;
  onUnauthorized: () => void;
  onSaved: (message: string) => void;
}

function GearFormModal({ gear, expeditions, onClose, onUnauthorized, onSaved }: GearFormModalProps) {
  const isEdit = Boolean(gear);
  const [name, setName] = useState(gear?.name ?? '');
  const [specLabel, setSpecLabel] = useState(gear?.spec_label ?? '');
  const [category, setCategory] = useState(gear?.category ?? 'tenda');
  const [description, setDescription] = useState(gear?.description ?? '');
  const [expeditionId, setExpeditionId] = useState(gear?.expedition_id ?? '');
  const [packagePriceIdr, setPackagePriceIdr] = useState(String(gear?.package_price_idr ?? 0));
  const [pickupPoint, setPickupPoint] = useState(gear?.pickup_point ?? '');
  const [imageR2Key, setImageR2Key] = useState(gear?.image_r2_key ?? '');
  const [isActive, setIsActive] = useState(gear ? isGearActive(gear.is_active) : true);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleImageChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Format gambar harus JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Ukuran gambar maksimal 5 MB.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);

    setUploading(true);
    try {
      const res = await apiRequest<Record<string, unknown>>('/uploads/media?purpose=gear_image', {
        method: 'POST',
        body: formData,
      });
      const key =
        (typeof res?.key === 'string' && res.key) ||
        (typeof res?.r2_key === 'string' && res.r2_key) ||
        (typeof res?.object_key === 'string' && res.object_key) ||
        '';
      if (!key) {
        setError('Upload selesai, tapi key gambar nggak kebaca dari response server.');
        return;
      }
      setImageR2Key(key);
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized();
        return;
      }
      setError(getErrorMessage(err, 'Gagal upload gambar gear.'));
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Nama gear wajib diisi.');
      return;
    }
    const parsedPrice = Number(packagePriceIdr);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError('Harga paket harus angka 0 atau lebih.');
      return;
    }

    const payload = {
      expedition_id: expeditionId || null,
      name: name.trim(),
      spec_label: specLabel.trim() || null,
      category: category.trim() || 'lainnya',
      description: description.trim() || null,
      package_price_idr: parsedPrice,
      pickup_point: pickupPoint.trim() || null,
      image_r2_key: imageR2Key.trim() || null,
      is_active: isActive,
    };

    setSaving(true);
    try {
      if (isEdit && gear) {
        await apiRequest(`/admin/gears/${encodeURIComponent(gear.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onSaved(`Gear "${payload.name}" berhasil diperbarui.`);
      } else {
        await apiRequest('/admin/gears', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onSaved(`Gear "${payload.name}" berhasil ditambahkan.`);
      }
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized();
        return;
      }
      setError(getErrorMessage(err, 'Gagal menyimpan data gear.'));
    } finally {
      setSaving(false);
    }
  }

  const previewUrl = imageR2Key ? buildUploadUrl(imageR2Key) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-900">
            {isEdit ? 'Edit Gear' : 'Tambah Gear Baru'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
          >
            Tutup
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Nama Gear</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Tenda Dome 2P"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Label Spesifikasi</label>
              <input
                type="text"
                value={specLabel}
                onChange={(e) => setSpecLabel(e.target.value)}
                placeholder="Contoh: Waterproof 3000mm"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Kategori</label>
              <input
                list="gear-categories"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                required
              />
              <datalist id="gear-categories">
                {GEAR_CATEGORIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Lingkup Ekspedisi</label>
              <select
                value={expeditionId}
                onChange={(e) => setExpeditionId(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Global (semua ekspedisi)</option>
                {expeditions.map((exp) => (
                  <option key={exp.id} value={exp.id}>
                    {exp.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Harga Paket (IDR)</label>
              <input
                type="number"
                min={0}
                value={packagePriceIdr}
                onChange={(e) => setPackagePriceIdr(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Titik Pickup</label>
              <input
                type="text"
                value={pickupPoint}
                onChange={(e) => setPickupPoint(e.target.value)}
                placeholder="Basecamp / Meeting point"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Deskripsi</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Gambar Gear</label>
            <div className="flex items-center gap-4">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Preview gear"
                  className="h-16 w-16 rounded-md border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-md border border-dashed border-slate-300 bg-white text-[11px] text-slate-400">
                  Kosong
                </div>
              )}
              <div className="flex-1 space-y-1">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleImageChange}
                  disabled={uploading}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-1 file:text-xs file:font-medium hover:file:bg-slate-50"
                />
                <div className="text-[11px] text-slate-500">
                  {uploading ? 'Lagi upload...' : imageR2Key ? `Key: ${imageR2Key}` : 'JPG / PNG / WebP, maks 5 MB.'}
                </div>
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="rounded border-slate-300"
            />
            Aktif di katalog
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : isEdit ? 'Simpan Perubahan' : 'Tambah Gear'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}