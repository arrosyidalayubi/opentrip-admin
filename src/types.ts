export type UserRole = 'hiker' | 'guide' | 'admin';
export type UserStatusFilter = 'all' | 'active' | 'inactive' | 'deleted';

export interface User {
  id: string;
  full_name: string;
  email: string;
  phone_e164: string | null;
  role: UserRole;
  city: string | null;
  is_active?: boolean;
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

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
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
  summit_name?: string | null;
  latitude?: number;
  longitude?: number;
  description?: string;
  cover_r2_key: string | null;
}

export interface CreateMountainPayload {
  slug?: string;
  name: string;
  province: string;
  region: string;
  elevation_m: number;
  summit_name?: string | null;
  latitude: number;
  longitude: number;
  description: string;
  cover_r2_key?: string | null;
}

export interface AdminUserItem {
  id: string;
  full_name: string;
  email: string;
  phone_e164: string | null;
  role: UserRole;
  city?: string | null;
  is_active: boolean;
  email_verified_at?: string | null;
  created_at: string | null;
  updated_at: string | null;
  deleted_at?: string | null;
  guide_id?: string | null;
  guide_name?: string | null;
  guide_is_active?: boolean | null;
  booking_count?: number;
}

export interface AdminUserStats {
  total_users: number;
  hikers: number;
  guides: number;
  admins: number;
  active_users: number;
  inactive_users: number;
}

export interface AdminUserListResponse {
  items: AdminUserItem[];
  total: number;
  limit: number;
  offset: number;
  stats?: AdminUserStats;
}

export interface AdminUserUpdateResponse {
  id: string;
  role: UserRole;
  is_active: boolean;
  guide_id: string | null;
  guide_action: 'created' | 'reactivated' | 'deactivated' | 'none';
  sessions_revoked: boolean;
  updated_at?: string;
  unchanged: boolean;
}

export interface AdminUserBookingRow {
  id: string;
  booking_code: string;
  status: string;
  participant_count: number;
  checked_in_at: string | null;
  created_at: string | null;
  start_date: string;
  end_date: string;
  expedition_title: string;
}

export interface AdminUserAuditRow {
  id: string;
  actor_user_id: string | null;
  actor_name: string | null;
  action: string;
  metadata_json: string | null;
  ip_address: string | null;
  created_at: string;
}

export interface AdminUserDetailResponse {
  user: AdminUserItem;
  booking_summary: Record<string, number>;
  recent_bookings: AdminUserBookingRow[];
  recent_audit_logs: AdminUserAuditRow[];
}

export interface AdminGuideItem {
  id: string;
  user_id: string | null;
  display_name: string;
  nickname: string | null;
  phone_e164: string;
  certification: string | null;
  experience_years: number;
  tip_qris_payload: string | null;
  tip_bank_info: string | null;
  avatar_r2_key: string | null;
  is_active: boolean;
  user_email: string | null;
  user_full_name: string | null;
  user_role: UserRole | null;
}



export interface GuideOption {
  id: string;
  display_name: string;
  user_id: string | null;
  is_active?: boolean;
  user_full_name?: string | null;
  user_email?: string | null;
  user_role?: UserRole | null;
}

export type UpdateMountainPayload = Partial<CreateMountainPayload>;

export type ScheduleStatus = 'open' | 'full' | 'closed' | 'completed' | 'cancelled';
export type TrailStatus = 'open' | 'caution' | 'closed';
export type ExpeditionDifficulty = 'easy' | 'moderate' | 'hard';
export type ExpeditionTimezone = 'Asia/Jakarta' | 'Asia/Makassar' | 'Asia/Jayapura';

