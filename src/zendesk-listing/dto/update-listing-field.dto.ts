import { IsIn, IsNotEmpty, IsString } from 'class-validator';

export class UpdateListingFieldDto {
  @IsString()
  @IsNotEmpty()
  internalName: string; // used to identify the listing

  @IsString()
  @IsNotEmpty()
  field: string; // Supported fields:
  // Access & Security: access_code, building_access_code, access_buzzer_mode (boolean), access_buzzer_time
  // WiFi: building_wifi, building_wifi_passwd, apt_wifi, apt_wifi_passwd
  // Building & Unit: building_number, unit_id, building, elementor_apt_link_id, floor_number, mailbox_number
  // Parking: parking_spot_number, parking_instructions, parking_garage_level, parking_instructions_level
  // Property Management: breezeway_property_id, ru_prop_id, hyatus_unit_phone
  // Instructions: trash_room_instructions, elevator_instructions, apt_facts, apartment_notes
  // Status & Dates: apartment_attributes_apt_ready (boolean), show_admin_portal (boolean), apt_launch_date, apt_end_date, current_occupant
  // Portal Pages: guest_portal_page, same_day_guest_portal_page
  // Security Features: fortress (boolean)
  // Parcel Management: parcel_pending_package_room, parcel_pending_min_stay, parcel_pending_apt_exception (boolean), parcel_pending_apt_exception_reason
  // System: last_modified
  // Basic listing: checkin_time, checkout_time, bedrooms, bathrooms, city, etc.
  // Multiunit Boolean Fields: dynamic_min_stay_regulation (boolean), auto_open_future_dates (boolean), uses_key_cafe (boolean), multi_show_admin_portal (boolean)
  // Multiunit Other Fields: number_of_available_units, unblock_future_months_start, ru_location_id, city_weight, cleaning_request_form, google_maps_url, multi_building, etc.

  @IsNotEmpty()
  value: any; // will be casted appropriately (e.g. to int/time/boolean) if needed

  @IsString()
  @IsIn(['multiunit_attributes', 'apartment_attributes', 'cities'])
  table: string; // source table to update
}
