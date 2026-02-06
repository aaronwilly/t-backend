import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  KeyMapping,
  KeyMappingDocument,
} from './schema/internal_key_mapping.schema';
import { Model } from 'mongoose';
import * as moment from 'moment-timezone';
import { calculateStatuses } from 'src/helpers/calculateStatus';
import { ApartmentRaw, ReservationRaw, UnitData } from './types';
import { UpdateApartmentAttrDto } from './dto/apartment-status.dto';

@Injectable()
export class ZendeskApartmentViewService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectModel(KeyMapping.name, 'zendesk')
    private keyMappingModel: Model<KeyMappingDocument>,
  ) {}

  async getCities() {
    const rows = await this.dataSource.query(`
      SELECT DISTINCT ma.city AS city FROM multiunit_attributes ma ORDER BY ma.city ASC
    `);
    return rows.map((r) => ({ label: r.city, value: r.city }));
  }

  async updateAttribute(
    internalName: string,
    {
      apt_attr_ready,
      apt_codes,
      buzzMode,
      checked_in,
      early_checkin,
      late_checkout,
      guest_arrived_summary,
      reservationId,
    }: UpdateApartmentAttrDto,
  ) {
    const aptAttrUpdates: string[] = [];
    const aptAttrParams: any[] = [];

    // Update apartment_attributes table
    if (apt_attr_ready) {
      aptAttrUpdates.push('apartment_attributes_apt_ready = ?');
      aptAttrParams.push(apt_attr_ready);
    }

    if (typeof buzzMode === 'boolean') {
      aptAttrUpdates.push('access_buzzer_mode = ?');
      aptAttrParams.push(buzzMode ? 1 : 0);
    }

    if (aptAttrUpdates.length > 0) {
      // Get current values for logging
      const [currentData] = await this.dataSource.query(
        `SELECT apartment_attributes_apt_ready, access_buzzer_mode FROM apartment_attributes WHERE internal_name = ? LIMIT 1`,
        [internalName],
      );

      aptAttrParams.push(internalName);
      await this.dataSource.query(
        `UPDATE apartment_attributes SET ${aptAttrUpdates.join(', ')} WHERE internal_name = ?`,
        aptAttrParams,
      );

      // Log the changes
      if (currentData) {
        if (
          apt_attr_ready !== undefined &&
          currentData.apartment_attributes_apt_ready !== apt_attr_ready
        ) {
          await this.logApartmentAttributeChange(
            internalName,
            'apartment_attributes_apt_ready',
            currentData.apartment_attributes_apt_ready,
            apt_attr_ready,
            'zendesk_apartment_view_service',
            reservationId,
          );
        }
        if (
          typeof buzzMode === 'boolean' &&
          currentData.access_buzzer_mode !== (buzzMode ? 1 : 0)
        ) {
          await this.logApartmentAttributeChange(
            internalName,
            'access_buzzer_mode',
            currentData.access_buzzer_mode,
            buzzMode ? 1 : 0,
            'zendesk_apartment_view_service',
            reservationId,
          );
        }
      }
    }
    // Update perm_res
    const permResUpdates: string[] = [];
    const permResParams: any[] = [];

    if (apt_codes) {
      permResUpdates.push('apt_codes = ?');
      permResParams.push(apt_codes);
    }
    if (checked_in !== undefined) {
      permResUpdates.push('checked_in = ?');
      permResParams.push(checked_in ? 1 : 0);
    }
    if (typeof guest_arrived_summary === 'boolean') {
      const val = guest_arrived_summary ? 1 : 0;
      console.log(
        'Updating guest_arrived_summary with:',
        val,
        'for',
        reservationId,
      );
      permResUpdates.push('guest_arrived_summary = ?');
      permResParams.push(val);
    }

    if (permResUpdates.length > 0) {
      permResParams.push(reservationId);
      console.log(permResUpdates, permResParams, internalName);
      const result = await this.dataSource.query(
        `UPDATE perm_res SET ${permResUpdates.join(', ')} WHERE reservation_id = ?`,
        permResParams,
      );
      console.log('Update Result:', result);
    }

    // Update reservations
    const reservationUpdates: string[] = [];
    const reservationParams: any[] = [];

    if (early_checkin !== undefined) {
      reservationUpdates.push('early_checkin = ?');
      reservationParams.push(early_checkin ? 1 : 0);
    }
    if (late_checkout !== undefined) {
      reservationUpdates.push('late_checkout = ?');
      reservationParams.push(late_checkout ? 1 : 0);
    }

    if (reservationUpdates.length > 0) {
      reservationParams.push(reservationId);
      await this.dataSource.query(
        `UPDATE reservations SET ${reservationUpdates.join(', ')} WHERE reservation_id = ?`,
        reservationParams,
      );
    }

    return { success: true };
  }

  async getGroupedApartmentByCity(
    city: string,
    date?: string,
    showOnlyFilters?: string[],
    selectedBuildings?: string[],
    selectedChannels?: string[],
  ) {
    const CHECKIN_HOUR = 16;
    const CHECKOUT_HOUR = 11;

    const reservationBasedFilters = new Set([
      'has_vehicle',
      'attach_one_day_gap',
      'current_reservations',
      'current_or_future',
      'checkins',
      'checkouts',
      'apt_no_entered',
      'empty_parking_space',
      'checking_in_after_checkin__not_clean',
    ]);

    const now = moment().tz('America/New_York');
    const pivotDate = date || now.format('YYYY-MM-DD');
    const currentHour = now.hour();

    const parsedShowOnly = showOnlyFilters
      ? Array.isArray(showOnlyFilters)
        ? showOnlyFilters
        : [showOnlyFilters]
      : [];
    const parsedSelectedBuildings = selectedBuildings
      ? Array.isArray(selectedBuildings)
        ? selectedBuildings
        : [selectedBuildings]
      : [];
    const parsedSelectedChannels = selectedChannels
      ? Array.isArray(selectedChannels)
        ? selectedChannels
        : [selectedChannels]
      : [];

    // Apartment query
    const apartmentQuery = `
      SELECT
        ma.city AS city,
        ma.bedrooms,
        ma.bathrooms,
        aa.building_wifi,
        aa.building_access_code,
        ma.checkin_time,
        ma.checkout_time,
        aa.building AS building,
        aa.internal_name AS internalName,
        aa.unit_number AS unitNumber,
        aa.apartment_attributes_apt_ready AS aptReady,
        aa.parking_spot_number,
        aa.access_code,
        aa.apt_wifi,
        aa.apt_wifi_passwd,
        aa.access_buzzer_mode,
        aa.guest_portal_page,
        b.building_name,
        b.*
      FROM apartment_attributes AS aa
      INNER JOIN multiunit_attributes AS ma ON aa.multiunit_id = ma.multiunit_id
      LEFT JOIN buildings AS b ON b.building_name = ma.multi_building
      WHERE ma.city = ?
        AND ma.multi_show_admin_portal = TRUE
        AND aa.show_admin_portal = TRUE
        ${parsedSelectedBuildings.length ? `AND aa.building IN (${parsedSelectedBuildings.map(() => '?').join(',')})` : ''}
      ORDER BY aa.building, aa.internal_name, aa.unit_number
    `;
    const apartmentQueryParams = [city, ...parsedSelectedBuildings];
    // Reservation query
    const resWhereConditions: string[] = [
      `r.reservation_status = 'active'`,
      `r.date_from <= ?`,
      `r.date_to >= ?`,
    ];
    const reservationQueryParams: any[] = [pivotDate, pivotDate];

    if (parsedShowOnly.includes('has_vehicle')) {
      resWhereConditions.push(`pr.number_of_vehicles > 0`);
    }
    if (parsedShowOnly.includes('attach_one_day_gap')) {
      resWhereConditions.push(`pr.attach_one_day_gap_fix = 1`);
    }
    if (parsedShowOnly.includes('current_reservations')) {
      resWhereConditions.push(
        `STR_TO_DATE(r.date_from,'%Y-%m-%d') <= STR_TO_DATE(?,'%Y-%m-%d')`,
      );
      resWhereConditions.push(
        `STR_TO_DATE(r.date_to,'%Y-%m-%d') >= STR_TO_DATE(?,'%Y-%m-%d')`,
      );
      reservationQueryParams.push(pivotDate, pivotDate);
    }
    if (parsedShowOnly.includes('current_or_future')) {
      resWhereConditions.push(
        `STR_TO_DATE(r.date_to,'%Y-%m-%d') >= STR_TO_DATE(?,'%Y-%m-%d')`,
      );
      reservationQueryParams.push(pivotDate);
    }
    if (
      parsedShowOnly.includes('checkins') &&
      parsedShowOnly.includes('checkouts')
    ) {
      resWhereConditions.push(`(r.date_from = ? OR r.date_to = ?)`);
      reservationQueryParams.push(pivotDate, pivotDate);
    } else if (parsedShowOnly.includes('checkins')) {
      resWhereConditions.push(`r.date_from = ?`);
      reservationQueryParams.push(pivotDate);
    } else if (parsedShowOnly.includes('checkouts')) {
      resWhereConditions.push(`r.date_to = ?`);
      reservationQueryParams.push(pivotDate);
    }
    if (parsedShowOnly.includes('apt_no_entered')) {
      resWhereConditions.push(
        `(pr.apt_entered != '1' OR pr.apt_entered IS NULL)`,
      );
    }
    if (parsedShowOnly.includes('empty_parking_space')) {
      resWhereConditions.push(`pr.number_of_vehicles > 0`);
    }
    if (parsedSelectedChannels.length) {
      resWhereConditions.push(
        `r.channel_name IN (${parsedSelectedChannels.map(() => '?').join(',')})`,
      );
      reservationQueryParams.push(...parsedSelectedChannels);
    }

    const reservationQuery = `
      SELECT r.*, pr.*, ma.listing_name, aa.internal_name
      FROM reservations r
      INNER JOIN perm_res pr ON r.reservation_id = pr.reservation_id
      LEFT JOIN apartment_attributes aa ON r.property_id = aa.internal_name
      INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
      WHERE ${resWhereConditions.join(' AND ')}
    `;

    // Execute both queries
    const [rawData, reservations] = await Promise.all([
      this.dataSource.query<ApartmentRaw[]>(
        apartmentQuery,
        apartmentQueryParams,
      ),
      this.dataSource.query<ReservationRaw[]>(
        reservationQuery,
        reservationQueryParams,
      ),
    ]);

    const keyMappings = await this.keyMappingModel.find().lean();
    const mappingMap = new Map<string, { key: string; id: string }>(
      keyMappings.map((m: any) => [
        m.internal_name,
        { key: m.keycafe_key, id: m.keycafe_key_id },
      ]),
    );

    const byApartment = reservations.reduce<Record<string, ReservationRaw[]>>(
      (acc, res) => {
        const aptId = res.internal_name;
        if (!acc[aptId]) acc[aptId] = [];
        acc[aptId].push(res);
        return acc;
      },
      {},
    );

    // Post-filter handlers
    const showOnlyHandlers: Record<
      string,
      (unit: ApartmentRaw, status: string[]) => boolean
    > = {
      checking_in_after_checkin__not_clean: (unit, status) =>
        status.includes('Checking In (After Checkin)') &&
        ['dirty', 'cleaning'].includes((unit.aptReady || '').toLowerCase()),
    };

    const buildingMap: Record<string, { name: string; units: UnitData[] }> = {};

    for (const item of rawData) {
      const unitName = item.internalName;
      const resList = byApartment[unitName] || [];
      const mapping = mappingMap.get(unitName);

      const requiresReservations = parsedShowOnly.some((f) =>
        reservationBasedFilters.has(f),
      );
      if (requiresReservations && resList.length === 0) continue;

      const checkinHour =
        Number(item.checkin_time.toString().split(':')[0]) || 16;
      const checkoutHour =
        Number(item.checkout_time.toString().split(':')[0]) || 11;

      const status = calculateStatuses(
        resList,
        pivotDate,
        currentHour,
        checkinHour,
        checkoutHour,
      );

      const shouldExclude = parsedShowOnly.some((filter) => {
        const handler = showOnlyHandlers[filter];
        return handler && !handler(item, status);
      });
      if (shouldExclude) continue;

      const unitData: UnitData = {
        internalName: unitName,
        unitNumber: item.unitNumber,
        keycafeKey: mapping?.key,
        keycafe_key_id: mapping?.id,
        aptReady: item.aptReady,
        access_code: item.access_code,
        building_access_code: item.building_access_code,
        building_wifi: item.building_wifi,
        bedrooms: item.bedrooms,
        bathrooms: item.bathrooms,
        buzzMode: Boolean(item.access_buzzer_mode),
        apt_wifi: item.apt_wifi,
        apt_wifi_passwd: item.apt_wifi_passwd,
        parking_spot_number: item.parking_spot_number,
        status,
        reservations: resList.map((r) => ({
          reservation_id: r.reservation_id,
          guest_name: `${r.name} ${r.sur_name}`,
          date_from: r.date_from,
          date_to: r.date_to,
          listing_name: r.listing_name,
          email: r.email,
          phone: r.phone,
          guests: Number(r.number_of_guests),
          clientPrice: Number(r.client_price),
          listingName: r.listing_name,
          channel: r.channel_name,
          apt_codes: r.apt_codes,
          checked_in: r.checked_in,
          early_checkin: r.early_checkin,
          late_checkout: r.late_checkout,
          guest_arrived_summary: r.guest_arrived_summary,
          lastModified: r.last_mod ? moment(r.last_mod).fromNow() : '',
          status: r.reservation_status,
          vehicle_type: r.vehicle_type,
          number_of_vehicles: r.number_of_vehicles,
          guest_portal_page: `https://guest.hyatus.com/?token=${r.token}`,
          farewell: Boolean(r.portal_farewell),
        })),
      };

      if (!buildingMap[item.building]) {
        buildingMap[item.building] = { name: item.building, units: [] };
      }

      buildingMap[item.building].units.push(unitData);
    }

    const filteredBuildings = Object.values(buildingMap).filter(
      (b) => b.units.length > 0,
    );
    if (filteredBuildings.length === 0) return null;

    return {
      name: city,
      date: pivotDate,
      buildings: filteredBuildings,
    };
  }

  async getGroupedApartmentByCities(
    cities: string[],
    date?: string,
    showOnly?: string[],
    selectedBuildings?: string[],
    selectedChannels?: string[],
  ) {
    if (cities.length > 0) {
      const citiesArray = Array.isArray(cities) ? cities : [cities];
      const results = await Promise.all(
        citiesArray.map((city) =>
          this.getGroupedApartmentByCity(
            city,
            date,
            showOnly,
            selectedBuildings,
            selectedChannels,
          ),
        ),
      );
      return results.filter(Boolean);
    }
    return;
  }

  async getUnitsByBuilding(
    city: string,
    building: string,
    page = 0,
    limit = 10,
  ) {
    const offset = page * limit;
    const dataQuery = `
      SELECT
        aa.internal_name AS internalName
      FROM apartment_attributes AS aa
      INNER JOIN multiunit_attributes AS ma ON aa.multiunit_id = ma.multiunit_id
      WHERE ma.city = ? AND ma.building = ?
      ORDER BY aa.internal_name
      LIMIT ? OFFSET ?;
    `;

    const [units, totalResult] = await Promise.all([
      this.dataSource.query(dataQuery, [city, building, limit, offset]),
      this.dataSource.query(
        `SELECT COUNT(*) as count FROM apartment_attributes aa
         INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
         WHERE ma.city = ? AND ma.building = ?;`,
        [city, building],
      ),
    ]);

    return {
      building,
      city,
      page,
      limit,
      total: +totalResult[0].count,
      units: units.map((u) => ({
        internalName: u.internalName,
        status: 'Currently Occupied',
      })),
    };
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
}
