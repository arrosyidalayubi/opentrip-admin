import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  LogOut,
  Map,
  Mountain,
  ShieldAlert,
  Ticket,
  Users
} from 'lucide-react';
import { AuditLogsView } from './components/AuditLogsView';
import { BookingsView } from './components/BookingsView';
import { DashboardView } from './components/DashboardView';
import { LoginView } from './components/LoginView';
import { TripsView } from './components/TripsView';
import { apiRequest, clearStoredToken, getStoredToken } from './lib/api';
import type { MeResponse, User } from './types';
import { UsersView } from './components/UsersView';

type TabKey = 'dashboard' | 'trips' | 'bookings' | 'users' | 'audit';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState<boolean>(() => Boolean(getStoredToken()));
  const [tab, setTab] = useState<TabKey>('dashboard');

  const handleForceLogout = useCallback(() => {
    clearStoredToken();
    setUser(null);
    setTab('dashboard');
  }, []);

  const handleLogout = useCallback(async () => {
    if (getStoredToken()) {
      await apiRequest('/auth/logout', { method: 'POST' }).catch(() => undefined);
    }
    handleForceLogout();
  }, [handleForceLogout]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;

    let active = true;

    apiRequest<MeResponse>('/me')
      .then((res) => {
        if (!active) return;
        if (res.user.role === 'admin' || res.user.role === 'guide') {
          setUser(res.user);
          setTab(res.user.role === 'admin' ? 'dashboard' : 'bookings');
        } else {
          clearStoredToken();
        }
      })
      .catch(() => {
        if (!active) return;
        clearStoredToken();
      })
      .finally(() => {
        if (active) setBooting(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Memeriksa sesi...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        onSuccess={(loggedInUser) => {
          setUser(loggedInUser);
          setTab(loggedInUser.role === 'admin' ? 'dashboard' : 'bookings');
        }}
      />
    );
  }

  const navItems: { key: TabKey; label: string; icon: typeof LayoutDashboard }[] = [
    ...(user.role === 'admin'
      ? [{ key: 'dashboard' as TabKey, label: 'Dashboard', icon: LayoutDashboard }]
      : []),
    { key: 'trips', label: 'Ekspedisi & Jadwal', icon: Map },
    { key: 'bookings', label: 'Operasional', icon: Ticket },
    ...(user.role === 'admin'
  ? [{ key: 'users' as TabKey, label: 'Pengguna', icon: Users }]
  : []),
    ...(user.role === 'admin'
      
      ? [{ key: 'audit' as TabKey, label: 'Audit Log', icon: ShieldAlert }]
      : []),
    
  ];

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 md:flex-row">
      <aside className="flex w-full flex-col border-b border-slate-200 bg-white md:w-60 md:border-r md:border-b-0">
        <div className="flex items-center gap-2.5 border-b border-slate-100 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
            <Mountain className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">OpenTrip Admin</div>
            <div className="text-[11px] font-medium text-emerald-700 uppercase">
              {user.role}
            </div>
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto p-3 md:flex-1 md:flex-col">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center justify-between gap-2 border-t border-slate-100 p-4">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-slate-900">
              {user.full_name}
            </div>
            <div className="truncate text-[11px] text-slate-500">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            title="Keluar"
            className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-700"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>

      <main className="flex-1 p-5 md:p-8">
        {tab === 'dashboard' && user.role === 'admin' && (
          <DashboardView
            onGoBookings={() => setTab('bookings')}
            onGoAudit={() => setTab('audit')}
            onUnauthorized={handleForceLogout}
          />
        )}
        {tab === 'trips' && (
          <TripsView role={user.role} onUnauthorized={handleForceLogout} />
        )}
        {tab === 'bookings' && (
          <BookingsView role={user.role} onUnauthorized={handleForceLogout} />
        )}
        {tab === 'users' && user.role === 'admin' && (
          <UsersView
            currentUserId={user.id}
            role={user.role}
            onUnauthorized={handleForceLogout}
          />
        )}
        {tab === 'audit' && user.role === 'admin' && (
          <AuditLogsView onUnauthorized={handleForceLogout} />
        )}
      </main>
    </div>
  );
}

export default App;