export interface ExpeditionItem {
  id: string;
  slug: string;
  mountain_id?: string;
  lead_guide_id?: string | null;
  lead_guide_name?: string | null;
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
  trail_status_reason?: string | null;
  trail_status_source?: string | null;
  trail_status_updated_at?: string | null;
  meeting_point: string | null;
  timezone: string | null;
  mountain_name: string | null;
  province: string | null;
  region: string | null;
  elevation_m: number | null;
  cover_r2_key: string | null;
  inclusions?: string[];
  exclusions?: string[];
  is_published?: boolean;
  schedule_count?: number;
  open_schedule_count?: number;
  next_start_date?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface CreateExpeditionPayload {
  slug?: string;
  mountain_id: string;
  lead_guide_id?: string | null;
  title: string;
  route_name: string;
  difficulty: ExpeditionDifficulty;
  duration_days: number;
  duration_nights: number;
  distance_km: number;
  elevation_gain_m: number;
  meeting_point: string;
  timezone: ExpeditionTimezone;
  base_price_idr: number;
  inclusions: string[];
  exclusions: string[];
  is_published: boolean;
}

export type UpdateExpeditionPayload = Partial<CreateExpeditionPayload>;

export interface ItineraryDay {
  id?: string;
  day_number: number;
  title: string;
  description: string;
  start_elevation_m: number | null;
  end_elevation_m: number | null;
  camp_name: string | null;
  distance_km: number | null;
}

export type WaypointKind =
  | 'gate'
  | 'post'
  | 'water'
  | 'camp'
  | 'junction'
  | 'summit'
  | 'signal';

export interface WaypointItem {
  id?: string;
  name: string;
  kind: WaypointKind;
  latitude: number;
  longitude: number;
  elevation_m: number | null;
  has_signal: boolean | number;
  note: string | null;
  sort_order?: number;
}

export type RescueRole = 'sar' | 'ranger' | 'basecamp' | 'medical';

export interface RescueContact {
  id?: string;
  role: RescueRole;
  name: string;
  phone_e164: string;
  description: string | null;
  sort_order?: number;
}

export type GearCategory =
  | 'sleep'
  | 'apparel'
  | 'pack'
  | 'shelter'
  | 'safety'
  | 'lighting'
  | 'other';

export interface GearRequirement {
  id?: string;
  gear_id: string | null;
  title: string;
  spec_label: string | null;
  category: GearCategory;
  is_required: boolean | number;
  sort_order?: number;
}

export interface GearItem {
  id: string;
  expedition_id: string | null;
  expedition_title?: string | null;
  name: string;
  spec_label: string | null;
  category: GearCategory;
  description: string | null;
  package_price_idr: number;
  pickup_point: string;
  image_r2_key: string | null;
  is_active: boolean;
}

export interface CreateGearPayload {
  expedition_id?: string | null;
  name: string;
  spec_label?: string | null;
  category: GearCategory;
  description?: string | null;
  package_price_idr: number;
  pickup_point: string;
  image_r2_key?: string | null;
  is_active: boolean;
}

export type UpdateGearPayload = Partial<CreateGearPayload>;

export interface ScheduleItem {
  id: string;
  expedition_id: string;
  expedition_title?: string;
  expedition_slug?: string;
  mountain_name?: string;
  start_date: string;
  end_date: string;
  briefing_at: string;
  price_idr: number;
  quota_total: number;
  quota_left: number;
  registration_deadline: string;
  status: ScheduleStatus;
  gear_stock_count?: number;
  active_bookings_count?: number;
  created_at?: string;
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

export interface UpdateSchedulePayload {
  start_date?: string;
  end_date?: string;
  briefing_at?: string;
  registration_deadline?: string;
  price_idr?: number;
  quota_total?: number;
  status?: ScheduleStatus;
}

export interface ScheduleGearStock {
  schedule_id: string;
  gear_id: string;
  stock_total: number;
  stock_reserved: number;
  stock_available: number;
  name: string;
  spec_label: string | null;
  category: GearCategory;
  package_price_idr: number;
  pickup_point: string;
  image_r2_key: string | null;
  is_active: boolean | number;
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

export interface AdminExpeditionDetail {
  expedition: ExpeditionItem;
  itinerary_days: ItineraryDay[];
  waypoints: WaypointItem[];
  rescue_contacts: RescueContact[];
  gear_requirements: GearRequirement[];
  schedules: ScheduleItem[];
  gear_items: GearItem[];
}

export type BookingStatus =
  | 'pending_payment'
  | 'confirmed'
  | 'active'
  | 'completed'
  | 'expired'
  | 'cancelled'
  | 'refunded';

export type SimaksiStatus =
  | 'awaiting_payment'
  | 'submitted'
  | 'verified'
  | 'rejected';

export interface AdminBookingRow {
  id: string;
  booking_code: string;
  user_id: string;
  schedule_id: string;
  participant_count: number;
  status: BookingStatus;
  simaksi_status: SimaksiStatus;
  currency: string;
  total_amount_idr: number;
  checked_in_at: string | null;
  cancelled_at: string | null;
  refund_amount_idr: number;
  created_at: string;
  updated_at: string;
  buyer_name: string;
  buyer_email: string;
  buyer_phone: string | null;
  start_date: string;
  end_date: string;
  expedition_id: string;
  expedition_title: string;
  certificate_number: string | null;
  certificate_issued_at: string | null;
}

export interface AdminBookingParticipant {
  id: string;
  full_name: string;
  id_type: string;
  id_number_last4: string;
  phone_e164: string;
  emergency_contact_name: string;
  emergency_contact_phone_e164: string;
}

export interface AdminBookingGearRental {
  id: string;
  gear_id: string;
  quantity: number;
  unit_price_idr: number;
  subtotal_idr: number;
  status: string;
  gear_name: string;
  spec_label: string | null;
}

export interface AdminPaymentOrder {
  id: string;
  order_type: string;
  provider: string;
  provider_ref: string | null;
  method: string;
  amount_idr: number;
  status: string;
  paid_at: string | null;
  expires_at: string;
  created_at: string;
}

export interface AdminCertificate {
  id: string;
  certificate_number: string;
  issued_at: string;
}

export interface AdminBookingDetail {
  booking: AdminBookingRow & {
    trip_subtotal_idr: number;
    gear_rental_subtotal_idr: number;
    service_fee_idr: number;
    waiver_accepted_at: string;
    waiver_version: string;
    checklist_confirmed_at: string | null;
    cancellation_reason: string | null;
    briefing_at: string;
    meeting_point: string;
  };
  participants: AdminBookingParticipant[];
  gear_rentals: AdminBookingGearRental[];
  payment_orders: AdminPaymentOrder[];
  certificate: AdminCertificate | null;
}

export interface GuideItem {
  id: string;
  user_id: string | null;
  display_name: string;
  nickname: string | null;
  phone_e164: string;
  certification: string | null;
  experience_years: number;
  tip_qris_payload: string | null;
  tip_bank_info: string | null;
  avatar_r2_key: string | null;
  is_active: boolean;
  user_email?: string | null;
  user_full_name?: string | null;
  user_role?: UserRole | null;
}

export interface CreateGuidePayload {
  display_name: string;
  nickname?: string | null;
  phone_e164: string;
  certification?: string | null;
  experience_years?: number;
  tip_qris_payload?: string | null;
  tip_bank_info?: string | null;
  avatar_r2_key?: string | null;
  is_active?: boolean;
}

export type UpdateGuidePayload = Partial<CreateGuidePayload>;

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