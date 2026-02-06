import { HttpService } from '@nestjs/axios';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { firstValueFrom } from 'rxjs';
import { ApiKey, ApiKeyNames } from 'src/apikey/schemas/apikey.schema';
import { GuestyService } from 'src/pms/connectorServices/guesty.service';
import { RentalsUnitedService } from 'src/pms/connectorServices/rentalsUnited.service';
import { FindListingsDto } from 'src/pms/dto/find-listings.dto';
import { DataSource } from 'typeorm';
import { parseStringPromise } from 'xml2js';
import { UpdateListingFieldDto } from './dto/update-listing-field.dto';
import { AuditLogService } from 'src/audit-logs/audit-log.service';
@Injectable()
export class ZendeskListingService {
  private readonly logger = new Logger(ZendeskListingService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly rentalUnitedService: RentalsUnitedService,
    private readonly guestyService: GuestyService,
    @InjectModel(ApiKey.name, 'listings')
    private apikeyModel: Model<ApiKey>,
    private readonly httpService: HttpService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async findListings(query: FindListingsDto) {
    const {
      search,
      page = 1,
      limit = 10,
      filters,
      showOnly,
      city,
      channel,
      building,
    } = query;

    const offset = (page - 1) * limit;

    let appliedIsListed: boolean[] | null = null;
    let appliedActive: boolean[] | null = null;

    // Parse showOnly filters
    const showOnlyFilters = showOnly
      ? Array.isArray(showOnly)
        ? showOnly
        : [showOnly]
      : [];

    // Parse city filters
    const cityFilters = city ? (Array.isArray(city) ? city : [city]) : [];

    // Parse channel filters
    const channelFilters = channel
      ? Array.isArray(channel)
        ? channel
        : [channel]
      : [];

    // Parse building filters
    const buildingFilters = building
      ? Array.isArray(building)
        ? building
        : [building]
      : [];

    let filtersParsed: { id: string; value: any[] }[] = [];
    if (filters) {
      try {
        filtersParsed = JSON.parse(filters);
        for (const f of filtersParsed) {
          if (f.id === 'isListed')
            appliedIsListed = f.value.map((v) => v === true || v === 'true');
          if (f.id === 'active')
            appliedActive = f.value.map((v) => v === true || v === 'true');
        }
      } catch (e) {
        // Handle legacy filter format (e.g., "city:boston" or multiple "filters=city:boston&filters=city:new-haven")
        if (typeof filters === 'string' && filters.includes(':')) {
          const legacyFilters = filters.split(',').map((f) => f.trim());
          for (const filter of legacyFilters) {
            const [key, value] = filter.split(':').map((s) => s.trim());
            if (key && value) {
              switch (key) {
                case 'city':
                  if (!cityFilters.includes(value)) cityFilters.push(value);
                  break;
                case 'building':
                  if (!buildingFilters.includes(value))
                    buildingFilters.push(value);
                  break;
                case 'channel':
                  if (!channelFilters.includes(value))
                    channelFilters.push(value);
                  break;
                case 'showOnly':
                  if (!showOnlyFilters.includes(value))
                    showOnlyFilters.push(value);
                  break;
                case 'isListed':
                  appliedIsListed = [value === 'true'];
                  break;
                case 'active':
                  appliedActive = [value === 'true'];
                  break;
              }
            }
          }
        } else if (Array.isArray(filters)) {
          // Handle multiple filter parameters (e.g., filters=city:boston&filters=city:new-haven)
          for (const filterString of filters) {
            if (
              typeof filterString === 'string' &&
              filterString.includes(':')
            ) {
              const [key, value] = filterString.split(':').map((s) => s.trim());
              if (key && value) {
                switch (key) {
                  case 'city':
                    if (!cityFilters.includes(value)) cityFilters.push(value);
                    break;
                  case 'building':
                    if (!buildingFilters.includes(value))
                      buildingFilters.push(value);
                    break;
                  case 'channel':
                    if (!channelFilters.includes(value))
                      channelFilters.push(value);
                    break;
                  case 'showOnly':
                    if (!showOnlyFilters.includes(value))
                      showOnlyFilters.push(value);
                    break;
                  case 'isListed':
                    appliedIsListed = [value === 'true'];
                    break;
                  case 'active':
                    appliedActive = [value === 'true'];
                    break;
                }
              }
            }
          }
        } else {
          console.warn('Invalid filters JSON', filters);
        }
      }
    }

    const searchFilters: string[] = [];
    const params: any[] = [];

    if (search) {
      const safeSearch = `%${search}%`;

      searchFilters.push(`ma.listing_name LIKE ?`);
      searchFilters.push(`ma.nickname LIKE ?`);
      searchFilters.push(`ma.multiunit_id LIKE ?`);
      searchFilters.push(`ma.address LIKE ?`);
      searchFilters.push(`ma.city LIKE ?`);
      searchFilters.push(`ma.property_type LIKE ?`);
      searchFilters.push(`aa.building LIKE ?`);
      searchFilters.push(`aa.internal_name LIKE ?`);
      searchFilters.push(`aa.unit_number LIKE ?`);

      for (let i = 0; i < 9; i++) {
        params.push(safeSearch);
      }

      if (!isNaN(Number(search))) {
        searchFilters.push(`ma.bathrooms = ?`);
        searchFilters.push(`ma.default_min_stay = ?`);
        params.push(Number(search), Number(search));
      }
    }
    const baseQuery = `
      FROM multiunit_attributes ma
      INNER JOIN apartment_attributes aa 
        ON aa.multiunit_id = ma.multiunit_id
      LEFT JOIN buildings b
        ON b.building_name = ma.multi_building
      INNER JOIN cities c
        ON ma.city = c.city
      LEFT JOIN reservations r
        ON r.property_id = aa.internal_name
      LEFT JOIN perm_res pr
        ON r.reservation_id = pr.reservation_id
      WHERE 1=1
      ${searchFilters.length > 0 ? `AND (${searchFilters.join(' OR ')})` : ''}
      ${cityFilters.length > 0 ? `AND ma.city IN (${cityFilters.map(() => '?').join(',')})` : ''}
      ${buildingFilters.length > 0 ? `AND aa.building IN (${buildingFilters.map(() => '?').join(',')})` : ''}
      ${channelFilters.length > 0 ? `AND r.channel_name IN (${channelFilters.map(() => '?').join(',')})` : ''}
      ${showOnlyFilters.length > 0 ? `AND r.reservation_status = 'active'` : ''}
      ${showOnlyFilters.includes('current_or_future') ? `AND r.date_to >= CURDATE()` : ''}
      ${showOnlyFilters.includes('current_reservations') ? `AND r.date_from <= CURDATE() AND r.date_to >= CURDATE()` : ''}
      ${showOnlyFilters.includes('checkins') ? `AND r.date_from = CURDATE()` : ''}
      ${showOnlyFilters.includes('checkouts') ? `AND r.date_to = CURDATE()` : ''}
      ${showOnlyFilters.includes('has_vehicle') ? `AND pr.number_of_vehicles > 0` : ''}
      ${showOnlyFilters.includes('apt_no_entered') ? `AND (pr.apt_entered != '1' OR pr.apt_entered IS NULL)` : ''}
      ${showOnlyFilters.includes('attach_one_day_gap') ? `AND pr.attach_one_day_gap_fix = 1` : ''}
      ${showOnlyFilters.includes('empty_parking_space') ? `AND pr.number_of_vehicles > 0` : ''}
      ${showOnlyFilters.includes('parcel_pending_exception') ? `AND aa.parcel_pending_apt_exception = 1` : ''}
    `;

    // Apply isListed and active filters at the database level
    let whereClause = '';
    if (appliedIsListed && appliedIsListed.length > 0) {
      if (appliedIsListed.includes(true) && !appliedIsListed.includes(false)) {
        whereClause +=
          ' AND ma.multi_show_admin_portal = 1 AND aa.show_admin_portal = 1';
      } else if (
        !appliedIsListed.includes(true) &&
        appliedIsListed.includes(false)
      ) {
        whereClause +=
          ' AND (ma.multi_show_admin_portal = 0 OR aa.show_admin_portal = 0)';
      }
    }

    if (appliedActive && appliedActive.length > 0) {
      if (appliedActive.includes(true) && !appliedActive.includes(false)) {
        whereClause +=
          ' AND ma.multi_show_admin_portal = 1 AND aa.show_admin_portal = 1';
      } else if (
        !appliedActive.includes(true) &&
        appliedActive.includes(false)
      ) {
        whereClause +=
          ' AND (ma.multi_show_admin_portal = 0 OR aa.show_admin_portal = 0)';
      }
    }

    const finalBaseQuery = baseQuery + whereClause;

    const rawQuery = `
      SELECT DISTINCT ma.*, aa.*, b.*, c.idcities, c.city
      ${finalBaseQuery}
      LIMIT ${limit} OFFSET ${offset}
    `;

    const countQuery = `
      SELECT COUNT(*) as total
      FROM (
        SELECT DISTINCT aa.internal_name
        ${finalBaseQuery}
      ) AS subquery
    `;

    // Add filter parameters to the params array
    const filterParams = [
      ...params,
      ...cityFilters,
      ...buildingFilters,
      ...channelFilters,
    ];

    const [rawListings, totalResult] = await Promise.all([
      this.dataSource.query(rawQuery, filterParams),
      this.dataSource.query(countQuery, filterParams),
    ]);

    const total = parseInt(totalResult[0].total);
    const totalPages = Math.ceil(total / limit);

    const allTransformed = rawListings.map((listing) => {
      const addressParts = listing.address?.split(', ') || [];
      const stateZip = addressParts[2]?.split(' ') || [];
      const isListed =
        listing.multi_show_admin_portal === 1 &&
        listing.show_admin_portal === 1;
      const active =
        listing.multi_show_admin_portal === 1 &&
        listing.show_admin_portal === 1;
      return {
        name: listing.listing_name,
        externalListingId: listing.internal_name, // Subunit identifier
        pms: 'Rentals_united',
        typeOfUnit: 'MTL_CHILD',
        bedrooms: listing.bedrooms,
        bathrooms: listing.bathrooms,
        beds: listing.beds,
        minimumNights: listing.default_min_stay,
        multiunit_id: listing.multiunit_id,
        unitNumber: listing.unit_number,
        internalName: listing.internal_name,
        buildingName: listing.building,
        active,
        isListed,
        listedCleaningCost: listing.listed_cleaning_cost,
        checkInTime: parseInt(listing.checkin_time?.split(':')[0]) || 16,
        checkOutTime: parseInt(listing.checkout_time?.split(':')[0]) || 11,
        timezone: listing.timezone,
        aptEndDate: listing.apt_end_date,
        images: listing.images,
        latitude: listing.latitude,
        longitude: listing.longitude,
        last_sync_at: listing.last_sync_at,
        maxGuests: listing.max_guests,

        // Access & Security
        access_code: listing.access_code,
        building_access_code: listing.building_access_code,
        access_buzzer_mode: listing.access_buzzer_mode,
        access_buzzer_time: listing.access_buzzer_time,

        // WiFi Information
        building_wifi: listing.building_wifi,
        building_wifi_passwd: listing.building_wifi_passwd,
        apt_wifi: listing.apt_wifi,
        apt_wifi_passwd: listing.apt_wifi_passwd,
        building_id: listing.building_id,

        // Building & Unit Details
        building_number: listing.building_number,
        unit_id: listing.unit_id,

        // Parking Information
        parking_spot_number: listing.parking_spot_number,
        parking_instructions: listing.parking_instructions,
        parking_garage_level: listing.parking_garage_level,
        parking_instructions_level: listing.parking_instructions_level,

        // Property Management
        elementor_apt_link_id: listing.elementor_apt_link_id,
        breezeway_property_id: listing.breezeway_property_id,
        ru_prop_id: listing.ru_prop_id,
        hyatus_unit_phone: listing.hyatus_unit_phone,

        // Instructions & Information
        trash_room_instructions: listing.trash_room_instructions,
        elevator_instructions: listing.elevator_instructions,
        apt_facts: listing.apt_facts,

        // Status & Dates
        cleaning_status: listing.apartment_attributes_apt_ready,
        show_admin_portal: listing.show_admin_portal === 1,
        apt_launch_date: listing.apt_launch_date,
        current_occupant: listing.current_occupant,

        // Portal Pages
        guest_portal_page: listing.guest_portal_page,
        same_day_guest_portal_page: listing.same_day_guest_portal_page,

        // Security & Special Features
        fortress: listing.fortress === 1,

        // Parcel Management
        parcel_pending_package_room: listing.parcel_pending_package_room,
        parcel_pending_min_stay: listing.parcel_pending_min_stay,
        parcel_pending_apt_exception:
          listing.parcel_pending_apt_exception === 1,
        parcel_pending_apt_exception_reason:
          listing.parcel_pending_apt_exception_reason,

        // System Fields
        id: listing.id,
        last_modified: listing.last_modified,
        createdAt: listing.apt_launch_date
          ? new Date(listing.apt_launch_date)
          : undefined,
        address: {
          street: addressParts[0] || '',
          city: listing.city || addressParts[1] || '',
          state: stateZip[0] || '',
          zipcode: stateZip[1] || '',
          country: listing.country || '',
          countryCode: 'US',
        },
        idcities: listing?.idcities,
        externalListingUrls: [
          listing.airbnb_listing_link && {
            source: 'airbnb',
            url: listing.airbnb_listing_link,
          },
          listing.booking_com_hotel_id && {
            source: 'booking.com',
            url: `https://www.booking.com/hotel/${listing.booking_com_hotel_id}`,
          },
          listing.expedia_hotel_id && {
            source: 'expedia',
            url: `https://www.expedia.com/${listing.expedia_hotel_id}`,
          },
        ].filter(Boolean),
        rawData: listing,
      };
    });

    // Since we've already applied the filters at the database level, we don't need to filter again
    const filteredData = allTransformed;

    const filtersResponse = [
      {
        key: 'active',
        title: 'Active',
        type: 'multiselect',
        options: [
          { label: 'Yes', value: true },
          { label: 'No', value: false },
        ],
      },
      {
        key: 'isListed',
        title: 'Listed',
        type: 'multiselect',
        options: [
          { label: 'Yes', value: true },
          { label: 'No', value: false },
        ],
      },
    ];

    return {
      data: filteredData,
      total,
      page,
      limit,
      totalPages,
      filters: filtersResponse,
    };
  }

  async findSingleListing(internalName: string) {
    const query = `
      SELECT 
        ma.*, 
        aa.*, 
        b.building_address as address, 
        b.building_id,
        b.nickname as building_nickname,
        b.booking_com_hotel_id as building_booking_com_hotel_id,
        b.expedia_hotel_id as building_expedia_hotel_id,
        b.door_bot_access_type as building_door_bot_access_type,
        b.uses_key_cafe as building_uses_key_cafe,
        b.longitude as building_longitude,
        b.latitude as building_latitude,
        b.last_sync_at as building_last_sync_at,
        b.amenities as building_amenities,
        b.parking_type as building_parking_type,
        b.expedia_vip_gift as building_expedia_vip_gift,
        c.country
      FROM multiunit_attributes ma
      INNER JOIN apartment_attributes aa 
        ON aa.multiunit_id = ma.multiunit_id
      INNER JOIN buildings b on aa.building = b.building_name
      INNER JOIN cities c
        ON ma.city = c.city
      WHERE aa.internal_name = ?
      LIMIT 1
    `;

    const results = await this.dataSource.query(query, [internalName]);
    const listing = results?.[0];

    if (!listing) {
      throw new NotFoundException(
        `Listing with internal_name "${internalName}" not found`,
      );
    }

    const addressParts = listing.address?.split(', ') || [];
    const stateZip = addressParts[2]?.split(' ') || [];

    const isListed =
      listing.multi_show_admin_portal === 1 && listing.show_admin_portal === 1;
    const active =
      listing.multi_show_admin_portal === 1 && listing.show_admin_portal === 1;

    return {
      name: listing.listing_name,
      slug: listing.internal_name, // this is used as `[slug]` in URL
      externalListingId: listing.internal_name,
      pms: 'Rentals_united',
      typeOfUnit: 'MTL_CHILD',
      bedrooms: listing.bedrooms,
      bathrooms: listing.bathrooms,
      multiunit_id: listing.multiunit_id,
      beds: listing.beds,
      minimumNights: listing.default_min_stay,
      propertyType: listing.property_type,
      apartment_attributes_apt_ready: listing.apartment_attributes_apt_ready,
      active,
      isListed,
      listedCleaningCost: listing.listed_cleaning_cost,
      checkInTime: parseInt(listing.checkin_time?.split(':')[0]) || 16,
      checkOutTime: parseInt(listing.checkout_time?.split(':')[0]) || 11,
      timezone: listing.timezone,
      aptEndDate: listing.apt_end_date,
      images: listing.images,
      amenities: listing.amenities,
      maxGuests: listing.max_guests,
      latitude: listing.latitude,
      longitude: listing.longitude,
      last_sync_at: listing.last_sync_at,
      // Access & Security
      access_code: listing.access_code,
      building_access_code: listing.building_access_code,
      access_buzzer_mode: listing.access_buzzer_mode,
      access_buzzer_time: listing.access_buzzer_time,

      // WiFi Information
      building_wifi: listing.building_wifi,
      building_wifi_passwd: listing.building_wifi_passwd,
      apt_wifi: listing.apt_wifi,
      apt_wifi_passwd: listing.apt_wifi_passwd,

      // Building & Unit Details
      building_number: listing.building_number,
      unit_number: listing.unit_number,
      unit_id: listing.unit_id,
      building: listing.building,

      // Parking Information
      parking_spot_number: listing.parking_spot_number,
      parking_instructions: listing.parking_instructions,
      parking_garage_level: listing.parking_garage_level,
      parking_instructions_level: listing.parking_instructions_level,

      // Property Management
      elementor_apt_link_id: listing.elementor_apt_link_id,
      breezeway_property_id: listing.breezeway_property_id,
      ru_prop_id: listing.ru_prop_id,
      hyatus_unit_phone: listing.hyatus_unit_phone,

      // Instructions & Information
      trash_room_instructions: listing.trash_room_instructions,
      elevator_instructions: listing.elevator_instructions,
      apt_facts: listing.apt_facts,

      // Status & Dates
      cleaning_status: listing.apartment_attributes_apt_ready === 1,
      show_admin_portal: listing.show_admin_portal === 1,
      apt_launch_date: listing.apt_launch_date,
      apt_end_date: listing.apt_end_date,
      current_occupant: listing.current_occupant,

      // Portal Pages
      guest_portal_page: listing.guest_portal_page,
      same_day_guest_portal_page: listing.same_day_guest_portal_page,

      // Security & Special Features
      fortress: listing.fortress === 1,

      // Parcel Management
      parcel_pending_package_room: listing.parcel_pending_package_room,
      parcel_pending_min_stay: listing.parcel_pending_min_stay,
      parcel_pending_apt_exception: listing.parcel_pending_apt_exception === 1,
      parcel_pending_apt_exception_reason:
        listing.parcel_pending_apt_exception_reason,

      // Missing Fields from multiunit_attributes
      dynamic_min_stay_regulation: listing.dynamic_min_stay_regulation === 1,
      number_of_available_units: listing.number_of_available_units,
      unblock_future_months_start: listing.unblock_future_months_start,
      auto_open_future_dates: listing.auto_open_future_dates === 1,
      ru_location_id: listing.ru_location_id,
      city_weight: listing.city_weight,
      cleaning_request_form: listing.cleaning_request_form,
      google_maps_url: listing.google_maps_url,
      multi_building: listing.multi_building,
      booking_com_hotel_id: listing.booking_com_hotel_id,
      expedia_hotel_id: listing.expedia_hotel_id,
      typeform_checkin_id: listing.typeform_checkin_id,
      typeform_checkout_id: listing.typeform_checkout_id,
      airbnb_listing_link: listing.airbnb_listing_link,
      door_bot_access_type: listing.door_bot_access_type,
      same_day_portal_welcome: listing.same_day_portal_welcome,
      pre_stay_portal_welcome: listing.pre_stay_portal_welcome,
      mid_stay_portal_welcome: listing.mid_stay_portal_welcome,
      ah_listing_id: listing.ah_listing_id,
      multiunit_facts: listing.multiunit_facts,
      uses_key_cafe: listing.uses_key_cafe === 1,
      parking_type: listing.parking_type,
      expedia_vip_gift: listing.expedia_vip_gift,
      vrbo_site_id: listing.vrbo_site_id,
      additional_guest_base: listing.additional_guest_base,

      // Missing Fields from apartment_attributes
      mailbox_number: listing.mailbox_number,
      floor_number: listing.floor_number,
      apartment_notes: listing.apartment_notes,

      // Building Information
      building_info: {
        building_id: listing.building_id,
        building_nickname: listing.building_nickname,
        building_booking_com_hotel_id: listing.building_booking_com_hotel_id,
        building_expedia_hotel_id: listing.building_expedia_hotel_id,
        building_door_bot_access_type: listing.building_door_bot_access_type,
        building_uses_key_cafe: listing.building_uses_key_cafe === 1,
        building_longitude: listing.building_longitude,
        building_latitude: listing.building_latitude,
        building_last_sync_at: listing.building_last_sync_at,
        building_amenities: listing.building_amenities,
        building_parking_type: listing.building_parking_type,
        building_expedia_vip_gift: listing.building_expedia_vip_gift,
        building_notes: listing.building_notes,
        building_show_admin_portal: listing.building_show_admin_portal === 1,
        google_maps_listing_name: listing.google_maps_listing_name,
      },

      // System Fields
      id: listing.id,
      last_modified: listing.last_modified,
      createdAt: listing.apt_launch_date
        ? new Date(listing.apt_launch_date)
        : undefined,
      address: {
        street: addressParts[0] || '',
        city: listing.city || addressParts[1] || '',
        state: stateZip[0] || '',
        zipcode: stateZip[1] || '',
        country: listing.country || '',
        countryCode: 'US',
      },
      externalListingUrls: [
        listing.airbnb_listing_link && {
          source: 'airbnb',
          url: listing.airbnb_listing_link,
        },
        listing.booking_com_hotel_id && {
          source: 'booking.com',
          url: `https://www.booking.com/hotel/${listing.booking_com_hotel_id}`,
        },
        listing.expedia_hotel_id && {
          source: 'expedia',
          url: `https://www.expedia.com/${listing.expedia_hotel_id}`,
        },
      ].filter(Boolean),
    };
  }

  async manualSyncMultiunitCoordinatesAndImages(input: {
    apiKeyId: string;
  }): Promise<{
    success: boolean;
    updated: number;
    failed: number;
    errors?: any[];
  }> {
    const { apiKeyId } = input;

    const apiKey = await this.apikeyModel.findById(apiKeyId);
    if (!apiKey || apiKey.name !== ApiKeyNames.RentalsUnited) {
      throw new BadRequestException(
        'Invalid or missing Rentals United API key',
      );
    }

    const decryptedToken = await this.guestyService.getDecryptedToken(
      ApiKeyNames.RentalsUnited,
      apiKey.rentalsUnitedPassword,
    );

    const result = await this.dataSource.query(`
      SELECT DISTINCT multiunit_id
      FROM multiunit_attributes
    `);

    const multiunitIdsToSync: string[] = result.map((r) => r.multiunit_id);

    let updated = 0;
    let failed = 0;
    const errors: any[] = [];

    for (const multiunitId of multiunitIdsToSync) {
      try {
        const rawXml = await this.rentalUnitedService.getListing({
          rentalsUnitedUsername: apiKey.rentalsUnitedUsername,
          rentalsUnitedPassword: decryptedToken,
          propertyId: multiunitId,
        });
        const parsed =
          await this.rentalUnitedService.parseDetailedListingFromXml(rawXml);

        const images = parsed.images || [];
        const latitude = parsed.latitude ?? null;
        const longitude = parsed.longitude ?? null;
        const amenities = await this.fetchAmenitiesFromSpecPropRQ({
          username: apiKey.rentalsUnitedUsername,
          password: decryptedToken,
          propertyId: multiunitId,
        });
        const max_guests = parsed.maxGuests ?? null;
        await this.dataSource.query(
          `
            UPDATE multiunit_attributes
            SET images = ?, latitude = ?, longitude = ?, last_sync_at = ?, amenities = ?, max_guests = ?
            WHERE multiunit_id = ?
          `,
          [
            JSON.stringify(images),
            latitude,
            longitude,
            new Date(),
            JSON.stringify(amenities),
            max_guests,
            multiunitId,
          ],
        );

        updated++;
      } catch (error) {
        failed++;
        errors.push({ multiunitId, message: error.message });
        console.error(` Sync failed for ${multiunitId}:`, error.message);
      }
    }

    return {
      success: true,
      updated,
      failed,
      ...(failed > 0 ? { errors } : {}),
    };
  }

  async fetchAmenitiesFromSpecPropRQ(input: {
    username: string;
    password: string;
    propertyId: string;
  }): Promise<{ id: string; name: string; count: number }[]> {
    const { username, password, propertyId } = input;

    const specPropXml = `
      <Pull_ListSpecProp_RQ>
        <Authentication>
          <UserName>${username}</UserName>
          <Password>${password}</Password>
        </Authentication>
        <PropertyID>${propertyId}</PropertyID>
        <Currency>USD</Currency>
      </Pull_ListSpecProp_RQ>`;

    const amenitiesXml = `
      <Pull_ListAmenities_RQ>
        <Authentication>
          <UserName>${username}</UserName>
          <Password>${password}</Password>
        </Authentication>
      </Pull_ListAmenities_RQ>`;

    try {
      // Step 1: Fetch all amenity definitions
      const amenitiesResponse = await firstValueFrom(
        this.httpService.post(
          'https://rm.rentalsunited.com/api/Handler.ashx',
          amenitiesXml,
          {
            headers: {
              'Content-Type': 'application/xml',
              'Cache-Control': 'no-cache',
            },
          },
        ),
      );

      const amenitiesParsed = await parseStringPromise(amenitiesResponse.data, {
        explicitArray: false,
        ignoreAttrs: false,
      });

      const amenityDefinitions =
        amenitiesParsed?.Pull_ListAmenities_RS?.Amenities?.Amenity;

      const amenityMap: Record<string, string> = {};

      if (Array.isArray(amenityDefinitions)) {
        for (const item of amenityDefinitions) {
          amenityMap[item.$.AmenityID] = item._;
        }
      } else if (amenityDefinitions) {
        amenityMap[amenityDefinitions.$.AmenityID] = amenityDefinitions._;
      }

      // Step 2: Fetch property-specific amenities
      const specResponse = await firstValueFrom(
        this.httpService.post(
          'https://rm.rentalsunited.com/api/Handler.ashx',
          specPropXml,
          {
            headers: {
              'Content-Type': 'application/xml',
              'Cache-Control': 'no-cache',
            },
          },
        ),
      );

      const specParsed = await parseStringPromise(specResponse.data, {
        explicitArray: false,
        ignoreAttrs: false,
      });

      const rawAmenities =
        specParsed?.Pull_ListSpecProp_RS?.Property?.Amenities?.Amenity;

      if (!rawAmenities) return [];

      const normalized = Array.isArray(rawAmenities)
        ? rawAmenities
        : [rawAmenities];
      return normalized.map((a) => ({
        id: a._,
        name: amenityMap[a._] || 'Unknown',
        count: parseInt(a.$?.Count || '1'),
      }));
    } catch (error) {
      console.error(
        `Failed to fetch amenities for property ${propertyId}:`,
        error.message,
      );
      throw error;
    }
  }

  async getLogsByListingName(listingName: string) {
    const query = `
SELECT 
  l.id AS _id,
  l.key AS externalListingId,
  CAST(l.data AS CHAR) AS log,
  NULL AS email,
  l.log_type AS type,
  l.date AS createdAt,
  l.date AS updatedAt,
  ma.listing_name,
  r.reservation_id
FROM logs l
INNER JOIN reservations r ON r.reservation_id = l.key
INNER JOIN multiunit_attributes ma ON ma.multiunit_id = r.multiunit_id
WHERE ma.listing_name = ?
ORDER BY l.date DESC

  `;

    return this.dataSource.query(query, [listingName]);
  }

  async updateListingField(
    dto: UpdateListingFieldDto,
    changedBy: string,
  ): Promise<{ success: boolean }> {
    const { table, field, value, internalName } = dto;

    let query = '';
    const params = [];
    let processedValue = value;

    // Handle boolean conversion for boolean fields
    const booleanFields = [
      // apartment_attributes boolean fields
      'parcel_pending_apt_exception',
      'apartment_attributes_apt_ready',
      'show_admin_portal',
      'fortress',
      'access_buzzer_mode',

      // multiunit_attributes boolean fields
      'dynamic_min_stay_regulation',
      'auto_open_future_dates',
      'uses_key_cafe',
      'multi_show_admin_portal',

      // buildings table boolean fields (if supported)
      'building_uses_key_cafe',
      'building_show_admin_portal',
    ];

    if (booleanFields.includes(field)) {
      processedValue =
        value === true || value === 'true' || value === 1 || value === '1'
          ? 1
          : 0;
    }

    // Validate parking_spot_number against building's valid list
    if (
      field === 'parking_spot_number' &&
      table === 'apartment_attributes' &&
      processedValue &&
      processedValue.toString().trim() !== ''
    ) {
      await this.validateParkingSpotNumber(internalName, processedValue);
    }

    if (table === 'multiunit_attributes' || table === 'apartment_attributes') {
      let updateKey = internalName;

      // For multiunit_attributes, we need to get the multiunit_id first
      if (table === 'multiunit_attributes') {
        const [apartmentData] = await this.dataSource.query(
          `SELECT multiunit_id FROM apartment_attributes WHERE internal_name = ? LIMIT 1`,
          [internalName],
        );

        if (!apartmentData?.multiunit_id) {
          throw new BadRequestException(
            `No multiunit_id found for internal_name: ${internalName}`,
          );
        }

        updateKey = apartmentData.multiunit_id;

        // Get current value for logging
        const [currentData] = await this.dataSource.query(
          `SELECT ${field} FROM multiunit_attributes WHERE multiunit_id = ? LIMIT 1`,
          [updateKey],
        );
        const oldValue = currentData?.[field];

        // Log the change if value is actually different
        if (oldValue !== processedValue) {
          await this.logMultiunitAttributeChange(
            internalName,
            updateKey,
            field,
            oldValue,
            processedValue,
            'zendesk_listing_service',
          );
          await this.auditLogService.recordChange({
            table_name: table,
            record_id: String(internalName),
            field_name: field,
            old_value:
              oldValue === null || oldValue === undefined
                ? null
                : String(oldValue),
            new_value:
              processedValue === null || processedValue === undefined
                ? null
                : String(processedValue),
            changed_by: changedBy ? String(changedBy) : null,
          });
        }
      } else {
        // apartment_attributes logging
        const [currentData] = await this.dataSource.query(
          `SELECT ${field} FROM apartment_attributes WHERE internal_name = ? LIMIT 1`,
          [internalName],
        );
        const oldValue = currentData?.[field];

        // Log the change if value is actually different
        if (oldValue !== processedValue) {
          await this.logApartmentAttributeChange(
            internalName,
            field,
            oldValue,
            processedValue,
            'zendesk_listing_service',
          );
          await this.auditLogService.recordChange({
            table_name: table,
            record_id: String(internalName),
            field_name: field,
            old_value:
              oldValue === null || oldValue === undefined
                ? null
                : String(oldValue),
            new_value:
              processedValue === null || processedValue === undefined
                ? null
                : String(processedValue),
            changed_by: changedBy ? String(changedBy) : null,
          });
        }
      }

      query = `
        UPDATE ${table}
        SET ${field} = ?
        WHERE ${
          table === 'multiunit_attributes' ? 'multiunit_id' : 'internal_name'
        } = ?
      `;
      params.push(processedValue, updateKey);
    } else {
      throw new BadRequestException('Invalid table specified');
    }

    await this.dataSource.query(query, params);
    return { success: true };
  }

  /**
   * Validate parking spot number against building's valid list
   */
  private async validateParkingSpotNumber(
    internalName: string,
    parkingSpotNumber: string,
  ): Promise<void> {
    // Get the building name for this apartment
    const [apartmentData] = await this.dataSource.query(
      `SELECT aa.building, ma.multi_building 
       FROM apartment_attributes aa
       LEFT JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
       WHERE aa.internal_name = ? 
       LIMIT 1`,
      [internalName],
    );

    if (!apartmentData) {
      throw new BadRequestException(`Apartment ${internalName} not found`);
    }

    // Determine the building name (prefer apartment building, fallback to multiunit building)
    const buildingName = apartmentData.building || apartmentData.multi_building;

    if (!buildingName) {
      // If no building is assigned, we can't validate - allow it
      return;
    }

    // Get valid parking spots for this building
    const [buildingData] = await this.dataSource.query(
      `SELECT valid_parking_spots 
       FROM buildings 
       WHERE building_name = ? 
       LIMIT 1`,
      [buildingName],
    );

    if (!buildingData) {
      // Building not found in buildings table - allow the update but log a warning
      this.logger.warn(
        `Building ${buildingName} not found in buildings table for apartment ${internalName}`,
      );
      return;
    }

    // If building has no valid_parking_spots defined, allow any value
    if (!buildingData.valid_parking_spots) {
      return;
    }

    let validParkingSpots: string[] = [];

    try {
      // Parse JSON array of valid parking spots
      validParkingSpots =
        typeof buildingData.valid_parking_spots === 'string'
          ? JSON.parse(buildingData.valid_parking_spots)
          : buildingData.valid_parking_spots;
    } catch (error) {
      this.logger.error(
        `Failed to parse valid_parking_spots for building ${buildingName}: ${error.message}`,
      );
      // If JSON parsing fails, allow the update
      return;
    }

    // Validate the parking spot number
    if (Array.isArray(validParkingSpots) && validParkingSpots.length > 0) {
      // Normalize both values for comparison (trim and case-insensitive)
      const normalizedInput = parkingSpotNumber.toString().trim();
      const validSpotsNormalized = validParkingSpots.map((spot) =>
        spot.toString().trim(),
      );

      if (!validSpotsNormalized.includes(normalizedInput)) {
        throw new BadRequestException(
          `Invalid parking spot number "${parkingSpotNumber}" for building "${buildingName}". ` +
            `Valid parking spots are: ${validParkingSpots.join(', ')}`,
        );
      }
    }
  }

  /**
   * Log apartment attribute changes
   */
  private async logApartmentAttributeChange(
    internalName: string,
    field: string,
    oldValue: any,
    newValue: any,
    source: string,
    reservationId?: string,
  ) {
    try {
      const logData = {
        internal_name: internalName,
        field: field,
        old_value: oldValue,
        new_value: newValue,
        source: source,
        reservation_id: reservationId || null,
        timestamp: new Date().toISOString(),
      };

      const logQuery = `
        INSERT INTO logs (key_type, \`key\`, log_type, data, date) 
        VALUES (?, ?, ?, ?, NOW())
      `;

      await this.dataSource.query(logQuery, [
        'apartment_attributes',
        internalName,
        'field_update',
        JSON.stringify(logData),
      ]);
    } catch (error) {
      // Log error but don't fail the update operation
      console.error('Failed to log apartment attribute change:', error);
    }
  }

  /**
   * Log multiunit attribute changes
   */
  private async logMultiunitAttributeChange(
    internalName: string,
    multiunitId: string,
    field: string,
    oldValue: any,
    newValue: any,
    source: string,
    reservationId?: string,
  ) {
    try {
      const logData = {
        internal_name: internalName,
        multiunit_id: multiunitId,
        field: field,
        old_value: oldValue,
        new_value: newValue,
        source: source,
        reservation_id: reservationId || null,
        timestamp: new Date().toISOString(),
      };

      const logQuery = `
        INSERT INTO logs (key_type, \`key\`, log_type, data, date) 
        VALUES (?, ?, ?, ?, NOW())
      `;

      await this.dataSource.query(logQuery, [
        'multiunit_attributes',
        multiunitId,
        'field_update',
        JSON.stringify(logData),
      ]);
    } catch (error) {
      // Log error but don't fail the update operation
      console.error('Failed to log multiunit attribute change:', error);
    }
  }

  /**
   * Update valid parking spots for a building
   */
  async updateBuildingParkingSpots(
    buildingName: string,
    validParkingSpots: string[],
  ): Promise<{ success: boolean; message: string }> {
    // Check if building exists
    const [building] = await this.dataSource.query(
      `SELECT building_name FROM buildings WHERE building_name = ? LIMIT 1`,
      [buildingName],
    );

    if (!building) {
      throw new NotFoundException(`Building "${buildingName}" not found`);
    }

    // Update valid_parking_spots
    await this.dataSource.query(
      `UPDATE buildings SET valid_parking_spots = ? WHERE building_name = ?`,
      [JSON.stringify(validParkingSpots), buildingName],
    );

    return {
      success: true,
      message: `Updated valid parking spots for building "${buildingName}"`,
    };
  }

  /**
   * Get valid parking spots and usage for a building
   */
  async getBuildingParkingSpots(buildingName: string): Promise<{
    buildingName: string;
    validParkingSpots: string[] | null;
    apartmentsUsingParking: number;
    parkingSpotsInUse: string[];
  }> {
    // Get building data
    const [building] = await this.dataSource.query(
      `SELECT valid_parking_spots FROM buildings WHERE building_name = ? LIMIT 1`,
      [buildingName],
    );

    if (!building) {
      throw new NotFoundException(`Building "${buildingName}" not found`);
    }

    let validParkingSpots: string[] | null = null;
    if (building.valid_parking_spots) {
      try {
        validParkingSpots =
          typeof building.valid_parking_spots === 'string'
            ? JSON.parse(building.valid_parking_spots)
            : building.valid_parking_spots;
      } catch (error) {
        this.logger.error(
          `Failed to parse valid_parking_spots for building ${buildingName}`,
        );
      }
    }

    // Get parking spots currently in use
    const parkingSpotsInUse = await this.dataSource.query(
      `
      SELECT DISTINCT aa.parking_spot_number
      FROM apartment_attributes aa
      LEFT JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
      WHERE (aa.building = ? OR ma.multi_building = ?)
        AND aa.parking_spot_number IS NOT NULL
        AND aa.parking_spot_number != ''
      ORDER BY aa.parking_spot_number
    `,
      [buildingName, buildingName],
    );

    const parkingSpotsInUseList = parkingSpotsInUse.map(
      (row) => row.parking_spot_number,
    );

    return {
      buildingName,
      validParkingSpots,
      apartmentsUsingParking: parkingSpotsInUseList.length,
      parkingSpotsInUse: parkingSpotsInUseList,
    };
  }

  /**
   * Get all buildings with their parking spot configurations
   */
  async getAllBuildingsParkingSpots(): Promise<
    Array<{
      buildingName: string;
      validParkingSpots: string[] | null;
      apartmentsUsingParking: number;
    }>
  > {
    const buildings = await this.dataSource.query(
      `SELECT building_name, valid_parking_spots FROM buildings ORDER BY building_name`,
    );

    const result = [];

    for (const building of buildings) {
      let validParkingSpots: string[] | null = null;
      if (building.valid_parking_spots) {
        try {
          validParkingSpots =
            typeof building.valid_parking_spots === 'string'
              ? JSON.parse(building.valid_parking_spots)
              : building.valid_parking_spots;
        } catch (error) {
          this.logger.error(
            `Failed to parse valid_parking_spots for building ${building.building_name}`,
          );
        }
      }

      // Count apartments using parking in this building
      const [count] = await this.dataSource.query(
        `
        SELECT COUNT(DISTINCT aa.internal_name) as count
        FROM apartment_attributes aa
        LEFT JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
        WHERE (aa.building = ? OR ma.multi_building = ?)
          AND aa.parking_spot_number IS NOT NULL
          AND aa.parking_spot_number != ''
      `,
        [building.building_name, building.building_name],
      );

      result.push({
        buildingName: building.building_name,
        validParkingSpots,
        apartmentsUsingParking: count?.count || 0,
      });
    }

    return result;
  }
}
