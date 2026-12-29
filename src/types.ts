export type UserRole = 'hiker' | 'guide' | 'admin';

export interface User {
  id: string;
  full_name: string;
  email: string;
  phone_e164: string | null;
  role: UserRole;
  city: string | null;
  avatar_r2_key?: string | null;
  email_verified_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface LoginResponse {
  user: User;
  access_token?: string;
  refresh_token?: string;
  token?: string;
  token_type?: string;
  expires_in?: number;
}

export interface MeResponse {
  user?: User;
  profile?: User;
  id?: string;
  full_name?: string;
  email?: string;
  phone_e164?: string | null;
  role?: UserRole;
  city?: string | null;
  avatar_r2_key?: string | null;
  email_verified_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface RevenueByOrderType {
  tx_count: number;
  total_idr: number;
}

export interface AdminOverview {
  currency: string;
  published_expeditions: number;
  open_schedules: number;
  pending_reschedule_requests: number;
  bookings_by_status: Record<string, number>;
  revenue: {
    gross_paid_idr: number;
    by_order_type: Record<string, RevenueByOrderType>;
  };
}

export interface AuditLog {
  id: string;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata_json: string | null;
  ip_address: string | null;
  created_at: string;
}