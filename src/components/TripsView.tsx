import { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Calendar,
  ClipboardList,
  Database,
  Mountain,
  Package,
} from 'lucide-react';
import { ApiError, apiRequest, formatApiError } from '../lib/api';
import type {
  ExpeditionItem,
  MountainItem,
  PaginatedResponse,
  UserRole,
} from '../types';
import { ExpeditionsTab } from './ExpeditionsTab';
import { MountainsTab } from './MountainsTab';
import { SchedulesTab } from './SchedulesTab';
import { GearsTab } from './GearsTab';
import { GuidesTab } from './GuidesTab';
import { GlobalBookingsTab } from './GlobalBookingsTab';

interface TripsViewProps {
  role: UserRole;
  onUnauthorized: () => void;
}

type SubTab =
  | 'mountains'
  | 'expeditions'
  | 'schedules'
  | 'gears'
  | 'guides'
  | 'bookings';

export function TripsView({ role, onUnauthorized }: TripsViewProps) {
  const isAdmin = role === 'admin';
  const [subTab, setSubTab] = useState<SubTab>('expeditions');

  // Shared mountains list (dipakai tab Gunung + filter & editor Ekspedisi)
  const [mountains, setMountains] = useState<MountainItem[]>([]);
  const [mountainsLoading, setMountainsLoading] = useState(isAdmin);
  const [mountainsError, setMountainsError] = useState<string | null>(null);
  const [mountainsRefreshKey, setMountainsRefreshKey] = useState(0);

  // Dropdown ekspedisi (termasuk draft) untuk tab Jadwal, Gear, & Booking Global
  const [expeditions, setExpeditions] = useState<ExpeditionItem[]>([]);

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
    if (
      !isAdmin ||
      (subTab !== 'schedules' && subTab !== 'gears' && subTab !== 'bookings')
    ) {
      return;
    }
    let active = true;

    apiRequest<PaginatedResponse<ExpeditionItem>>('/admin/expeditions?limit=100')
      .then((res) => {
        if (!active) return;
        setExpeditions(Array.isArray(res.items) ? res.items : []);
      })
      .catch((err: unknown) => {
        if (active && err instanceof ApiError && err.status === 401) {
          onUnauthorized();
        }
      });

    return () => {
      active = false;
    };
  }, [isAdmin, subTab, onUnauthorized]);

  function refreshMountains() {
    setMountainsLoading(true);
    setMountainsError(null);
    setMountainsRefreshKey((k) => k + 1);
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Ekspedisi &amp; Jadwal</h2>
        <p className="text-sm text-slate-500">
          Kelola data gunung, paket ekspedisi, jadwal keberangkatan, gear, pemandu, dan booking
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
          Ekspedisi
        </button>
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
          Jadwal
        </button>
        <button
          type="button"
          onClick={() => setSubTab('gears')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
            subTab === 'gears'
              ? 'bg-emerald-600 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Package className="h-4 w-4" />
          Katalog Gear
        </button>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setSubTab('guides')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              subTab === 'guides'
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <BadgeCheck className="h-4 w-4" />
            Pemandu
          </button>
        )}
        <button
          type="button"
          onClick={() => setSubTab('bookings')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
            subTab === 'bookings'
              ? 'bg-emerald-600 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ClipboardList className="h-4 w-4" />
          Booking Global
        </button>
      </div>

      {subTab === 'mountains' && isAdmin && (
        <MountainsTab
          mountains={mountains}
          loading={mountainsLoading}
          error={mountainsError}
          onRefresh={refreshMountains}
          onUnauthorized={onUnauthorized}
        />
      )}

      {subTab === 'expeditions' && (
        <ExpeditionsTab
          role={role}
          mountains={mountains}
          onOpenSchedules={isAdmin ? () => setSubTab('schedules') : undefined}
          onUnauthorized={onUnauthorized}
        />
      )}

      {subTab === 'schedules' && (
        <SchedulesTab
          isAdmin={isAdmin}
          expeditions={expeditions}
          onUnauthorized={onUnauthorized}
        />
      )}

      {subTab === 'gears' && (
        <GearsTab
          isAdmin={isAdmin}
          expeditions={expeditions}
          onUnauthorized={onUnauthorized}
        />
      )}

      {subTab === 'guides' && isAdmin && (
        <GuidesTab role={role} onUnauthorized={onUnauthorized} />
      )}

      {subTab === 'bookings' && (
        <GlobalBookingsTab
          isAdmin={isAdmin}
          expeditions={expeditions}
          onUnauthorized={onUnauthorized}
        />
      )}
    </div>
  );
}