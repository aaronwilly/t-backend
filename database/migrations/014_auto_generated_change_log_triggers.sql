-- AUTO-GENERATED Change Log Triggers
-- Generated at: 2025-11-20T08:03:57.458Z
-- DO NOT EDIT MANUALLY - Regenerate using: node scripts/generate-change-log-triggers.js

-- ============================================
-- TRIGGER: apartment_attributes_change_log
-- Table: apartment_attributes
-- Columns tracked: 43
-- ============================================

DROP TRIGGER IF EXISTS apartment_attributes_change_log;

DELIMITER $$

CREATE TRIGGER apartment_attributes_change_log
AFTER UPDATE ON apartment_attributes
FOR EACH ROW
BEGIN
  DECLARE changed_by_user VARCHAR(255);
  DECLARE source_service VARCHAR(100);
  DECLARE old_row TEXT;
  DECLARE new_row TEXT;
  
  SET changed_by_user = @change_log_user;
  SET source_service = COALESCE(@change_log_source, 'database_trigger');
  
  -- Capture entire row as concatenated string (ALL 43 columns)
  SET old_row = CONCAT_WS('|',
    IFNULL(OLD.multiunit_id, ''),
    IFNULL(OLD.unit_number, ''),
    IFNULL(OLD.internal_name, ''),
    IFNULL(OLD.access_code, ''),
    IFNULL(OLD.building_wifi, ''),
    IFNULL(OLD.building_wifi_passwd, ''),
    IFNULL(OLD.apt_wifi, ''),
    IFNULL(OLD.apt_wifi_passwd, ''),
    IFNULL(OLD.building_number, ''),
    IFNULL(OLD.parking_spot_number, ''),
    IFNULL(OLD.elementor_apt_link_id, ''),
    IFNULL(OLD.trash_room_instructions, ''),
    IFNULL(OLD.elevator_instructions, ''),
    IFNULL(OLD.fortress, ''),
    IFNULL(OLD.parking_instructions, ''),
    IFNULL(OLD.parking_garage_level, ''),
    IFNULL(OLD.parcel_pending_min_stay, ''),
    IFNULL(OLD.parking_instructions_level, ''),
    IFNULL(OLD.parcel_pending_package_room, ''),
    IFNULL(OLD.parcel_pending_apt_exception, ''),
    IFNULL(OLD.parcel_pending_apt_exception_reason, ''),
    IFNULL(OLD.apartment_attributes_apt_ready, ''),
    IFNULL(OLD.current_occupant, ''),
    IFNULL(OLD.apt_launch_date, ''),
    IFNULL(OLD.show_admin_portal, ''),
    IFNULL(OLD.building_access_code, ''),
    IFNULL(OLD.guest_portal_page, ''),
    IFNULL(OLD.same_day_guest_portal_page, ''),
    IFNULL(OLD.building, ''),
    IFNULL(OLD.breezeway_property_id, ''),
    IFNULL(OLD.access_buzzer_mode, ''),
    IFNULL(OLD.hyatus_unit_phone, ''),
    IFNULL(OLD.access_buzzer_time, ''),
    IFNULL(OLD.address, ''),
    IFNULL(OLD.apt_facts, ''),
    IFNULL(OLD.ru_prop_id, ''),
    IFNULL(OLD.id, ''),
    IFNULL(OLD.unit_id, ''),
    IFNULL(OLD.apt_end_date, ''),
    IFNULL(OLD.last_modified, ''),
    IFNULL(OLD.floor_number, ''),
    IFNULL(OLD.apartment_notes, ''),
    IFNULL(OLD.mailbox_number, '')
  );
  
  SET new_row = CONCAT_WS('|',
    IFNULL(NEW.multiunit_id, ''),
    IFNULL(NEW.unit_number, ''),
    IFNULL(NEW.internal_name, ''),
    IFNULL(NEW.access_code, ''),
    IFNULL(NEW.building_wifi, ''),
    IFNULL(NEW.building_wifi_passwd, ''),
    IFNULL(NEW.apt_wifi, ''),
    IFNULL(NEW.apt_wifi_passwd, ''),
    IFNULL(NEW.building_number, ''),
    IFNULL(NEW.parking_spot_number, ''),
    IFNULL(NEW.elementor_apt_link_id, ''),
    IFNULL(NEW.trash_room_instructions, ''),
    IFNULL(NEW.elevator_instructions, ''),
    IFNULL(NEW.fortress, ''),
    IFNULL(NEW.parking_instructions, ''),
    IFNULL(NEW.parking_garage_level, ''),
    IFNULL(NEW.parcel_pending_min_stay, ''),
    IFNULL(NEW.parking_instructions_level, ''),
    IFNULL(NEW.parcel_pending_package_room, ''),
    IFNULL(NEW.parcel_pending_apt_exception, ''),
    IFNULL(NEW.parcel_pending_apt_exception_reason, ''),
    IFNULL(NEW.apartment_attributes_apt_ready, ''),
    IFNULL(NEW.current_occupant, ''),
    IFNULL(NEW.apt_launch_date, ''),
    IFNULL(NEW.show_admin_portal, ''),
    IFNULL(NEW.building_access_code, ''),
    IFNULL(NEW.guest_portal_page, ''),
    IFNULL(NEW.same_day_guest_portal_page, ''),
    IFNULL(NEW.building, ''),
    IFNULL(NEW.breezeway_property_id, ''),
    IFNULL(NEW.access_buzzer_mode, ''),
    IFNULL(NEW.hyatus_unit_phone, ''),
    IFNULL(NEW.access_buzzer_time, ''),
    IFNULL(NEW.address, ''),
    IFNULL(NEW.apt_facts, ''),
    IFNULL(NEW.ru_prop_id, ''),
    IFNULL(NEW.id, ''),
    IFNULL(NEW.unit_id, ''),
    IFNULL(NEW.apt_end_date, ''),
    IFNULL(NEW.last_modified, ''),
    IFNULL(NEW.floor_number, ''),
    IFNULL(NEW.apartment_notes, ''),
    IFNULL(NEW.mailbox_number, '')
  );
  
  -- Log row-level change if anything changed
  IF old_row != new_row THEN
    INSERT INTO change_logs (
      table_name, record_id, field_name, old_value, new_value, changed_by, source, metadata
    ) VALUES (
      'apartment_attributes',
      NEW.internal_name,
      '_row_update',
      old_row,
      new_row,
      changed_by_user,
      source_service,
      JSON_OBJECT('change_type', 'row_update', 'columns_tracked', 43)
    );
  END IF;
  
  -- Log individual field changes for important fields
  
  IF OLD.multiunit_id != NEW.multiunit_id OR (OLD.multiunit_id IS NULL) != (NEW.multiunit_id IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('apartment_attributes', NEW.internal_name, 'multiunit_id', OLD.multiunit_id, NEW.multiunit_id, changed_by_user, source_service);
  END IF;

  IF OLD.unit_number != NEW.unit_number OR (OLD.unit_number IS NULL) != (NEW.unit_number IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('apartment_attributes', NEW.internal_name, 'unit_number', OLD.unit_number, NEW.unit_number, changed_by_user, source_service);
  END IF;

  IF OLD.internal_name != NEW.internal_name OR (OLD.internal_name IS NULL) != (NEW.internal_name IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('apartment_attributes', NEW.internal_name, 'internal_name', OLD.internal_name, NEW.internal_name, changed_by_user, source_service);
  END IF;

  IF OLD.access_code != NEW.access_code OR (OLD.access_code IS NULL) != (NEW.access_code IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('apartment_attributes', NEW.internal_name, 'access_code', OLD.access_code, NEW.access_code, changed_by_user, source_service);
  END IF;

  IF OLD.building_wifi != NEW.building_wifi OR (OLD.building_wifi IS NULL) != (NEW.building_wifi IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('apartment_attributes', NEW.internal_name, 'building_wifi', OLD.building_wifi, NEW.building_wifi, changed_by_user, source_service);
  END IF;

  IF OLD.building_wifi_passwd != NEW.building_wifi_passwd OR (OLD.building_wifi_passwd IS NULL) != (NEW.building_wifi_passwd IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('apartment_attributes', NEW.internal_name, 'building_wifi_passwd', OLD.building_wifi_passwd, NEW.building_wifi_passwd, changed_by_user, source_service);
  END IF;

  IF OLD.apt_wifi != NEW.apt_wifi OR (OLD.apt_wifi IS NULL) != (NEW.apt_wifi IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('apartment_attributes', NEW.internal_name, 'apt_wifi', OLD.apt_wifi, NEW.apt_wifi, changed_by_user, source_service);
  END IF;

  IF OLD.apt_wifi_passwd != NEW.apt_wifi_passwd OR (OLD.apt_wifi_passwd IS NULL) != (NEW.apt_wifi_passwd IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('apartment_attributes', NEW.internal_name, 'apt_wifi_passwd', OLD.apt_wifi_passwd, NEW.apt_wifi_passwd, changed_by_user, source_service);
  END IF;

  IF OLD.building_number != NEW.building_number OR (OLD.building_number IS NULL) != (NEW.building_number IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('apartment_attributes', NEW.internal_name, 'building_number', OLD.building_number, NEW.building_number, changed_by_user, source_service);
  END IF;

  IF OLD.parking_spot_number != NEW.parking_spot_number OR (OLD.parking_spot_number IS NULL) != (NEW.parking_spot_number IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('apartment_attributes', NEW.internal_name, 'parking_spot_number', OLD.parking_spot_number, NEW.parking_spot_number, changed_by_user, source_service);
  END IF;
END$$

DELIMITER ;


-- ============================================
-- TRIGGER: multiunit_attributes_change_log
-- Table: multiunit_attributes
-- Columns tracked: 43
-- ============================================

DROP TRIGGER IF EXISTS multiunit_attributes_change_log;

DELIMITER $$

CREATE TRIGGER multiunit_attributes_change_log
AFTER UPDATE ON multiunit_attributes
FOR EACH ROW
BEGIN
  DECLARE changed_by_user VARCHAR(255);
  DECLARE source_service VARCHAR(100);
  DECLARE old_row TEXT;
  DECLARE new_row TEXT;
  
  SET changed_by_user = @change_log_user;
  SET source_service = COALESCE(@change_log_source, 'database_trigger');
  
  -- Capture entire row as concatenated string (ALL 43 columns)
  SET old_row = CONCAT_WS('|',
    IFNULL(OLD.multiunit_id, ''),
    IFNULL(OLD.number_of_available_units, ''),
    IFNULL(OLD.unblock_future_months_start, ''),
    IFNULL(OLD.auto_open_future_dates, ''),
    IFNULL(OLD.ru_location_id, ''),
    IFNULL(OLD.default_min_stay, ''),
    IFNULL(OLD.property_type, ''),
    IFNULL(OLD.city, ''),
    IFNULL(OLD.cleaning_request_form, ''),
    IFNULL(OLD.bedrooms, ''),
    IFNULL(OLD.bathrooms, ''),
    IFNULL(OLD.beds, ''),
    IFNULL(OLD.multi_show_admin_portal, ''),
    IFNULL(OLD.internal_cleaning_cost, ''),
    IFNULL(OLD.listed_cleaning_cost, ''),
    IFNULL(OLD.listing_name, ''),
    IFNULL(OLD.owner_email_id, ''),
    IFNULL(OLD.checkin_time, ''),
    IFNULL(OLD.checkout_time, ''),
    IFNULL(OLD.address, ''),
    IFNULL(OLD.multi_building, ''),
    IFNULL(OLD.nickname, ''),
    IFNULL(OLD.typeform_checkin_id, ''),
    IFNULL(OLD.typeform_checkout_id, ''),
    IFNULL(OLD.airbnb_listing_link, ''),
    IFNULL(OLD.door_bot_access_type, ''),
    IFNULL(OLD.timezone, ''),
    IFNULL(OLD.same_day_portal_welcome, ''),
    IFNULL(OLD.pre_stay_portal_welcome, ''),
    IFNULL(OLD.mid_stay_portal_welcome, ''),
    IFNULL(OLD.ah_listing_id, ''),
    IFNULL(OLD.multiunit_facts, ''),
    IFNULL(OLD.uses_key_cafe, ''),
    IFNULL(OLD.dynamic_min_stay_regulation, ''),
    IFNULL(OLD.longitude, ''),
    IFNULL(OLD.latitude, ''),
    IFNULL(OLD.images, ''),
    IFNULL(OLD.max_guests, ''),
    IFNULL(OLD.amenities, ''),
    IFNULL(OLD.parking_type, ''),
    IFNULL(OLD.vrbo_site_id, ''),
    IFNULL(OLD.additional_guest_base, ''),
    IFNULL(OLD.city_weight, '')
  );
  
  SET new_row = CONCAT_WS('|',
    IFNULL(NEW.multiunit_id, ''),
    IFNULL(NEW.number_of_available_units, ''),
    IFNULL(NEW.unblock_future_months_start, ''),
    IFNULL(NEW.auto_open_future_dates, ''),
    IFNULL(NEW.ru_location_id, ''),
    IFNULL(NEW.default_min_stay, ''),
    IFNULL(NEW.property_type, ''),
    IFNULL(NEW.city, ''),
    IFNULL(NEW.cleaning_request_form, ''),
    IFNULL(NEW.bedrooms, ''),
    IFNULL(NEW.bathrooms, ''),
    IFNULL(NEW.beds, ''),
    IFNULL(NEW.multi_show_admin_portal, ''),
    IFNULL(NEW.internal_cleaning_cost, ''),
    IFNULL(NEW.listed_cleaning_cost, ''),
    IFNULL(NEW.listing_name, ''),
    IFNULL(NEW.owner_email_id, ''),
    IFNULL(NEW.checkin_time, ''),
    IFNULL(NEW.checkout_time, ''),
    IFNULL(NEW.address, ''),
    IFNULL(NEW.multi_building, ''),
    IFNULL(NEW.nickname, ''),
    IFNULL(NEW.typeform_checkin_id, ''),
    IFNULL(NEW.typeform_checkout_id, ''),
    IFNULL(NEW.airbnb_listing_link, ''),
    IFNULL(NEW.door_bot_access_type, ''),
    IFNULL(NEW.timezone, ''),
    IFNULL(NEW.same_day_portal_welcome, ''),
    IFNULL(NEW.pre_stay_portal_welcome, ''),
    IFNULL(NEW.mid_stay_portal_welcome, ''),
    IFNULL(NEW.ah_listing_id, ''),
    IFNULL(NEW.multiunit_facts, ''),
    IFNULL(NEW.uses_key_cafe, ''),
    IFNULL(NEW.dynamic_min_stay_regulation, ''),
    IFNULL(NEW.longitude, ''),
    IFNULL(NEW.latitude, ''),
    IFNULL(NEW.images, ''),
    IFNULL(NEW.max_guests, ''),
    IFNULL(NEW.amenities, ''),
    IFNULL(NEW.parking_type, ''),
    IFNULL(NEW.vrbo_site_id, ''),
    IFNULL(NEW.additional_guest_base, ''),
    IFNULL(NEW.city_weight, '')
  );
  
  -- Log row-level change if anything changed
  IF old_row != new_row THEN
    INSERT INTO change_logs (
      table_name, record_id, field_name, old_value, new_value, changed_by, source, metadata
    ) VALUES (
      'multiunit_attributes',
      NEW.multiunit_id,
      '_row_update',
      old_row,
      new_row,
      changed_by_user,
      source_service,
      JSON_OBJECT('change_type', 'row_update', 'columns_tracked', 43)
    );
  END IF;
  
  -- Log individual field changes for important fields
  
  IF OLD.multiunit_id != NEW.multiunit_id OR (OLD.multiunit_id IS NULL) != (NEW.multiunit_id IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('multiunit_attributes', NEW.multiunit_id, 'multiunit_id', OLD.multiunit_id, NEW.multiunit_id, changed_by_user, source_service);
  END IF;

  IF OLD.number_of_available_units != NEW.number_of_available_units OR (OLD.number_of_available_units IS NULL) != (NEW.number_of_available_units IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('multiunit_attributes', NEW.multiunit_id, 'number_of_available_units', OLD.number_of_available_units, NEW.number_of_available_units, changed_by_user, source_service);
  END IF;

  IF OLD.unblock_future_months_start != NEW.unblock_future_months_start OR (OLD.unblock_future_months_start IS NULL) != (NEW.unblock_future_months_start IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('multiunit_attributes', NEW.multiunit_id, 'unblock_future_months_start', OLD.unblock_future_months_start, NEW.unblock_future_months_start, changed_by_user, source_service);
  END IF;

  IF OLD.auto_open_future_dates != NEW.auto_open_future_dates OR (OLD.auto_open_future_dates IS NULL) != (NEW.auto_open_future_dates IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('multiunit_attributes', NEW.multiunit_id, 'auto_open_future_dates', OLD.auto_open_future_dates, NEW.auto_open_future_dates, changed_by_user, source_service);
  END IF;

  IF OLD.ru_location_id != NEW.ru_location_id OR (OLD.ru_location_id IS NULL) != (NEW.ru_location_id IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('multiunit_attributes', NEW.multiunit_id, 'ru_location_id', OLD.ru_location_id, NEW.ru_location_id, changed_by_user, source_service);
  END IF;

  IF OLD.default_min_stay != NEW.default_min_stay OR (OLD.default_min_stay IS NULL) != (NEW.default_min_stay IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('multiunit_attributes', NEW.multiunit_id, 'default_min_stay', OLD.default_min_stay, NEW.default_min_stay, changed_by_user, source_service);
  END IF;

  IF OLD.property_type != NEW.property_type OR (OLD.property_type IS NULL) != (NEW.property_type IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('multiunit_attributes', NEW.multiunit_id, 'property_type', OLD.property_type, NEW.property_type, changed_by_user, source_service);
  END IF;

  IF OLD.city != NEW.city OR (OLD.city IS NULL) != (NEW.city IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('multiunit_attributes', NEW.multiunit_id, 'city', OLD.city, NEW.city, changed_by_user, source_service);
  END IF;

  IF OLD.cleaning_request_form != NEW.cleaning_request_form OR (OLD.cleaning_request_form IS NULL) != (NEW.cleaning_request_form IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('multiunit_attributes', NEW.multiunit_id, 'cleaning_request_form', OLD.cleaning_request_form, NEW.cleaning_request_form, changed_by_user, source_service);
  END IF;

  IF OLD.bedrooms != NEW.bedrooms OR (OLD.bedrooms IS NULL) != (NEW.bedrooms IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('multiunit_attributes', NEW.multiunit_id, 'bedrooms', OLD.bedrooms, NEW.bedrooms, changed_by_user, source_service);
  END IF;
END$$

DELIMITER ;


-- ============================================
-- TRIGGER: buildings_change_log
-- Table: buildings
-- Columns tracked: 19
-- ============================================

DROP TRIGGER IF EXISTS buildings_change_log;

DELIMITER $$

CREATE TRIGGER buildings_change_log
AFTER UPDATE ON buildings
FOR EACH ROW
BEGIN
  DECLARE changed_by_user VARCHAR(255);
  DECLARE source_service VARCHAR(100);
  DECLARE old_row TEXT;
  DECLARE new_row TEXT;
  
  SET changed_by_user = @change_log_user;
  SET source_service = COALESCE(@change_log_source, 'database_trigger');
  
  -- Capture entire row as concatenated string (ALL 19 columns)
  SET old_row = CONCAT_WS('|',
    IFNULL(OLD.building_id, ''),
    IFNULL(OLD.building_name, ''),
    IFNULL(OLD.property_type, ''),
    IFNULL(OLD.city, ''),
    IFNULL(OLD.google_maps_url, ''),
    IFNULL(OLD.building_address, ''),
    IFNULL(OLD.nickname, ''),
    IFNULL(OLD.booking_com_hotel_id, ''),
    IFNULL(OLD.expedia_hotel_id, ''),
    IFNULL(OLD.door_bot_access_type, ''),
    IFNULL(OLD.uses_key_cafe, ''),
    IFNULL(OLD.longitude, ''),
    IFNULL(OLD.latitude, ''),
    IFNULL(OLD.amenities, ''),
    IFNULL(OLD.parking_type, ''),
    IFNULL(OLD.expedia_vip_gift, ''),
    IFNULL(OLD.building_notes, ''),
    IFNULL(OLD.building_show_admin_portal, ''),
    IFNULL(OLD.google_maps_listing_name, '')
  );
  
  SET new_row = CONCAT_WS('|',
    IFNULL(NEW.building_id, ''),
    IFNULL(NEW.building_name, ''),
    IFNULL(NEW.property_type, ''),
    IFNULL(NEW.city, ''),
    IFNULL(NEW.google_maps_url, ''),
    IFNULL(NEW.building_address, ''),
    IFNULL(NEW.nickname, ''),
    IFNULL(NEW.booking_com_hotel_id, ''),
    IFNULL(NEW.expedia_hotel_id, ''),
    IFNULL(NEW.door_bot_access_type, ''),
    IFNULL(NEW.uses_key_cafe, ''),
    IFNULL(NEW.longitude, ''),
    IFNULL(NEW.latitude, ''),
    IFNULL(NEW.amenities, ''),
    IFNULL(NEW.parking_type, ''),
    IFNULL(NEW.expedia_vip_gift, ''),
    IFNULL(NEW.building_notes, ''),
    IFNULL(NEW.building_show_admin_portal, ''),
    IFNULL(NEW.google_maps_listing_name, '')
  );
  
  -- Log row-level change if anything changed
  IF old_row != new_row THEN
    INSERT INTO change_logs (
      table_name, record_id, field_name, old_value, new_value, changed_by, source, metadata
    ) VALUES (
      'buildings',
      NEW.building_id,
      '_row_update',
      old_row,
      new_row,
      changed_by_user,
      source_service,
      JSON_OBJECT('change_type', 'row_update', 'columns_tracked', 19)
    );
  END IF;
  
  -- Log individual field changes for important fields
  
  IF OLD.building_id != NEW.building_id OR (OLD.building_id IS NULL) != (NEW.building_id IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('buildings', NEW.building_id, 'building_id', OLD.building_id, NEW.building_id, changed_by_user, source_service);
  END IF;

  IF OLD.building_name != NEW.building_name OR (OLD.building_name IS NULL) != (NEW.building_name IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('buildings', NEW.building_id, 'building_name', OLD.building_name, NEW.building_name, changed_by_user, source_service);
  END IF;

  IF OLD.property_type != NEW.property_type OR (OLD.property_type IS NULL) != (NEW.property_type IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('buildings', NEW.building_id, 'property_type', OLD.property_type, NEW.property_type, changed_by_user, source_service);
  END IF;

  IF OLD.city != NEW.city OR (OLD.city IS NULL) != (NEW.city IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('buildings', NEW.building_id, 'city', OLD.city, NEW.city, changed_by_user, source_service);
  END IF;

  IF OLD.google_maps_url != NEW.google_maps_url OR (OLD.google_maps_url IS NULL) != (NEW.google_maps_url IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('buildings', NEW.building_id, 'google_maps_url', OLD.google_maps_url, NEW.google_maps_url, changed_by_user, source_service);
  END IF;

  IF OLD.building_address != NEW.building_address OR (OLD.building_address IS NULL) != (NEW.building_address IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('buildings', NEW.building_id, 'building_address', OLD.building_address, NEW.building_address, changed_by_user, source_service);
  END IF;

  IF OLD.nickname != NEW.nickname OR (OLD.nickname IS NULL) != (NEW.nickname IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('buildings', NEW.building_id, 'nickname', OLD.nickname, NEW.nickname, changed_by_user, source_service);
  END IF;

  IF OLD.booking_com_hotel_id != NEW.booking_com_hotel_id OR (OLD.booking_com_hotel_id IS NULL) != (NEW.booking_com_hotel_id IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('buildings', NEW.building_id, 'booking_com_hotel_id', OLD.booking_com_hotel_id, NEW.booking_com_hotel_id, changed_by_user, source_service);
  END IF;

  IF OLD.expedia_hotel_id != NEW.expedia_hotel_id OR (OLD.expedia_hotel_id IS NULL) != (NEW.expedia_hotel_id IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('buildings', NEW.building_id, 'expedia_hotel_id', OLD.expedia_hotel_id, NEW.expedia_hotel_id, changed_by_user, source_service);
  END IF;

  IF OLD.door_bot_access_type != NEW.door_bot_access_type OR (OLD.door_bot_access_type IS NULL) != (NEW.door_bot_access_type IS NULL) THEN
    INSERT INTO change_logs (table_name, record_id, field_name, old_value, new_value, changed_by, source)
    VALUES ('buildings', NEW.building_id, 'door_bot_access_type', OLD.door_bot_access_type, NEW.door_bot_access_type, changed_by_user, source_service);
  END IF;
END$$

DELIMITER ;


