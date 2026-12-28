export type UserRole = 'user' | 'organizer' | 'admin';

export type TripStatus = 'draft' | 'open' | 'full' | 'completed' | 'cancelled';

export type BookingStatus = 'pending' | 'paid' | 'cancelled' | 'expired';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  created_at?: string;
}

export interface LoginResponse {
  token: string;
  user: User;
}

export interface AdminStats {
  trips: {
    total_trips: number | null;
    open_trips: number | null;
    total_seats_booked: number | null;
  } | null;
  bookings: {
    pending_bookings: number | null;
    paid_bookings: number | null;
    revenue_paid_idr: number | null;
  } | null;
}

export interface Trip {
  id: string;
  organizer_id: string;
  title: string;
  slug: string;
  destination: string;
  meeting_point: string | null;
  start_date: string;
  end_date: string;
  price_idr: number;
  quota_total: number;
  quota_booked: number;
  quota_left: number;
  status: TripStatus;
  cover_image_key: string | null;
  updated_at: string;
  organizer_name: string;
}

export interface Booking {
  id: string;
  booking_code: string;
  trip_id: string;
  seats: number;
  total_price_idr: number;
  status: BookingStatus;
  payment_proof_key: string | null;
  created_at: string;
  user_name: string;
  user_email: string;
  user_phone: string | null;
  trip_title: string;
  start_date: string;
}

export interface AuditLog {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata_json: string | null;
  created_at: string;
  actor_name: string | null;
  actor_email: string | null;
}
