export interface ApartmentRaw {
  city: string;
  building: string;
  internalName: string;
  unitNumber: string;
  aptReady?: string;
  parking_spot_number?: string;
  access_code?: string;
  apt_wifi?: string;
  apt_wifi_passwd?: string;
  access_buzzer_mode?: boolean;
  checkin_time: string | number;
  checkout_time: string | number;
  building_wifi: string;
  building_access_code: string;
  bedrooms: string;
  bathrooms: string;
}

export interface ReservationRaw {
  reservation_id: string;
  name: string;
  sur_name: string;
  date_from: string;
  date_to: string;
  listing_name: string;
  email: string;
  phone: string;
  number_of_guests: number;
  client_price: number;
  channel_name: string;
  last_mod: string;
  reservation_status: string;
  internal_name: string;
  number_of_vehicles?: number;
  attach_one_day_gap_fix?: number;
  apt_entered?: string | number;
  vehicle_type?: string;
  apt_codes?: string;
  token?: string;
  guest_arrived_summary?: number;
  late_checkout?: number;
  early_checkin?: number;
  checked_in?: number;
  portal_farewell?: boolean;
}

export interface UnitData {
  internalName: string;
  unitNumber: string;
  keycafeKey: string;
  keycafe_key_id: string;
  status: string[];
  reservations: ReservationUI[];
  aptReady?: string;
  parking_spot_number?: string;
  access_code?: string;
  apt_wifi?: string;
  apt_wifi_passwd?: string;
  buzzMode?: boolean;
  building_access_code: string;
  building_wifi: string;
  bedrooms: string;
  bathrooms: string;
}

export interface ReservationUI {
  reservation_id: string;
  guest_name: string;
  date_from: string;
  date_to: string;
  listing_name: string;
  email: string;
  phone: string;
  guests: number;
  clientPrice: number;
  listingName: string;
  channel: string;
  lastModified: string;
  status: string;
  guest_portal_page?: string;
  number_of_vehicles?: number;
  farewell?: boolean;
}
