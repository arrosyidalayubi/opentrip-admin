export type UserRole = 'hiker' | 'guide' | 'admin';

export interface User {
  id: string;
  full_name: string;
  email: string;
  phone_e164: string | null;
  role: UserRole;
  city: string | null;
  avatar_r2_key?: string | null;
  avatar_url?: string | null;
  email_verified_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface LoginResponse {
  user: User;
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

export interface MeStats {
  upcoming_trips: number;
  pending_payments: number;
  completed_trips: number;
  total_elevation_gain_m: number;
  unique_mountains: number;
  bookmarks_count: number;
  active_sessions_count: number;
}

export interface LegalAcceptance {
  doc_type: string;
  version: string;
  accepted: boolean;
  accepted_at: string | null;
}

export interface MeResponse {
  user: User;
  stats: MeStats;
  legal_acceptances: LegalAcceptance[];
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

export interface MountainItem {
  id: string;
  slug: string;
  name: string;
  province: string | null;
  region: string | null;
  elevation_m: number | null;
  cover_r2_key: string | null;
}

export type ScheduleStatus = 'open' | 'full' | 'closed' | 'cancelled';

export type TrailStatus = 'open' | 'caution' | 'closed';

export type ExpeditionDifficulty = 'easy' | 'moderate' | 'hard';

export interface ExpeditionItem {
  id: string;
  slug: string;
  title: string;
  route_name: string | null;
  difficulty: ExpeditionDifficulty | string;
  duration_days: number | null;
  duration_nights: number | null;
  distance_km: number | null;
  elevation_gain_m: number | null;
  base_price_idr: number;
  rating_avg: number | null;
  review_count: number | null;
  trail_status: TrailStatus | string;
  meeting_point: string | null;
  timezone: string | null;
  mountain_name: string | null;
  province: string | null;
  region: string | null;
  elevation_m: number | null;
  cover_r2_key: string | null;
  next_start_date?: string | null;
}

export interface CreateSchedulePayload {
  expedition_id: string;
  start_date: string;
  end_date: string;
  briefing_at: string;
  price_idr: number;
  quota_total: number;
  registration_deadline: string;
  default_gear_stock: number;
}

export interface CreateScheduleResponse {
  schedule_id: string;
  expedition_id: string;
  start_date: string;
  end_date: string;
  quota_total: number;
  quota_left: number;
  initialized_gear_count: number;
  status: ScheduleStatus;
}

export interface UpdateGearStockPayload {
  schedule_id: string;
  gear_id: string;
  stock_total: number;
}

export interface UpdateTrailStatusPayload {
  status: TrailStatus;
  reason?: string | null;
  source: string;
}

export type RescheduleStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface RescheduleRequest {
  id: string;
  booking_id: string;
  from_schedule_id: string;
  to_schedule_id: string;
  price_diff_idr: number;
  status: RescheduleStatus;
  reason: string | null;
  created_at: string;
  booking_code: string;
  user_name: string;
  from_start_date: string;
  to_start_date: string;
}

export type SosStatus = 'active' | 'acknowledged' | 'cancelled_by_user' | 'resolved';

export interface SosEvent {
  id: string;
  booking_id: string | null;
  user_id: string | null;
  latitude: number | null;
  longitude: number | null;
  altitude_m: number | null;
  accuracy_m: number | null;
  battery_pct: number | null;
  transport_mode: string | null;
  note: string | null;
  status: SosStatus;
  captured_at: string | null;
  received_at: string;
  cancelled_at: string | null;
  hiker_name: string | null;
  hiker_phone: string | null;
  booking_code: string | null;
  expedition_title: string | null;
}

export interface CheckinPayload {
  booking_code: string;
  qr_token: string;
  mark_gear_picked_up: boolean;
}