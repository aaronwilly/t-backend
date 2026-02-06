import {
  Injectable,
  HttpException,
  HttpStatus,
  OnModuleInit,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { ModifyReservationDto } from './dto/modify-reservation.dto';
import {
  GetQuoteDto,
  GetQuoteResponseDto,
  CancellationQuoteResponseDto,
  CancellationRequestDto,
} from './dto/get-quote.dto';
import { ManageBlockReservationDto } from './dto/manage-block-reservation.dto';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { parseStringPromise } from 'xml2js';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ApiKey, ApiKeyNames } from 'src/apikey/schemas/apikey.schema';
import { GuestyService } from 'src/pms/connectorServices/guesty.service';
import { RentalsUnitedService } from 'src/pms/connectorServices/rentalsUnited.service';
import { User } from 'src/users/schemas/user.schema';
import { UsersService } from 'src/users/users.service';
import { FindLinkableBlocksDto } from './dto/reservation.dto';
import {
  CreateReservationViewDto,
  UpdateReservationViewDto,
  ReservationViewDto,
  ReservationViewsResponseDto,
  SaveAsReservationViewDto,
} from './dto/reservation-view.dto';

import * as crypto from 'crypto';
import * as moment from 'moment';
import { ExternalPricingApiService } from './external-pricing-api.service';
import { keys } from 'src/configs/keys';

interface GetReservationsParams {
  cities?: string[];
  checkinFrom?: string;
  checkinTo?: string;
  checkoutFrom?: string;
  checkoutTo?: string;
  resDateFrom?: string;
  resDateTo?: string;
  createdFrom?: string;
  createdTo?: string;
  createdAt?: string;
  search?: string;
  showOnly?: string[] | any;
  status?: string | string[];
  user_id: string;
  losMin?: number;
  losMax?: number;
  checkedIn?: string;
  vrboFeeWaived?: string;
  isBanned?: 'yes' | 'no';
  channels?: string[];
  listings?: string[];
  buildings?: string[];
  sortOrder?: string;
  page: number;
  limit: number;
}

@Injectable()
export class ZendeskReservationsService implements OnModuleInit {
  private dbUsersCache: {
    data: Array<{ email: string; slack_profile_id?: string }>;
    timestamp: number;
  } | null = null;
  private readonly CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

  constructor(
    private readonly dataSource: DataSource,
    private readonly httpService: HttpService,
    private readonly guestyService: GuestyService,
    private readonly rentalsUnitedService: RentalsUnitedService,
    private readonly usersService: UsersService,
    @InjectModel(User.name, 'listings')
    private readonly userModel: Model<User>,
    @InjectModel(ApiKey.name, 'listings')
    private readonly apikeyModel: Model<ApiKey>,
    private readonly externalPricingService: ExternalPricingApiService,
  ) {}
  async onModuleInit() {
    // await this.getCalendarAvailabilityForCreation('3482048', '2025-08-10', '2025-08-15')
    // await this.batchUpdateAvailability()
    // const reservationQuery = `select * from reservations where reservation_id=?`
    // const reservations = await this.dataSource.query(reservationQuery, ['144196470'])
    // for (const reservation of reservations){
    //   const reservationIdBytes = Buffer.from(reservation.reservation_id, 'utf8');
    //   const fullToken = crypto.createHash('sha1').update(reservationIdBytes).digest('hex');
    //   const token = fullToken.substring(0, 30); // Truncate to 30 characters
    //   const permResInsertQuery = `
    //     INSERT INTO perm_res (
    //       reservation_id,
    //       token,
    //       date_created
    //     ) VALUES (?, ?, NOW())
    //   `;
    //   await this.dataSource.query(permResInsertQuery, [
    //     reservation.reservation_id,
    //     token
    //   ]);
    // }
  }

  async getReservationsByIds(reservationIds: string[]) {
    if (!reservationIds || !reservationIds.length) {
      return [];
    }

    const ids = Array.from(
      new Set(
        reservationIds.filter(
          (id) => typeof id === 'string' && id.trim() !== '',
        ),
      ),
    );

    if (!ids.length) {
      return [];
    }

    const placeholders = ids.map(() => '?').join(', ');

    const sql = `
      SELECT
        r.reservation_id,
        r.name,
        r.sur_name,
        r.date_from,
        r.date_to,
        r.channel_name,
        r.property_id,
        r.reservation_status,
        ma.city AS city,
        ma.multi_building AS multiUnitBuilding,
        aa.internal_name AS internalName,
        b.building_name AS buildingName
      FROM reservations r
      LEFT JOIN apartment_attributes aa ON r.property_id = aa.internal_name
      LEFT JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
      LEFT JOIN buildings b ON b.building_name = ma.multi_building
      WHERE r.reservation_id IN (${placeholders})
    `;

    return this.dataSource.query(sql, ids);
  }

  /**
   * Update property availability using Rentals United API
   * @param propertyId - The property ID
   * @param dateFrom - Start date (YYYY-MM-DD)
   * @param dateTo - End date (YYYY-MM-DD)
   * @param units - Number of units available
   * @param minStay - Minimum stay requirement
   * @param changeover - Changeover type
   * @param username - API username
   * @param password - API password
   */
  async updateAvailability({
    propertyId,
    dateFrom,
    dateTo,
    units = 1,
    minStay = 2,
    changeover = 4,
    username,
    password,
  }: {
    propertyId: string;
    dateFrom: string;
    dateTo: string;
    units?: number;
    minStay?: number;
    changeover?: number;
    username: string;
    password: string;
  }) {
    try {
      const decryptedPassword = await this.guestyService.getDecryptedToken(
        ApiKeyNames.RentalsUnited,
        password,
      );
      const xmlPayload = `
        <Push_PutAvbUnits_RQ>
          <Authentication>
            <UserName>${username}</UserName>
            <Password>${decryptedPassword}</Password>
          </Authentication>
          <MuCalendar PropertyID="${propertyId}">
            <Date From="${dateFrom}" To="${dateTo}">
              <U>${units}</U>
              <MS>${minStay}</MS>
              <C>${changeover}</C>
            </Date>
          </MuCalendar>
        </Push_PutAvbUnits_RQ>
      `;

      const response = await firstValueFrom(
        this.httpService.post(
          'https://rm.rentalsunited.com/api/Handler.ashx',
          xmlPayload,
          {
            headers: {
              'Content-Type': 'application/xml',
            },
          },
        ),
      );

      console.log(
        `Availability updated for property ${propertyId}:`,
        response.data,
      );
      return {
        success: true,
        propertyId,
        dateFrom,
        dateTo,
        response: response.data,
      };
    } catch (error) {
      console.error(
        `Failed to update availability for property ${propertyId}:`,
        error.message,
      );
      throw new HttpException(
        `Failed to update availability: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Batch update availability for multiple properties
   * Can be called from onModuleInit for initialization
   */
  async batchUpdateAvailability() {
    try {
      // Get API credentials from your configuration or database
      const credentials = await this.getApiCredentials();

      if (!credentials) {
        console.warn('No API credentials found for availability update');
        return;
      }

      // Example properties and dates - modify as needed
      const availabilityUpdates = [
        {
          propertyId: '3482048',
          dateFrom: '2025-09-01',
          dateTo: '2025-09-30',
          units: 1,
          minStay: 3,
          changeover: 4,
        },
        // Add more properties as needed
      ];

      const results = [];
      for (const update of availabilityUpdates) {
        try {
          const result = await this.updateAvailability({
            ...update,
            username: credentials.username,
            password: credentials.password,
          });
          results.push(result);

          // Add delay between requests to avoid rate limiting
          await new Promise((resolve) => setTimeout(resolve, 1000));
        } catch (error) {
          console.error(
            `Failed to update availability for property ${update.propertyId}:`,
            error.message,
          );
          results.push({
            success: false,
            propertyId: update.propertyId,
            error: error.message,
          });
        }
      }

      console.log('Batch availability update completed:', results);
      return results;
    } catch (error) {
      console.error('Batch availability update failed:', error.message);
      throw error;
    }
  }

  /**
   * Get API credentials for Rentals United
   * Modify this method to fetch credentials from your preferred source
   */
  private async getApiCredentials() {
    try {
      // Option 1: Get from database
      const apiKey = await this.apikeyModel
        .findOne({ _id: '67f500bda4f9f50224f6e2cb' })
        .exec();
      if (
        apiKey &&
        apiKey.rentalsUnitedUsername &&
        apiKey.rentalsUnitedUsername
      ) {
        return {
          username: apiKey.rentalsUnitedUsername,
          password: apiKey.rentalsUnitedPassword,
        };
      }

      return null;
    } catch (error) {
      console.error('Failed to get API credentials:', error.message);
      return null;
    }
  }

  async getAllReservationsForModify() {
    const defaultWhere = `reservation_status = 'active' AND date_to >= '${new Date().toISOString().split('T')[0]}'`;

    const sql = `
      SELECT reservation_id, name, multiunit_id, sur_name, date_from, date_to, channel_name, number_of_guests FROM reservations 
      WHERE ${defaultWhere} 
      GROUP BY reservation_id 
      ORDER BY date_from ASC
    `;

    try {
      const items = await this.dataSource.query(sql);
      const filtered = 'BLK';
      return items.filter((item) => !item.reservation_id.includes(filtered));
    } catch (error) {
      throw new Error(
        `Failed to get reservations for modify: ${error.message}`,
      );
    }
  }

  async getReservations(params: GetReservationsParams) {
    const {
      cities,
      checkinFrom,
      checkinTo,
      checkoutFrom,
      checkoutTo,
      resDateFrom,
      resDateTo,
      createdFrom,
      createdTo,
      search,
      showOnly,
      status,
      losMin,
      losMax,
      checkedIn,
      vrboFeeWaived,
      channels,
      listings,
      buildings,
      sortOrder,
      page,
      limit,
      createdAt,
      isBanned,
    } = params;

    const citiesArray = Array.isArray(cities) ? cities : cities ? [cities] : [];
    const channelsArray = Array.isArray(channels)
      ? channels
      : channels
        ? [channels]
        : [];
    const listingsArray = Array.isArray(listings)
      ? listings
      : listings
        ? [listings]
        : [];
    const buildingsArray = Array.isArray(buildings)
      ? buildings
      : buildings
        ? [buildings]
        : [];
    const showOnlyArray = showOnly
      ? (Array.isArray(showOnly) ? showOnly : showOnly.split(',')).map((s) =>
          s.trim(),
        )
      : [];
    const statusArray = status
      ? (Array.isArray(status) ? status : status.split(',')).map((s) =>
          s.trim(),
        )
      : [];

    const offset = (page - 1) * limit;
    const whereClauses: string[] = [];
    const queryParams: any[] = [];

    if (citiesArray?.length) {
      const cityConditions = citiesArray.map(() => `ma.city = ?`).join(' OR ');
      whereClauses.push(`(${cityConditions})`);
      queryParams.push(...citiesArray);
    }

    // Date filters
    if (checkinFrom) {
      whereClauses.push(`r.date_from >= ?`);
      queryParams.push(checkinFrom);
    }
    if (checkinTo) {
      whereClauses.push(`r.date_from <= ?`);
      queryParams.push(checkinTo);
    }
    if (checkoutFrom) {
      whereClauses.push(`r.date_to >= ?`);
      queryParams.push(checkoutFrom);
    }
    if (checkoutTo) {
      whereClauses.push(`r.date_to <= ?`);
      queryParams.push(checkoutTo);
    }
    if (createdFrom) {
      whereClauses.push(`pr.date_created >= ?`);
      queryParams.push(createdFrom);
    }
    if (createdTo) {
      whereClauses.push(`pr.date_created <= ?`);
      queryParams.push(createdTo);
    }
    if (createdAt) {
      whereClauses.push(`DATE(pr.date_created) = ?`);
      queryParams.push(createdAt);
    }
    if (resDateFrom && resDateTo) {
      // Modified to exclude reservations where checkout date equals the target date
      // People checking out on the target date are not considered occupying the apartment on that date
      whereClauses.push(`(r.date_to > ? AND r.date_from <= ?)`);
      queryParams.push(resDateFrom, resDateTo);
    }
    // LOS filter
    if (typeof losMin !== undefined) {
      whereClauses.push(`r.length_of_stay >= ?`);
      queryParams.push(losMin);
    }
    if (typeof losMax !== undefined) {
      whereClauses.push(`r.length_of_stay <= ?`);
      queryParams.push(losMax);
    }

    // Checked In
    if (checkedIn === 'yes') {
      whereClauses.push(`pr.checked_in = 1`);
    } else if (checkedIn === 'no') {
      whereClauses.push(`(pr.checked_in IS NULL OR pr.checked_in = 0)`);
    }

    // VRBO Fee Waived
    if (vrboFeeWaived === 'yes') {
      whereClauses.push(`r.vrbo_fee_waived = 1`);
    } else if (vrboFeeWaived === 'no') {
      whereClauses.push(`(r.vrbo_fee_waived IS NULL OR r.vrbo_fee_waived = 0)`);
    }

    // Banned status
    if (isBanned === 'yes') {
      whereClauses.push(`u.is_banned = 1`);
    } else if (isBanned === 'no') {
      whereClauses.push(`(u.is_banned IS NULL OR u.is_banned = 0)`);
    }

    // Reservation status filter (active, cancelled, inquiry, request, block)
    if (statusArray.length) {
      const statusConditions: string[] = [];

      for (const value of statusArray) {
        switch (value) {
          case 'active':
            statusConditions.push(`r.reservation_status = 'active'`);
            break;
          case 'cancelled':
            statusConditions.push(`r.reservation_status = 'cancelled'`);
            break;
          case 'inquiry':
            statusConditions.push(`r.reservation_status = 'inquiry'`);
            break;
          case 'request':
            statusConditions.push(`r.reservation_status = 'request'`);
            break;
          case 'block':
            statusConditions.push(`r.reservation_id LIKE 'BLK%'`);
            break;
        }
      }

      if (statusConditions.length) {
        whereClauses.push(`(${statusConditions.join(' OR ')})`);
      }
    }

    // Search
    if (search?.trim()) {
      const lower = `%${search.toLowerCase()}%`;
      const exact = search.toLowerCase();

      whereClauses.push(`(
    LOWER(r.name) LIKE ? OR
    LOWER(r.sur_name) LIKE ? OR
    LOWER(r.phone) LIKE ? OR
    LOWER(r.channel_name) LIKE ? OR
    LOWER(r.guest_address) LIKE ? OR
    LOWER(pr.reservation_id) LIKE ? OR
    LOWER(r.property_id) LIKE ? OR
    LOWER(pr.vehicle_type) LIKE ? OR

    LOWER(aa.unit_number) LIKE ? OR
    LOWER(aa.internal_name) LIKE ? OR
    LOWER(aa.parking_spot_number) LIKE ? OR
    LOWER(aa.access_code) LIKE ? OR
    LOWER(aa.building) LIKE ? OR
    LOWER(ma.city) LIKE ? OR
    LOWER(aa.apt_wifi) LIKE ? OR
    LOWER(r.email) LIKE ? OR
    LOWER(CONCAT(r.name, ' ', r.sur_name)) LIKE ? OR
    r.reservation_id = ?
  )`);

      queryParams.push(
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        exact,
      );
    }

    // Channel filter
    if (channelsArray?.length) {
      const channelConditions = channelsArray
        .map(() => `r.channel_name = ?`)
        .join(' OR ');
      whereClauses.push(`(${channelConditions})`);
      queryParams.push(...channelsArray);
    }

    // Listings filter (by listing name)
    if (listingsArray?.length) {
      const listingConditions = listingsArray
        .map(() => `ma.listing_name = ?`)
        .join(' OR ');
      whereClauses.push(`(${listingConditions})`);
      queryParams.push(...listingsArray);
    }

    // Buildings filter
    if (buildingsArray?.length) {
      const buildingConditions = buildingsArray
        .map(() => `aa.building = ?`)
        .join(' OR ');
      whereClauses.push(`(${buildingConditions})`);
      queryParams.push(...buildingsArray);
    }

    if (showOnlyArray?.length) {
      const showOnlyConditions: string[] = [];
      for (const filter of showOnlyArray) {
        switch (filter) {
          case 'current_reservations':
            showOnlyConditions.push(
              `r.date_from <= CURDATE() AND r.date_to >= CURDATE()`,
            );
            break;
          case 'current_or_future':
            showOnlyConditions.push(`r.date_to >= CURDATE()`);
            break;
          case 'vacant':
            showOnlyConditions.push(`r.reservation_status = 'vacant'`);
            break;
          case 'checkins':
            showOnlyConditions.push(`r.date_from = CURDATE()`);
            break;
          case 'checkouts':
            showOnlyConditions.push(`r.date_to = CURDATE()`);
            break;
          case 'has_vehicle':
            showOnlyConditions.push(`pr.number_of_vehicles >= 1`);
            break;
          case 'apt_no_entered':
            showOnlyConditions.push(
              `(pr.apt_entered IS NULL OR pr.apt_entered = 0)`,
            );
            break;
          case 'portal_farewell':
            showOnlyConditions.push(`pr.portal_farewell = 1`);
            break;
          case 'portal_arrived':
            showOnlyConditions.push(`pr.portal_arrived = 1`);
            break;
          case 'dissatisfied_guests':
            showOnlyConditions.push(
              `(r.date_from <= CURDATE() AND r.date_to >= CURDATE() AND r.gpt_sentiment < 3)`,
            );
            break;
          case 'attach_one_day_gap':
            showOnlyConditions.push(`pr.attach_one_day_gap_fix = 1`);
            break;
          case 'empty_parking_space':
            showOnlyConditions.push(
              `(aa.parking_spot_number IS NULL OR aa.parking_spot_number = '')`,
            );
            break;
          case 'occupied_apartment':
            showOnlyConditions.push(
              `r.date_from <= CURDATE() AND r.date_to >= CURDATE()`,
            );
            break;
        }
      }
      if (showOnlyConditions.length > 0) {
        whereClauses.push(`(${showOnlyConditions.join(' AND ')})`);
      }
    }
    if (params.user_id) {
      whereClauses.push(`r.user_id = ?`);
      queryParams.push(params.user_id);
    }

    const whereClauseString = whereClauses.length
      ? `WHERE ${whereClauses.join(' AND ')}`
      : '';
    let orderByClause = `
      ORDER BY 
        CASE 
          WHEN r.reservation_id LIKE 'BLK%' THEN r.date_from
          WHEN r.reservation_status IN ('inquiry', 'request') THEN r.last_modified_res_cols
          ELSE pr.date_created
        END DESC
    `;

    switch (sortOrder) {
      case 'date_asc':
        orderByClause = `
          ORDER BY 
            CASE 
              WHEN r.reservation_id LIKE 'BLK%' THEN r.date_from
              WHEN r.reservation_status IN ('inquiry') THEN r.last_modified_res_cols
              ELSE pr.date_created
            END ASC
        `;
        break;
      case 'los_desc':
        orderByClause = 'ORDER BY r.length_of_stay DESC';
        break;
      case 'los_asc':
        orderByClause = 'ORDER BY r.length_of_stay ASC';
        break;
    }

    const baseQuery = `
      SELECT 
        r.reservation_id AS reservationId, 
        r.length_of_stay AS los, 
        r.gpt_sentiment AS sentiment, 
        r.property_id AS propertyId,
        CONCAT(r.name, ' ', r.sur_name) AS name,
        r.phone,
        r.channel_name AS channel,
        r.date_from AS dateFrom,
        r.date_to AS dateTo,
        r.nightly_rate_with_fee AS nightlyRate,
        ma.listing_name AS listingName,
        r.reservation_status,
        r.high_risk AS highRisk,
        u.is_friends_family as isFriendsFamily,
        pr.date_created AS createdAt,
        u.is_banned AS is_banned,
        aa.multiunit_id,
        b.building_name,
        b.google_maps_url,
        CASE 
          WHEN r.reservation_id LIKE 'BLK%' THEN NULL 
          ELSE pr.token 
        END AS token
      FROM reservations r
      LEFT JOIN perm_res pr ON r.reservation_id = pr.reservation_id AND r.reservation_id NOT LIKE 'BLK%'
      LEFT JOIN users u ON r.user_id = u.user_id AND r.reservation_id NOT LIKE 'BLK%'
      INNER JOIN apartment_attributes aa ON r.property_id = aa.internal_name
      INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
      LEFT JOIN buildings b ON b.building_name = ma.multi_building
      ${whereClauseString}
        ${orderByClause}

    `;
    const paginatedQuery = `${baseQuery} LIMIT ? OFFSET ?`;
    const countQuery = `SELECT COUNT(*) AS total FROM (${baseQuery}) AS count_query`;

    queryParams.push(limit, offset);

    // Performance timing logs
    const startTime = Date.now();
    console.log('🔍 [RESERVATIONS QUERY] Starting DB queries...');

    const [data, countResult] = await Promise.all([
      this.dataSource.query(paginatedQuery, queryParams),
      this.dataSource.query(
        countQuery,
        queryParams.slice(0, queryParams.length - 2),
      ),
    ]);

    const endTime = Date.now();
    const duration = endTime - startTime;
    console.log(`✅ [RESERVATIONS QUERY] Completed in ${duration}ms`);
    console.log(`   - Data query: ${data.length} rows returned`);
    console.log(`   - Total count: ${countResult[0].total}`);

    return {
      data,
      total: parseInt(countResult[0].total, 10),
      page,
      limit,
      totalPages: Math.ceil(countResult[0].total / limit),
    };
  }

  async getSingleListingReservation(
    params: GetReservationsParams,
    listingName,
  ) {
    const {
      cities,
      checkinFrom,
      checkinTo,
      checkoutFrom,
      checkoutTo,
      resDateFrom,
      resDateTo,
      createdFrom,
      createdTo,
      createdAt,
      search,
      showOnly,
      status,
      losMin,
      losMax,
      checkedIn,
      vrboFeeWaived,
      isBanned,
      channels,
      listings,
      buildings,
      sortOrder,
      page,
      limit,
    } = params;

    const citiesArray = Array.isArray(cities) ? cities : cities ? [cities] : [];
    const channelsArray = Array.isArray(channels)
      ? channels
      : channels
        ? [channels]
        : [];
    const listingsArray = Array.isArray(listings)
      ? listings
      : listings
        ? [listings]
        : [];
    const buildingsArray = Array.isArray(buildings)
      ? buildings
      : buildings
        ? [buildings]
        : [];
    const showOnlyArray = showOnly
      ? (Array.isArray(showOnly) ? showOnly : showOnly.split(',')).map((s) =>
          s.trim(),
        )
      : [];
    const statusArray = status
      ? (Array.isArray(status) ? status : status.split(',')).map((s) =>
          s.trim(),
        )
      : [];

    const offset = (page - 1) * limit;
    const whereClauses: string[] = [];
    const queryParams: any[] = [];
    whereClauses.push(`aa.internal_name = ?`);
    queryParams.push(listingName);

    if (citiesArray?.length) {
      const cityConditions = citiesArray.map(() => `ma.city = ?`).join(' OR ');
      whereClauses.push(`(${cityConditions})`);
      queryParams.push(...citiesArray);
    }

    // Date filters
    if (checkinFrom) {
      whereClauses.push(`r.date_from >= ?`);
      queryParams.push(checkinFrom);
    }
    if (checkinTo) {
      whereClauses.push(`r.date_from <= ?`);
      queryParams.push(checkinTo);
    }
    if (checkoutFrom) {
      whereClauses.push(`r.date_to >= ?`);
      queryParams.push(checkoutFrom);
    }
    if (checkoutTo) {
      whereClauses.push(`r.date_to <= ?`);
      queryParams.push(checkoutTo);
    }
    if (createdFrom) {
      whereClauses.push(`pr.date_created >= ?`);
      queryParams.push(createdFrom);
    }
    if (createdTo) {
      whereClauses.push(`pr.date_created <= ?`);
      queryParams.push(createdTo);
    }
    if (createdAt) {
      whereClauses.push(`DATE(pr.date_created) = ?`);
      queryParams.push(createdAt);
    }
    if (resDateFrom && resDateTo) {
      // Modified to exclude reservations where checkout date equals the target date
      // People checking out on the target date are not considered occupying the apartment on that date
      whereClauses.push(`(r.date_to > ? AND r.date_from <= ?)`);
      queryParams.push(resDateFrom, resDateTo);
    }
    // LOS filter
    if (typeof losMin !== undefined) {
      whereClauses.push(`r.length_of_stay >= ?`);
      queryParams.push(losMin);
    }
    if (typeof losMax !== undefined) {
      whereClauses.push(`r.length_of_stay <= ?`);
      queryParams.push(losMax);
    }

    // Checked In
    if (checkedIn === 'yes') {
      whereClauses.push(`pr.checked_in = 1`);
    } else if (checkedIn === 'no') {
      whereClauses.push(`(pr.checked_in IS NULL OR pr.checked_in = 0)`);
    }

    // VRBO Fee Waived
    if (vrboFeeWaived === 'yes') {
      whereClauses.push(`r.vrbo_fee_waived = 1`);
    } else if (vrboFeeWaived === 'no') {
      whereClauses.push(`(r.vrbo_fee_waived IS NULL OR r.vrbo_fee_waived = 0)`);
    }

    // Banned status
    if (isBanned === 'yes') {
      whereClauses.push(`u.is_banned = 1`);
    } else if (isBanned === 'no') {
      whereClauses.push(`(u.is_banned IS NULL OR u.is_banned = 0)`);
    }

    // Reservation status filter (active, cancelled, inquiry, request, block)
    if (statusArray.length) {
      const statusConditions: string[] = [];

      for (const value of statusArray) {
        switch (value) {
          case 'active':
            statusConditions.push(`r.reservation_status = 'active'`);
            break;
          case 'cancelled':
            statusConditions.push(`r.reservation_status = 'cancelled'`);
            break;
          case 'inquiry':
            statusConditions.push(`r.reservation_status = 'inquiry'`);
            break;
          case 'request':
            statusConditions.push(`r.reservation_status = 'request'`);
            break;
          case 'block':
            statusConditions.push(`r.reservation_id LIKE 'BLK%'`);
            break;
        }
      }

      if (statusConditions.length) {
        whereClauses.push(`(${statusConditions.join(' OR ')})`);
      }
    }

    // Search
    // Search
    if (search?.trim()) {
      const lower = `%${search.toLowerCase()}%`;
      const exact = search.toLowerCase();

      whereClauses.push(`(
    LOWER(r.name) LIKE ? OR
    LOWER(r.sur_name) LIKE ? OR
    LOWER(r.phone) LIKE ? OR
    LOWER(r.channel_name) LIKE ? OR
    LOWER(pr.reservation_id) LIKE ? OR
    LOWER(r.property_id) LIKE ? OR
    LOWER(pr.vehicle_type) LIKE ? OR

    LOWER(aa.unit_number) LIKE ? OR
    LOWER(aa.internal_name) LIKE ? OR
    LOWER(aa.parking_spot_number) LIKE ? OR
    LOWER(aa.access_code) LIKE ? OR
    LOWER(aa.building) LIKE ? OR
    LOWER(aa.apt_wifi) LIKE ? OR
    LOWER(r.email) LIKE ? OR
    LOWER(CONCAT(r.name, ' ', r.sur_name)) LIKE ? OR
    r.reservation_id = ?
  )`);

      queryParams.push(
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        lower,
        exact,
      );
    }

    // Channel filter
    if (channelsArray?.length) {
      const channelConditions = channelsArray
        .map(() => `r.channel_name = ?`)
        .join(' OR ');
      whereClauses.push(`(${channelConditions})`);
      queryParams.push(...channelsArray);
    }

    // Listings filter (by listing name)
    if (listingsArray?.length) {
      const listingConditions = listingsArray
        .map(() => `ma.listing_name = ?`)
        .join(' OR ');
      whereClauses.push(`(${listingConditions})`);
      queryParams.push(...listingsArray);
    }

    // Buildings filter
    if (buildingsArray?.length) {
      const buildingConditions = buildingsArray
        .map(() => `aa.building = ?`)
        .join(' OR ');
      whereClauses.push(`(${buildingConditions})`);
      queryParams.push(...buildingsArray);
    }

    if (showOnlyArray?.length) {
      const showOnlyConditions: string[] = [];
      for (const filter of showOnlyArray) {
        switch (filter) {
          case 'current_reservations':
            showOnlyConditions.push(
              `r.date_from <= CURDATE() AND r.date_to >= CURDATE()`,
            );
            break;
          case 'current_or_future':
            showOnlyConditions.push(`r.date_to >= CURDATE()`);
            break;
          case 'vacant':
            showOnlyConditions.push(`r.reservation_status = 'vacant'`);
            break;
          case 'checkins':
            showOnlyConditions.push(`r.date_from = CURDATE()`);
            break;
          case 'checkouts':
            showOnlyConditions.push(`r.date_to = CURDATE()`);
            break;
          case 'has_vehicle':
            showOnlyConditions.push(`pr.number_of_vehicles >= 1`);
            break;
          case 'apt_no_entered':
            showOnlyConditions.push(
              `(pr.apt_entered IS NULL OR pr.apt_entered = 0)`,
            );
            break;
          case 'portal_farewell':
            showOnlyConditions.push(`pr.portal_farewell = 1`);
            break;
          case 'portal_arrived':
            showOnlyConditions.push(`pr.portal_arrived = 1`);
            break;
          case 'dissatisfied_guests':
            showOnlyConditions.push(
              `(r.date_from <= CURDATE() AND r.date_to >= CURDATE() AND r.gpt_sentiment < 3)`,
            );
            break;
          case 'attach_one_day_gap':
            showOnlyConditions.push(`pr.attach_one_day_gap_fix = 1`);
            break;
          case 'empty_parking_space':
            showOnlyConditions.push(
              `(aa.parking_spot_number IS NULL OR aa.parking_spot_number = '')`,
            );
            break;
          case 'occupied_apartment':
            showOnlyConditions.push(
              `r.date_from <= CURDATE() AND r.date_to >= CURDATE()`,
            );
            break;
        }
      }

      if (showOnlyConditions.length > 0) {
        whereClauses.push(`(${showOnlyConditions.join(' AND ')})`);
      }
    }
    if (params.user_id) {
      whereClauses.push(`r.user_id = ?`);
      queryParams.push(params.user_id);
    }

    const whereClauseString = whereClauses.length
      ? `WHERE ${whereClauses.join(' AND ')}`
      : '';
    let orderByClause = `
      ORDER BY 
        CASE 
          WHEN r.reservation_status IN ('inquiry', 'request') THEN r.last_modified_res_cols
          ELSE pr.date_created
        END DESC
    `;

    switch (sortOrder) {
      case 'date_asc':
        orderByClause = `
          ORDER BY 
            CASE 
              WHEN r.reservation_status IN ('inquiry') THEN r.last_modified_res_cols
              ELSE pr.date_created
            END ASC
        `;
        break;
      case 'los_desc':
        orderByClause = 'ORDER BY r.length_of_stay DESC';
        break;
      case 'los_asc':
        orderByClause = 'ORDER BY r.length_of_stay ASC';
        break;
    }

    const baseQuery = `
      SELECT 
        r.reservation_id AS reservationId, 
        r.length_of_stay AS los, 
        r.gpt_sentiment AS sentiment, 
        r.property_id AS propertyId,
        CONCAT(r.name, ' ', r.sur_name) AS name,
        r.phone,
        r.channel_name AS channel,
        r.date_from AS dateFrom,
        r.date_to AS dateTo,
        r.nightly_rate_with_fee AS nightlyRate,
        ma.listing_name AS listingName,
        r.reservation_status,
        pr.date_created AS createdAt,
        u.is_banned AS is_banned,
        b.google_maps_url,
        CASE 
          WHEN r.reservation_id LIKE 'BLK%' THEN NULL 
          ELSE pr.token 
        END AS token
      FROM reservations r
      LEFT JOIN perm_res pr ON r.reservation_id = pr.reservation_id AND r.reservation_id NOT LIKE 'BLK%'
      LEFT JOIN users u ON r.user_id = u.user_id AND r.reservation_id NOT LIKE 'BLK%'
      INNER JOIN apartment_attributes aa ON r.property_id = aa.internal_name
      INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
      LEFT JOIN buildings b ON b.building_name = ma.multi_building
      ${whereClauseString}
        ${orderByClause}

    `;
    const paginatedQuery = `${baseQuery} LIMIT ? OFFSET ?`;
    const countQuery = `SELECT COUNT(*) AS total FROM (${baseQuery}) AS count_query`;

    queryParams.push(limit, offset);

    const [data, countResult] = await Promise.all([
      this.dataSource.query(paginatedQuery, queryParams),
      this.dataSource.query(
        countQuery,
        queryParams.slice(0, queryParams.length - 2),
      ),
    ]);

    return {
      data,
      total: parseInt(countResult[0].total, 10),
      page,
      limit,
      totalPages: Math.ceil(countResult[0].total / limit),
    };
  }

  // ===============================
  // RESERVATION VIEW METHODS
  // ===============================

  async createReservationView(
    createReservationViewDto: CreateReservationViewDto,
  ): Promise<ReservationViewDto> {
    const now = new Date();
    const query = `
      INSERT INTO reservation_views (
        name, description, filters, default_sort_field, default_sort_order,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `;

    try {
      const result = await this.dataSource.query(query, [
        createReservationViewDto.name,
        createReservationViewDto.description || null,
        JSON.stringify(createReservationViewDto.filters),
        createReservationViewDto.default_sort_field || null,
        createReservationViewDto.default_sort_order || null,
        now,
        now,
      ]);

      return this.getReservationViewById(result.insertId);
    } catch (error) {
      throw new BadRequestException(
        'Failed to create reservation view: ' + error.message,
      );
    }
  }

  async getAllReservationViews(): Promise<ReservationViewsResponseDto> {
    const query = `
      SELECT v.*, COUNT(r.reservation_id) as reservation_count
      FROM reservation_views v
      LEFT JOIN reservations r ON 1=1
      GROUP BY v.id
      ORDER BY v.name ASC
    `;

    const result = await this.dataSource.query(query);

    return {
      views: result.map(this.mapReservationViewToDto),
      total: result.length,
    };
  }

  async getReservationViewById(id: number): Promise<ReservationViewDto> {
    const query = `
      SELECT v.*, 0 as reservation_count
      FROM reservation_views v
      WHERE v.id = ?
    `;

    const result = await this.dataSource.query(query, [id]);

    if (!result || result.length === 0) {
      throw new NotFoundException(`Reservation view with ID ${id} not found`);
    }

    return this.mapReservationViewToDto(result[0]);
  }

  async updateReservationView(
    id: number,
    updateReservationViewDto: UpdateReservationViewDto,
  ): Promise<ReservationViewDto> {
    await this.getReservationViewById(id); // Ensure it exists
    const now = new Date();

    const updateQuery = `
      UPDATE reservation_views
      SET name = ?, description = ?, filters = ?, default_sort_field = ?,
          default_sort_order = ?, updated_at = ?
      WHERE id = ?
    `;

    try {
      await this.dataSource.query(updateQuery, [
        updateReservationViewDto.name,
        updateReservationViewDto.description || null,
        JSON.stringify(updateReservationViewDto.filters),
        updateReservationViewDto.default_sort_field || null,
        updateReservationViewDto.default_sort_order || null,
        now,
        id,
      ]);

      return this.getReservationViewById(id);
    } catch (error) {
      throw new BadRequestException(
        'Failed to update reservation view: ' + error.message,
      );
    }
  }

  async deleteReservationView(id: number): Promise<void> {
    const result = await this.dataSource.query(
      'DELETE FROM reservation_views WHERE id = ?',
      [id],
    );

    if (result.affectedRows === 0) {
      throw new NotFoundException(`Reservation view with ID ${id} not found`);
    }
  }

  /**
   * Save As - Create a new view based on an existing one
   * Allows duplicating a view with modifications
   */
  async saveAsReservationView(
    sourceViewId: number,
    saveAsDto: SaveAsReservationViewDto,
  ): Promise<ReservationViewDto> {
    const sourceView = await this.getReservationViewById(sourceViewId);

    if (!sourceView) {
      throw new NotFoundException(
        `Source reservation view with ID ${sourceViewId} not found`,
      );
    }

    const newViewDto: CreateReservationViewDto = {
      name: saveAsDto.name,
      description: saveAsDto.description || sourceView.description,
      filters: saveAsDto.filters || sourceView.filters,
      default_sort_field:
        saveAsDto.default_sort_field !== undefined
          ? saveAsDto.default_sort_field
          : sourceView.default_sort_field,
      default_sort_order:
        saveAsDto.default_sort_order !== undefined
          ? saveAsDto.default_sort_order
          : sourceView.default_sort_order,
    };

    return this.createReservationView(newViewDto);
  }

  async getReservationsByView(
    viewId: number,
    additionalFilters?: Partial<GetReservationsParams>,
  ) {
    const view = await this.getReservationViewById(viewId);

    const viewFilters: Partial<GetReservationsParams> = {};

    for (const filter of view.filters) {
      const isArrayValue = Array.isArray(filter.value);
      const { field, operator, value } = filter;

      switch (field) {
        case 'cities':
        case 'channels':
        case 'listings':
        case 'buildings':
        case 'showOnly':
          if (operator === 'in' && isArrayValue) {
            (viewFilters as any)[field] = value;
          } else if (operator === 'equals') {
            (viewFilters as any)[field] = isArrayValue ? value : [value];
          }
          break;
        case 'status':
          if (operator === 'in' && isArrayValue) {
            viewFilters.status = value;
          } else if (operator === 'equals') {
            viewFilters.status = value;
          }
          break;
        case 'checkedIn':
          if (operator === 'equals') {
            viewFilters.checkedIn = value;
          }
          break;
        case 'vrboFeeWaived':
          if (operator === 'equals') {
            viewFilters.vrboFeeWaived = value;
          }
          break;
        case 'isBanned':
          if (operator === 'equals') {
            (viewFilters as any).isBanned = value;
          }
          break;
        case 'search':
          if (operator === 'contains' || operator === 'equals') {
            viewFilters.search = value;
          }
          break;
        case 'losMin':
          viewFilters.losMin = value;
          break;
        case 'losMax':
          viewFilters.losMax = value;
          break;
        case 'checkinFrom':
        case 'checkinTo':
        case 'checkoutFrom':
        case 'checkoutTo':
        case 'resDateFrom':
        case 'resDateTo':
        case 'createdFrom':
        case 'createdTo':
        case 'createdAt':
          (viewFilters as any)[field] = value;
          break;
      }
    }

    const page =
      (additionalFilters && (additionalFilters as any).page
        ? Number((additionalFilters as any).page)
        : 1) || 1;
    const limit =
      (additionalFilters && (additionalFilters as any).limit
        ? Number((additionalFilters as any).limit)
        : 10) || 10;

    const mergedFilters: GetReservationsParams = {
      cities: viewFilters.cities ?? additionalFilters?.cities,
      checkinFrom:
        (viewFilters as any).checkinFrom ?? additionalFilters?.checkinFrom,
      checkinTo: (viewFilters as any).checkinTo ?? additionalFilters?.checkinTo,
      checkoutFrom:
        (viewFilters as any).checkoutFrom ?? additionalFilters?.checkoutFrom,
      checkoutTo:
        (viewFilters as any).checkoutTo ?? additionalFilters?.checkoutTo,
      resDateFrom:
        (viewFilters as any).resDateFrom ?? additionalFilters?.resDateFrom,
      resDateTo: (viewFilters as any).resDateTo ?? additionalFilters?.resDateTo,
      createdFrom:
        (viewFilters as any).createdFrom ?? additionalFilters?.createdFrom,
      createdTo: (viewFilters as any).createdTo ?? additionalFilters?.createdTo,
      createdAt: (viewFilters as any).createdAt ?? additionalFilters?.createdAt,
      search: viewFilters.search ?? additionalFilters?.search,
      showOnly: (viewFilters as any).showOnly ?? additionalFilters?.showOnly,
      status: viewFilters.status ?? additionalFilters?.status,
      losMin: viewFilters.losMin ?? additionalFilters?.losMin,
      losMax: viewFilters.losMax ?? additionalFilters?.losMax,
      checkedIn: viewFilters.checkedIn ?? additionalFilters?.checkedIn,
      vrboFeeWaived:
        viewFilters.vrboFeeWaived ?? additionalFilters?.vrboFeeWaived,
      isBanned:
        (viewFilters as any).isBanned ?? (additionalFilters as any)?.isBanned,
      channels: viewFilters.channels ?? additionalFilters?.channels,
      listings: viewFilters.listings ?? additionalFilters?.listings,
      buildings: viewFilters.buildings ?? additionalFilters?.buildings,
      sortOrder: additionalFilters?.sortOrder,
      user_id: (additionalFilters as any)?.user_id,
      page,
      limit,
    };

    return this.getReservations(mergedFilters);
  }

  private mapReservationViewToDto(view: any): ReservationViewDto {
    return {
      id: view.id,
      name: view.name,
      description: view.description,
      filters:
        typeof view.filters === 'string'
          ? JSON.parse(view.filters)
          : view.filters,
      default_sort_field: view.default_sort_field,
      default_sort_order: view.default_sort_order,
      reservation_count: view.reservation_count || 0,
      created_at: view.created_at,
      updated_at: view.updated_at,
    };
  }

  async getReservationFilterOptions() {
    // Performance timing logs
    const startTime = Date.now();
    console.log('🔍 [FILTERS QUERY] Starting DB queries...');

    const [channels, listings, buildings] = await Promise.all([
      this.dataSource.query(
        `SELECT DISTINCT channel_name FROM reservations WHERE channel_name IS NOT NULL`,
      ),
      this.dataSource.query(`
        SELECT DISTINCT 
          ma.listing_name AS listingName, 
          ma.multiunit_id,
          aa.building,
          ma.city
        FROM multiunit_attributes ma
        INNER JOIN apartment_attributes aa ON aa.multiunit_id = ma.multiunit_id
        WHERE aa.show_admin_portal = 1 
        AND ma.multi_show_admin_portal = 1
        ORDER BY ma.city, aa.building, ma.listing_name
      `),
      this.dataSource.query(`
        SELECT DISTINCT aa.building
        FROM apartment_attributes aa
        INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
        WHERE ma.multi_show_admin_portal = 1
        AND aa.show_admin_portal = 1
      `),
    ]);

    const endTime = Date.now();
    const duration = endTime - startTime;
    console.log(`✅ [FILTERS QUERY] Completed in ${duration}ms`);
    console.log(`   - Channels: ${channels.length} found`);
    console.log(`   - Listings: ${listings.length} found`);
    console.log(`   - Buildings: ${buildings.length} found`);

    return {
      channels: channels.map((c) => c.channel_name),
      listings: listings.map((l) => l.listingName),
      buildings: buildings.map((b) => b.building),
      listings_option: listings.map((l) => ({
        ...l,
        label: `[${l.multiunit_id}] ${l.listingName} - ${l.building} (${l.city || 'N/A'})`,
        value: l.multiunit_id,
      })),
    };
  }

  /**
   * Generate a unique alphanumeric reservation ID for block reservations
   * Uses timestamp + random string to ensure uniqueness
   */
  private generateBlockReservationId(): string {
    const timestamp = Date.now().toString(36); // Convert timestamp to base36
    const randomStr = Math.random().toString(36).substring(2, 8); // 6 random chars
    return `BLK${timestamp}${randomStr}`.toUpperCase();
  }

  /**
   * Get Rentals United credentials for a property
   * Retrieves credentials from the apikey collection and decrypts the password
   */
  private async getRentalsUnitedCredentials(apiKeyId: string): Promise<{
    username: string;
    password: string;
  }> {
    try {
      const apiKey = await this.apikeyModel.findById(apiKeyId);

      if (!apiKey || apiKey.name !== ApiKeyNames.RentalsUnited) {
        throw new Error(
          `Invalid or missing Rentals United API key for ID: ${apiKeyId}`,
        );
      }

      if (!apiKey.rentalsUnitedUsername || !apiKey.rentalsUnitedPassword) {
        throw new Error(
          `Incomplete Rentals United credentials for API key: ${apiKeyId}`,
        );
      }

      // Decrypt the password using the same pattern as in listing service
      const decryptedPassword = await this.guestyService.getDecryptedToken(
        ApiKeyNames.RentalsUnited,
        apiKey.rentalsUnitedPassword,
      );

      return {
        username: apiKey.rentalsUnitedUsername,
        password: decryptedPassword,
      };
    } catch (error) {
      throw new Error(
        `Failed to retrieve Rentals United credentials: ${error.message}`,
      );
    }
  }

  /**
   * Create a confirmed reservation in Rentals United using Push_PutConfirmedReservationMulti_RQ
   * Uses auto-pricing mode (QuoteModeId=2) and handles price corrections after creation
   */
  private async createRentalsUnitedReservation({
    apiKeyId,
    propertyId,
    dateFrom,
    dateTo,
    numberOfGuests,
    clientPrice,
    alreadyPaid,
    name,
    surname,
    email,
    phone,
    address,
    zipCode,
    comments,
  }: {
    apiKeyId: string;
    propertyId: string;
    dateFrom: string;
    dateTo: string;
    numberOfGuests: number;
    clientPrice?: number;
    alreadyPaid?: number;
    name: string;
    surname: string;
    email: string;
    phone?: string;
    address?: string;
    zipCode?: string;
    comments?: string;
  }): Promise<string> {
    const credentials = await this.getRentalsUnitedCredentials(apiKeyId);
    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';

    // Build the XML payload for Push_PutConfirmedReservationMulti_RQ with auto-pricing initially
    const xmlPayload = `
      <Push_PutConfirmedReservationMulti_RQ>
        <Authentication>
          <UserName>${credentials.username}</UserName>
          <Password>${credentials.password}</Password>
        </Authentication>
        <Reservation>
          <StayInfos>
            <StayInfo>
              <PropertyID>${propertyId}</PropertyID>
              <DateFrom>${dateFrom}</DateFrom>
              <DateTo>${dateTo}</DateTo>
              <NumberOfGuests>${numberOfGuests}</NumberOfGuests>
              <Costs>
                <RUPrice>${clientPrice || 0}</RUPrice>
                <ClientPrice>${clientPrice || 0}</ClientPrice>
                <AlreadyPaid>${alreadyPaid || 0}</AlreadyPaid>
              </Costs>
            </StayInfo>
          </StayInfos>
          <CustomerInfo>
            <Name>${name}</Name>
            <SurName>${surname}</SurName>
            <Email>${email}</Email>
            <Phone>${phone || ''}</Phone>
            <Address>${address || ''}</Address>
            <ZipCode>${zipCode || ''}</ZipCode>
            <LanguageID>1</LanguageID>
          </CustomerInfo>
          <Comments>${JSON.stringify({ default_comments: comments || '' })}</Comments>
        </Reservation>
        <QuoteModeId>2</QuoteModeId>
      </Push_PutConfirmedReservationMulti_RQ>
    `;

    console.log(
      'Creation XML payload being sent to Rentals United:',
      xmlPayload,
    );

    const headers = {
      'Content-Type': 'application/xml',
      'Cache-control': 'no-cache',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );

      // Parse the XML response
      const parsedResponse = await parseStringPromise(response.data);
      const status =
        parsedResponse?.Push_PutConfirmedReservationMulti_RS?.Status?.[0];
      const reservationId =
        parsedResponse?.Push_PutConfirmedReservationMulti_RS
          ?.ReservationID?.[0];
      console.log(status, 'stauts');
      // Handle Status ID '1' (no availability) - try minimum stay validation
      if (status?.$.ID === '1') {
        console.log(
          'Reservation creation failed with Status ID 1 (no availability), attempting minimum stay validation...',
        );

        const retryResponse = await this.handleMinimumStayValidationForCreation(
          {
            apiKeyId,
            propertyId,
            dateFrom,
            dateTo,
            numberOfGuests,
            clientPrice,
            alreadyPaid,
            name,
            surname,
            email,
            phone,
            address,
            zipCode,
            comments,
          },
          credentials.username,
          credentials.password,
          parsedResponse,
        );

        const retryStatus =
          retryResponse?.Push_PutConfirmedReservationMulti_RS?.Status?.[0];
        console.log(retryStatus);

        if (retryResponse && retryStatus?.$.ID === '0') {
          const retryReservationId =
            retryResponse.Push_PutConfirmedReservationMulti_RS
              ?.ReservationID?.[0];
          if (retryReservationId) {
            return retryReservationId;
          }
        } else if (retryStatus?.$.ID === '34') {
          // Handle pricing error in retry - MAINTAIN FIXED PRICING ONLY
          const retryErrorMessage = retryStatus?._;
          console.log(
            'Retry reservation creation failed with Status ID 34 (pricing error):',
            retryErrorMessage,
          );

          const retryPriceMatch = retryErrorMessage.match(
            /Correct price is:(\d+\.?\d*)/,
          );
          const retrySuggestedPrice = retryPriceMatch
            ? parseFloat(retryPriceMatch[1])
            : null;

          console.log(`Retry price conflict analysis:
            - Required client price: ${clientPrice}
            - RU suggested price in retry: ${retrySuggestedPrice}
            - Difference: ${retrySuggestedPrice ? retrySuggestedPrice - clientPrice : 'N/A'}`);

          // For regular reservations, we maintain the exact price provided by the user
          // Throw an error with detailed information for manual review
          throw new Error(
            `Retry reservation pricing conflict: Rentals United suggests ${retrySuggestedPrice} but client requires ${clientPrice}. ` +
              `Please review the property pricing settings in Rentals United or adjust the client price.`,
          );
        } else if (retryStatus) {
          // If retry failed, throw the retry error instead of the original error
          throw new Error(
            `Rentals United API error after retry: ${retryStatus._}`,
          );
        }
      }

      // Handle Status ID '34' (pricing error) - MAINTAIN FIXED PRICING ONLY
      if (status?.$.ID === '34') {
        const errorMessage = status?._;
        console.log(
          'Reservation creation failed with Status ID 34 (pricing error):',
          errorMessage,
        );

        // Extract suggested price for logging purposes
        const priceMatch = errorMessage.match(/Correct price is:(\d+\.?\d*)/);
        const suggestedPrice = priceMatch ? parseFloat(priceMatch[1]) : null;

        const nightlyDifference = suggestedPrice
          ? suggestedPrice /
            ((new Date(dateTo).getTime() - new Date(dateFrom).getTime()) /
              (1000 * 60 * 60 * 24))
          : 0;
        console.log(`Price conflict analysis:
          - Required client price: ${clientPrice}
          - RU suggested price: ${suggestedPrice}
          - Difference: ${suggestedPrice ? suggestedPrice - clientPrice : 'N/A'}
          - RU suggested nightly rate: ${nightlyDifference.toFixed(2)}
          - Required nightly rate: ${(clientPrice / ((new Date(dateTo).getTime() - new Date(dateFrom).getTime()) / (1000 * 60 * 60 * 24))).toFixed(2)}`);

        // For regular reservations, we maintain the exact price provided by the user
        // Throw an error with detailed information for manual review
        throw new Error(
          `Reservation pricing conflict: Rentals United suggests ${suggestedPrice} but client requires ${clientPrice}. ` +
            `Please review the property pricing settings in Rentals United or adjust the client price.`,
        );
      }

      if (status?.$.ID !== '0') {
        throw new Error(`Rentals United API error: ${status?._}`);
      }

      if (!reservationId) {
        throw new Error('No reservation ID returned from Rentals United');
      }

      return reservationId;
    } catch (error) {
      throw new HttpException(
        `Failed to create reservation in Rentals United: ${error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /**
   * Create a new reservation (either regular or block)
   * For block reservations, only stores in local database
   * For regular reservations, integrates with Rentals United API
   */
  async getPropertyListingNames(): Promise<{
    multiUnits: Record<string, string>;
    subUnits: Record<
      string,
      Array<{ internal_name: string; unit_number?: string }>
    >;
    multiUnitsCities: Array<{
      multiunit_id: string;
      city: string;
      listing_name: string;
    }>;
  }> {
    const multiUnitSql = `
      SELECT aa.multiunit_id, ma.listing_name, aa.building, ma.city
      FROM apartment_attributes aa 
      INNER JOIN multiunit_attributes ma ON ma.multiunit_id = aa.multiunit_id 
      WHERE ma.multi_show_admin_portal = TRUE
        AND aa.show_admin_portal = TRUE
      GROUP BY aa.multiunit_id, ma.listing_name, aa.building, ma.city
      ORDER BY ma.city, aa.building, ma.listing_name
    `;

    const subUnitSql = `
      SELECT aa.multiunit_id, aa.internal_name, aa.unit_number
      FROM apartment_attributes aa
      WHERE aa.multiunit_id IS NOT NULL
      ORDER BY aa.multiunit_id, aa.unit_number
    `;

    const multiUnitCitiesSql = `
      SELECT
        multiunit_id,
        city,
        listing_name
      FROM
        reservation_history.multiunit_attributes
      WHERE
        city IS NOT NULL
        AND listing_name IS NOT NULL
    `;

    try {
      const [multiUnitRows, subUnitRows, multiUnitCitiesRows] =
        await Promise.all([
          this.dataSource.query(multiUnitSql),
          this.dataSource.query(subUnitSql),
          this.dataSource.query(multiUnitCitiesSql),
        ]);

      const multiUnits: Record<string, string> = {};
      const subUnits: Record<
        string,
        Array<{ internal_name: string; unit_number?: string }>
      > = {};

      // Process multi-unit listings with enhanced format
      for (const item of multiUnitRows) {
        if (item.listing_name && item.listing_name.trim() !== '') {
          // Format: [multiunit_id] Listing Name - Building (City)
          multiUnits[item.multiunit_id] =
            `[${item.multiunit_id}] ${item.listing_name} - ${item.building} (${item.city || 'N/A'})`;
        }
      }

      // Process sub-units grouped by multiunit_id
      for (const subUnit of subUnitRows) {
        if (!subUnits[subUnit.multiunit_id]) {
          subUnits[subUnit.multiunit_id] = [];
        }
        subUnits[subUnit.multiunit_id].push({
          internal_name: subUnit.internal_name,
        });
      }

      return {
        multiUnits,
        subUnits,
        multiUnitsCities: multiUnitCitiesRows.map((c) => ({
          multiunit_id: c.multiunit_id,
          city: c.city,
          listing_name: c.listing_name,
        })),
      };
    } catch (error) {
      throw new HttpException(
        `Failed to retrieve property listing names: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Handle minimum stay validation for reservation creation when Status ID is '1'
   */
  private async handleMinimumStayValidationForCreation(
    params: {
      apiKeyId: string;
      propertyId: string;
      dateFrom: string;
      dateTo: string;
      numberOfGuests: number;
      clientPrice?: number;
      alreadyPaid?: number;
      name: string;
      surname: string;
      email: string;
      phone?: string;
      address?: string;
      zipCode?: string;
      comments?: string;
    },
    username: string,
    password: string,
    originalResponse: any,
  ) {
    try {
      // Calculate the length of the attempted reservation
      const dateFrom = new Date(params.dateFrom);
      const dateTo = new Date(params.dateTo);
      const reservationLength = Math.ceil(
        (dateTo.getTime() - dateFrom.getTime()) / (1000 * 60 * 60 * 24),
      );

      console.log(`Reservation creation length: ${reservationLength} days`);

      // Get current calendar availability (minimum stay and available units)
      const calendarData = await this.getCalendarAvailabilityForCreation(
        params.propertyId,
        params.dateFrom,
        params.dateTo,
      );

      const currentMinStay = calendarData?.minStay;
      const availableUnits = calendarData?.availableUnits || 1; // Default to 1 if not available

      console.log(
        `Current minimum stay for creation: ${currentMinStay}, Available units: ${availableUnits}`,
      );

      // Check if minimum stay is less than the reservation length
      if (currentMinStay && currentMinStay > reservationLength) {
        console.log(
          `Minimum stay (${currentMinStay}) is greater than reservation length (${reservationLength}), updating temporarily for creation...`,
        );

        // Update minimum stay to match reservation length while preserving available units
        await this.updateMinimumStayForCreation(
          params.propertyId,
          params.dateFrom,
          params.dateTo,
          reservationLength,
          availableUnits,
          username,
          password,
        );

        // Wait for the API to process the minimum stay update
        console.log(
          'Waiting 3 seconds for Rentals United API to process minimum stay update...',
        );
        // await new Promise(resolve => setTimeout(resolve, 3000));
        await this.getCalendarAvailabilityForCreation(
          params.propertyId,
          params.dateFrom,
          params.dateTo,
        );
        // Retry the reservation creation
        const retryResponse = await this.retryReservationCreation(
          params,
          username,
          password,
        );
        console.log(
          'Retry response status:',
          retryResponse?.Push_PutConfirmedReservationMulti_RS?.Status?.[0],
        );

        // Revert minimum stay back to original value while preserving available units
        console.log(
          `Reverting minimum stay back to ${currentMinStay} for property ${params.propertyId}`,
        );
        await this.updateMinimumStayForCreation(
          params.propertyId,
          params.dateFrom,
          params.dateTo,
          currentMinStay,
          availableUnits,
          username,
          password,
        );

        return retryResponse;
      } else {
        console.log(
          `Minimum stay validation failed for creation: currentMinStay=${currentMinStay}, reservationLength=${reservationLength}`,
        );
        return originalResponse;
      }
    } catch (error) {
      console.error('Error in minimum stay validation for creation:', error);
      return originalResponse;
    }
  }

  /**
   * Get current minimum stay and available units from Rentals United API for creation
   */
  private async getCalendarAvailabilityForCreation(
    propertyId: string,
    dateFrom: string,
    dateTo: string,
  ): Promise<{ minStay: number | null; availableUnits: number | null } | null> {
    try {
      // Get Rentals United credentials
      const credentials = await this.getApiCredentials();
      if (!credentials) {
        console.error(
          'No Rentals United credentials found for property:',
          propertyId,
        );
        return null;
      }
      const decryptedPassword = await this.guestyService.getDecryptedToken(
        ApiKeyNames.RentalsUnited,
        credentials.password,
      );
      // Fetch calendar data from Rentals United
      const calendarData =
        await this.rentalsUnitedService.fetchPropertyAvailabilityCalendar({
          rentalsUnitedUsername: credentials.username,
          rentalsUnitedPassword: decryptedPassword,
          propertyId,
          dateFrom: moment(dateFrom).format('YYYY-MM-DD'),
          dateTo: moment(dateTo).format('YYYY-MM-DD'),
        });

      if (
        calendarData &&
        calendarData.calendar &&
        calendarData.calendar.length > 0
      ) {
        console.log('Rentals United calendar availability data:', calendarData);

        // Get the first day's data as reference for minimum stay and available units
        const firstDay = calendarData.calendar[0];

        return {
          minStay: firstDay.minimumStay || null,
          availableUnits: firstDay.unitsAvailable || null,
        };
      }

      return null;
    } catch (error) {
      console.error(
        'Error fetching calendar availability from Rentals United for creation:',
        error,
      );
      return null;
    }
  }

  /**
   * Update minimum stay using Rentals United API for creation
   * Also preserves the number of available units to avoid changing availability
   */
  private async updateMinimumStayForCreation(
    propertyId: string,
    dateFrom: string,
    dateTo: string,
    minStay: number,
    availableUnits: number,
    username: string,
    password: string,
  ): Promise<void> {
    try {
      const xmlPayload = `
        <Push_PutAvbUnits_RQ>
          <Authentication>
            <UserName>${username}</UserName>
            <Password>${password}</Password>
          </Authentication>
          <MuCalendar PropertyID="${propertyId}">
            <Date From="${dateFrom}" To="${dateTo}">
              <U>${availableUnits}</U>
              <MS>${minStay}</MS>
              <C>4</C>
            </Date>
          </MuCalendar>
        </Push_PutAvbUnits_RQ>
      `;

      const url = 'https://rm.rentalsunited.com/api/Handler.ashx';
      const headers = {
        'Content-Type': 'application/xml',
        'Cache-control': 'no-cache',
      };

      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );
      console.log(
        `Updated minimum stay to ${minStay} and preserved ${availableUnits} available units for property ${propertyId} during creation`,
      );
    } catch (error) {
      console.error('Error updating minimum stay for creation:', error);
      throw error;
    }
  }

  /**
   * Retry reservation creation after updating minimum stay
   * Uses auto-pricing mode and handles price corrections if needed
   */
  private async retryReservationCreation(
    params: {
      apiKeyId: string;
      propertyId: string;
      dateFrom: string;
      dateTo: string;
      numberOfGuests: number;
      clientPrice?: number;
      alreadyPaid?: number;
      name: string;
      surname: string;
      email: string;
      phone?: string;
      address?: string;
      zipCode?: string;
      comments?: string;
      changeover?: string;
    },
    username: string,
    password: string,
  ) {
    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';

    // Build the XML payload for Push_PutConfirmedReservationMulti_RQ with auto-pricing
    const xmlPayload = `
      <Push_PutConfirmedReservationMulti_RQ>
        <Authentication>
          <UserName>${username}</UserName>
          <Password>${password}</Password>
        </Authentication>
        <Reservation>
          <StayInfos>
            <StayInfo>
              <PropertyID>${params.propertyId}</PropertyID>
              <DateFrom>${params.dateFrom}</DateFrom>
              <DateTo>${params.dateTo}</DateTo>
              <NumberOfGuests>${params.numberOfGuests}</NumberOfGuests>
              <Changeover>${params.changeover || 'X'}</Changeover>
              <Costs>
                <RUPrice>${params.clientPrice || 0}</RUPrice>
                <ClientPrice>${params.clientPrice || 0}</ClientPrice>
                <AlreadyPaid>${params.alreadyPaid || 0}</AlreadyPaid>
              </Costs>
            </StayInfo>
          </StayInfos>
          <CustomerInfo>
            <Name>${params.name}</Name>
            <SurName>${params.surname}</SurName>
            <Email>${params.email}</Email>
            <Phone>${params.phone || ''}</Phone>
            <Address>${params.address || ''}</Address>
            <ZipCode>${params.zipCode || ''}</ZipCode>
          </CustomerInfo>
          <Comments>${JSON.stringify({ default_comments: params.comments || '' })}</Comments>
        </Reservation>
        <QuoteModeId>2</QuoteModeId>
      </Push_PutConfirmedReservationMulti_RQ>
    `;

    const headers = {
      'Content-Type': 'application/xml',
      'Cache-control': 'no-cache',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );

      return await parseStringPromise(response.data);
    } catch (error) {
      throw new Error(
        `Rentals United API retry error for creation: ${error.message}`,
      );
    }
  }

  /**
   * Sanitize name to remove accents and special characters that cause timeout issues with Rentals United
   */
  private sanitizeName(name: string): string {
    if (!name) return name;

    // Normalize to NFKD form to separate accents from base characters
    const nfkdForm = name.normalize('NFKD');

    // Remove combining characters (accents, etc.)
    const asciiName = nfkdForm.replace(/[\u0300-\u036f]/g, '');

    // Remove non-letter characters (e.g., emoji or symbols), keeping spaces
    const cleanName = asciiName.replace(/[^a-zA-Z\s]/g, '');

    return cleanName.trim();
  }

  /** Check if requested dates overlap any existing manual Block for the multiunit */
  private async hasOverlapWithBlocks(
    multiunitId: string,
    from: string,
    to: string,
  ): Promise<boolean> {
    const sql = `
      SELECT 1 FROM reservations r
      WHERE r.multiunit_id = ?
        AND r.reservation_status = 'Block'
        AND DATE(r.date_from) < DATE(?)
        AND DATE(r.date_to) > DATE(?)
      LIMIT 1
    `;
    const rows = await this.dataSource.query(sql, [multiunitId, to, from]);
    return rows.length > 0;
  }

  /** Check if requested dates overlap any existing reservation or block for a specific subunit (property_id) */
  private async hasOverlapWithSubunit(
    propertyId: string,
    from: string,
    to: string,
    excludeReservationId?: string,
  ): Promise<{ hasOverlap: boolean; conflictingReservations: any[] }> {
    const excludeClause = excludeReservationId
      ? 'AND r.reservation_id != ?'
      : '';
    const params = excludeReservationId
      ? [propertyId, to, from, excludeReservationId]
      : [propertyId, to, from];

    const sql = `
      SELECT 
        r.reservation_id,
        r.date_from,
        r.date_to,
        r.reservation_status,
        r.name,
        r.sur_name,
        r.multiunit_id
      FROM reservations r
      WHERE r.property_id = ?
        AND r.reservation_status IN ('active', 'Block', 'confirmed', 'Confirmed')
        AND DATE(r.date_from) < DATE(?)
        AND DATE(r.date_to) > DATE(?)
        ${excludeClause}
      ORDER BY r.date_from
    `;

    const conflictingReservations = await this.dataSource.query(sql, params);

    return {
      hasOverlap: conflictingReservations.length > 0,
      conflictingReservations,
    };
  }

  async createReservation(
    createReservationDto: CreateReservationDto,
    userEmail: string,
  ) {
    const {
      apiKeyId,
      propertyId,
      multiUnitId,
      subUnitIds,
      dateFrom,
      dateTo,
      numberOfGuests,
      clientPrice,
      alreadyPaid,
      name,
      surname,
      email,
      phone,
      address,
      zipCode,
      comments,
      isBlock,
      reservationId,
      linkedBlockIdStart,
      linkedBlockIdEnd,
      blockSubtype: subtype,
    } = createReservationDto;
    const user = await this.userModel
      .findOne({ email: userEmail })
      .select('-password');
    // Log reservation creation attempt
    const logData = {
      user,
      propertyId,
      multiUnitId,
      subUnitIds,
      dateFrom,
      dateTo,
      numberOfGuests,
      isBlock,
      guestEmail: email,
      guestName: name,
      guestSurname: surname,
    };
    let reservation_id: string;
    let reservationStatus: string;
    // Sanitize names to prevent timeout issues with special characters
    const finalName: string = this.sanitizeName(name);
    const finalSurname: string = this.sanitizeName(surname);

    if (isBlock) {
      // Validate that subUnitIds are provided for block reservations
      if (!subUnitIds || subUnitIds.length === 0) {
        throw new HttpException(
          'subUnitIds are required for block reservations',
          HttpStatus.BAD_REQUEST,
        );
      }

      reservationStatus = 'Block';
      const createdReservations = [];
      const errors = [];

      // Calculate length of stay
      const checkInDate = new Date(dateFrom);
      const checkOutDate = new Date(dateTo);
      const lengthOfStay = Math.ceil(
        (checkOutDate.getTime() - checkInDate.getTime()) /
          (1000 * 60 * 60 * 24),
      );

      // Create a block reservation for each subunit
      for (const subUnitId of subUnitIds) {
        try {
          // Check for overlapping reservations/blocks on this specific subunit
          const overlapCheck = await this.hasOverlapWithSubunit(
            subUnitId,
            dateFrom,
            dateTo,
          );

          if (overlapCheck.hasOverlap) {
            const conflictDetails = overlapCheck.conflictingReservations
              .map(
                (conflict) =>
                  `${conflict.reservation_id} (${conflict.reservation_status}): ${conflict.date_from} to ${conflict.date_to}`,
              )
              .join(', ');

            throw new HttpException(
              `Cannot create block for subunit ${subUnitId}. Overlapping reservations found: ${conflictDetails}`,
              HttpStatus.CONFLICT,
            );
          }

          let subUnitReservationId = '';
          // Generate unique reservation ID for each subunit
          if (reservationId && subUnitId) {
            subUnitReservationId = reservationId;
          } else {
            subUnitReservationId = this.generateBlockReservationId();
          }

          // Insert block reservation into database for this subunit
          // Include date_to_for_melted = date_to for GPT Pricing sync
          const insertQuery = `
            INSERT INTO reservations (
              reservation_id,
              property_id,
              multiunit_id,
              date_from,
              date_to,
              date_to_for_melted,
              number_of_guests,
              client_price,
              already_paid,
              name,
              sur_name,
              email,
              phone,
              guest_address,
              zip_code,
              reservation_status,
              comments,
              subtype,
              channel_name,
              last_mod,
              date_inquiry_created
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
          `;

          const queryParams = [
            subUnitReservationId,
            subUnitId, // Use subUnitId as property_id for block reservations
            multiUnitId || null,
            dateFrom,
            dateTo,
            dateTo, // date_to_for_melted = date_to for GPT Pricing
            numberOfGuests,
            clientPrice || null,
            alreadyPaid || null,
            finalName,
            finalSurname,
            email,
            phone || null,
            address || null,
            zipCode || null,
            reservationStatus,
            comments || null,
            subtype || null,
            'GPT Guest',
          ];

          await this.dataSource.query(insertQuery, queryParams);

          if (linkedBlockIdStart) {
            await this.dataSource.query(
              `UPDATE reservations SET linked_block_id_start = ? WHERE reservation_id = ? `,
              [subUnitReservationId, linkedBlockIdStart],
            );
          }

          if (linkedBlockIdEnd) {
            await this.dataSource.query(
              `UPDATE reservations SET linked_block_id_end = ? WHERE reservation_id = ?  `,
              [subUnitReservationId, linkedBlockIdEnd],
            );
          }

          // Create permanent reservation entry with hashed token
          const reservationIdBytes = Buffer.from(subUnitReservationId, 'utf8');
          const fullToken = crypto
            .createHash('sha1')
            .update(reservationIdBytes)
            .digest('hex');
          const token = fullToken.substring(0, 30); // Truncate to 30 characters

          const permResInsertQuery = `
            INSERT INTO perm_res (
              reservation_id,
              token,
              date_created
            ) VALUES (?, ?, NOW())
          `;

          await this.dataSource.query(permResInsertQuery, [
            subUnitReservationId,
            token,
          ]);

          createdReservations.push({
            reservationId: subUnitReservationId,
            subUnitId,
            propertyId: subUnitId,
          });

          // Prepare reservation data for webhook
          const reservation_data = {
            reservation_id: subUnitReservationId,
            property_id: subUnitId,
            multi_unit_id: multiUnitId || null,
            date_from: dateFrom,
            date_to: dateTo,
            date_to_for_melted: dateTo, // Same as date_to for GPT Pricing sync
            number_of_guests: numberOfGuests,
            client_price: clientPrice || null,
            already_paid: alreadyPaid || null,
            name: finalName,
            surname: finalSurname,
            email: email,
            phone: phone || null,
            address: address || null,
            zip_code: zipCode || null,
            reservation_status: reservationStatus,
            comments: comments || null,
            subtype: subtype || null,
            channel_name: 'GPT Guest',
            created_at: new Date(),
            updated_at: new Date(),
          };

          // Format datetime fields for webhook
          const formattedReservationData = Object.fromEntries(
            Object.entries(reservation_data).map(([k, v]) => [
              k,
              v instanceof Date
                ? v.toISOString().slice(0, 19).replace('T', ' ')
                : v,
            ]),
          );

          // Send webhook notification for block reservation
          try {
            const apiUrl = 'https://api.gptpricing.com/pms/webhook/hyatus';
            const headers = {
              accept: '*/*',
              'Content-Type': 'application/json',
            };
            const payload = {
              event: 'reservation.new',
              reservation: formattedReservationData,
              hyatusUserEmail: email,
            };

            const webhookResponse = await firstValueFrom(
              this.httpService.post(apiUrl, payload, { headers }),
            );

            console.log('Webhook response for block reservation:', {
              reservationId: subUnitReservationId,
              subUnitId,
              status: webhookResponse.status,
              data: webhookResponse.data,
            });
          } catch (webhookError) {
            console.error('Failed to send webhook for block reservation:', {
              reservationId: subUnitReservationId,
              subUnitId,
              error: webhookError.message,
            });
            // Don't throw error here as reservation was created successfully
          }

          // Log successful block reservation creation for this subunit
          await this.logReservationModification(
            subUnitReservationId,
            'block_reservation_created',
            {
              ...logData,
              reservationId: subUnitReservationId,
              subUnitId,
              reservationStatus,
              lengthOfStay,
              clientPrice,
              alreadyPaid,
            },
            comments,
            user,
          );
        } catch (error) {
          errors.push({
            subUnitId,
            error: error.message,
          });

          // Log failed block reservation creation for this subunit
          await this.logReservationModification(
            'failed_' + Date.now(),
            'block_reservation_creation_failed',
            {
              ...logData,
              subUnitId,
              error: error.message,
              timestamp: new Date().toISOString(),
            },
            comments,
            user,
          );
        }
      }

      // Check if any reservations were created successfully
      if (createdReservations.length === 0) {
        throw new HttpException(
          `Failed to create any block reservations. Errors: ${JSON.stringify(errors)}`,
          HttpStatus.BAD_REQUEST,
        );
      }

      // Return success response with all created reservations
      return {
        success: true,
        message: `Block reservations created successfully for ${createdReservations.length} out of ${subUnitIds.length} subunits`,
        data: {
          createdReservations,
          errors: errors.length > 0 ? errors : undefined,
          multiUnitId,
          dateFrom,
          dateTo,
          numberOfGuests,
          reservationStatus,
          lengthOfStay,
        },
      };
    } else {
      // Validate against existing blocks before quoting/creating
      // For regular reservations, propertyId is required
      if (!propertyId) {
        throw new HttpException(
          'propertyId is required for regular reservations',
          HttpStatus.BAD_REQUEST,
        );
      }

      // For regular reservations, only create in Rentals United API
      // Database insertion will be handled by webhook
      if (!name || !surname || !email) {
        throw new Error(
          'Name, surname, and email are required for regular reservations',
        );
      }

      if (!apiKeyId) {
        throw new Error('API Key ID is required for regular reservations');
      }

      // Client price is mandatory for regular reservations
      if (clientPrice === undefined || clientPrice === null) {
        throw new HttpException(
          'clientPrice is required for regular reservations',
          HttpStatus.BAD_REQUEST,
        );
      }

      try {
        // Check availability before creating reservation
        console.log(
          `Checking availability for property ${propertyId} from ${dateFrom} to ${dateTo}`,
        );
        const availabilityCheck = await this.getCalendarAvailabilityForCreation(
          propertyId,
          dateFrom,
          dateTo,
        );

        if (!availabilityCheck) {
          throw new HttpException(
            'Unable to check property availability. Please try again later.',
            HttpStatus.SERVICE_UNAVAILABLE,
          );
        }

        const { minStay, availableUnits } = availabilityCheck;
        const reservationLength = Math.ceil(
          (new Date(dateTo).getTime() - new Date(dateFrom).getTime()) /
            (1000 * 60 * 60 * 24),
        );

        console.log(
          `Availability check results: minStay=${minStay}, availableUnits=${availableUnits}, reservationLength=${reservationLength}`,
        );

        // Check if there are available units
        if (availableUnits !== null && availableUnits < 1) {
          throw new HttpException(
            `No units available for the selected dates (${dateFrom} to ${dateTo})`,
            HttpStatus.CONFLICT,
          );
        }

        console.log(
          'Availability check passed. Proceeding with reservation creation.',
        );

        // Create reservation in Rentals United only
        reservation_id = await this.createRentalsUnitedReservation({
          apiKeyId,
          propertyId,
          dateFrom,
          dateTo,
          numberOfGuests,
          clientPrice,
          alreadyPaid,
          name: finalName,
          surname: finalSurname,
          email,
          phone,
          address,
          zipCode,
          comments,
        });

        // Calculate length of stay for response
        const checkInDate = new Date(dateFrom);
        const checkOutDate = new Date(dateTo);
        const lengthOfStay = Math.ceil(
          (checkOutDate.getTime() - checkInDate.getTime()) /
            (1000 * 60 * 60 * 24),
        );

        // For testing purposes, also create reservation in database
        // await this.createReservationInDatabase({
        //   reservation_id,
        //   property_id: propertyId,
        //   multiunit_id: multiUnitId,
        //   date_from: dateFrom,
        //   date_to: dateTo,
        //   number_of_guests: numberOfGuests,
        //   client_price: clientPrice,
        //   already_paid: alreadyPaid,
        //   name: finalName,
        //   surname: finalSurname,
        //   email,
        //   phone,
        //   address,
        //   zip_code: zipCode,
        //   comments,
        //   reservation_status: 'active',
        //   channel_name: 'GPT Guest'
        // });

        // Log successful regular reservation creation
        await this.logReservationModification(
          reservationId,
          'regular_reservation_created',
          {
            ...logData,
            reservationId: reservationId,
            reservationStatus: 'Confirmed',
            lengthOfStay,
            clientPrice,
            alreadyPaid,
            apiKeyId,
            note: 'Created in Rentals United and database for testing',
          },
          comments,
          user,
        );

        return {
          success: true,
          reservationId: reservation_id,
          message:
            'Reservation created successfully in Rentals United. Database will be updated via webhook.',
          data: {
            reservationId: reservationId,
            propertyId,
            dateFrom,
            dateTo,
            numberOfGuests,
            reservationStatus: 'Confirmed',
            lengthOfStay,
            guestName: name,
            guestSurname: surname,
            email,
            note: 'Reservation data will be synchronized to database via webhook',
          },
        };
      } catch (error) {
        // Log failed regular reservation creation
        await this.logReservationModification(
          'failed_' + Date.now(),
          'regular_reservation_creation_failed',
          {
            ...logData,
            error: error.message,
            apiKeyId,
            timestamp: new Date().toISOString(),
          },
          comments,
          user,
        );

        throw new HttpException(
          `Failed to create reservation in Rentals United: ${error.message}`,
          HttpStatus.BAD_REQUEST,
        );
      }
    }
  }

  /**
   * Modify an existing reservation (extension, modification, or cancellation)
   */
  async modifyReservation(dto: ModifyReservationDto, userEmail: string) {
    const {
      apiKeyId,
      reservation_id,
      multiunit_id,
      date_from: new_date_from,
      date_to: new_date_to,
      number_of_guests: new_num_guests,
      type,
      cost = 0,
      comments,
      confirmation_email = false,
      waive_cancellation_fee = false,
      quote_type = 'current_rate',
    } = dto;

    try {
      // Get current reservation info
      const res = await this.getReservationInfo(reservation_id);
      const user = await this.userModel
        .findOne({ email: userEmail })
        .select('-password');

      if (!res) {
        throw new Error(`Reservation ${reservation_id} not found`);
      }

      // Check if switching units
      const switching_units = multiunit_id && multiunit_id !== res.multiunit_id;

      // Get ResApaID if not available
      if (!res.res_apa_id) {
        const ru_res = await this.getRUReservation(reservation_id, apiKeyId);
        const stay_info =
          ru_res?.Pull_GetReservationByID_RS?.Reservation?.StayInfos?.StayInfo;
        res.res_apa_id = stay_info?.ResapaID;
      }

      // Calculate length of stay changes
      const current_los = this.getDaysFrom(res.date_from, res.date_to);
      let ext_los = 0;
      let new_los = current_los;

      if (new_date_from && new_date_to) {
        new_los = this.getDaysFrom(new_date_from, new_date_to);
        ext_los = new_los - current_los;
      }

      // Validation checks
      if (res.channel_name === 'Airbnb') {
        return {
          statusCode: 400,
          body: {
            message: `${res.channel_name} channel is not supported`,
            breakdown: {},
          },
        };
      }

      if (type === 'cancellation') {
        return await this.handleCancellation(
          reservation_id,
          res,
          cost,
          confirmation_email,
          apiKeyId,
          comments,
        );
      }

      if (type === 'extension' && (cost <= 0 || ext_los <= 0)) {
        return {
          statusCode: 400,
          body: {
            message: `${ext_los} days extension or ${cost} cost is not supported - for type extension`,
            breakdown: {},
          },
        };
      }

      if (type === 'modification' && ext_los > 0) {
        return {
          statusCode: 400,
          body: {
            message: `${ext_los} days modification or ${cost} cost is not supported for type - modification`,
            breakdown: {},
          },
        };
      }

      // Handle modification/extension
      const client_price_new = res.client_price + cost;

      const response = await this.modifyStayInRentalsUnited({
        apiKeyId,
        comments,
        reservation_id,
        current: {
          property_id: res.multiunit_id,
          date_from: res.date_from,
          date_to: res.date_to,
          res_apa_id: res.res_apa_id,
        },
        modify: {
          property_id: multiunit_id || res.multiunit_id,
          date_from: new_date_from || res.date_from,
          date_to: new_date_to || res.date_to,
          client_price: client_price_new,
          number_of_guests: new_num_guests || res.number_of_guests,
        },
      });
      let statusCode = 400;
      let message = 'Unknown error';

      if (response?.Push_ModifyStay_RS?.Status?.[0]?.['_'] === 'Success') {
        statusCode = 200;
        message = 'success';
      } else {
        message =
          response?.Push_ModifyStay_RS?.Status?.[0]?.['_'] || 'API error';
      }

      const breakdown = {
        old_date_from: res.date_from,
        old_date_to: res.date_to,
        new_date_from: new_date_from || res.date_from,
        new_date_to: new_date_to || res.date_to,
        old_property_id: res.multiunit_id,
        new_property_id: multiunit_id || res.multiunit_id,
        old_client_price: res.client_price,
        new_client_price: client_price_new,
        change_in_price: cost,
        changed_los: ext_los,
        new_nightly_rate: new_los > 0 ? client_price_new / new_los : 0,
        old_nightly_rate: current_los > 0 ? res.client_price / current_los : 0,
        extension_nightly_rate: ext_los > 0 ? cost / ext_los : 0,
        status_code: statusCode,
      };
      // Log the modification
      await this.logReservationModification(
        reservation_id,
        type,
        breakdown,
        comments,
        user,
      );

      // Send confirmation email if successful and requested
      if (statusCode === 200 && confirmation_email) {
        // Update reservation data for email
        const updatedRes = {
          ...res,
          date_from: new_date_from || res.date_from,
          date_to: new_date_to || res.date_to,
          client_price: client_price_new,
        };

        const template_id = type === 'extension' ? 20 : 23;
        await this.sendTemplateEmail(updatedRes, template_id);
      }

      return {
        statusCode,
        body: {
          message,
          breakdown,
        },
      };
    } catch (error) {
      throw new HttpException(
        `Failed to modify reservation: ${error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /**
   * Handle reservation cancellation
   */
  private async handleCancellation(
    reservation_id: string,
    res: any,
    cancellation_fee: number,
    confirmation_email: boolean,
    apiKeyId?: string,
    comments?: string,
    user?,
  ) {
    try {
      const response = await this.cancelReservationInRentalsUnited(
        reservation_id,
        apiKeyId,
      );

      let statusCode = 400;
      let message = 'Unknown error';
      if (
        response?.Push_CancelReservation_RS?.Status?.[0]?.['_'] === 'Success'
      ) {
        statusCode = 200;
        message = 'success';
      } else {
        message =
          response?.Push_CancelReservation_RS?.Status?.[0]?.['_'] ||
          'Cancellation failed';
      }

      const breakdown = {
        status_code: statusCode,
        message,
        cancellation_fee: cancellation_fee,
        original_client_price: res.client_price,
      };

      // Update cancellation fee in database
      await this.updateCancellationFee(reservation_id, cancellation_fee);

      // Log the cancellation
      await this.logReservationModification(
        reservation_id,
        'reservation_cancellation',
        breakdown,
        comments,
        user,
      );
      const updatedReservation = await this.dataSource.query(
        'SELECT * FROM reservations WHERE reservation_id = ?',
        [reservation_id],
      );
      if (updatedReservation[0].linked_block_id_start) {
        await this.dataSource.query(
          `UPDATE reservations SET reservation_status = 'cancelled' WHERE reservation_id = ?`,
          [updatedReservation[0].linked_block_id_start],
        );

        await this.callHyatusSyncingWebhook(reservation_id);
      }

      if (updatedReservation[0].linked_block_id_end) {
        await this.dataSource.query(
          `UPDATE reservations SET reservation_status = 'cancelled' WHERE reservation_id = ?`,
          [updatedReservation[0].linked_block_id_end],
        );

        await this.callHyatusSyncingWebhook(reservation_id);
      }

      // Send confirmation email if successful and requested
      if (statusCode === 200 && confirmation_email) {
        const template_id = 9;
        await this.sendTemplateEmail(res, template_id);
      }

      return {
        statusCode,
        body: {
          message,
          breakdown,
        },
      };
    } catch (error) {
      throw new Error(`Cancellation failed: ${error.message}`);
    }
  }

  /**
   * Modify stay in Rentals United API
   */
  private async modifyStayInRentalsUnited(params: {
    comments: string;
    apiKeyId?: string;
    reservation_id: string;
    current: {
      property_id: string;
      date_from: string;
      date_to: string;
      res_apa_id: string;
    };
    modify: {
      property_id: string;
      date_from: string;
      date_to: string;
      client_price: number;
      number_of_guests: number;
    };
  }) {
    let username: string;
    let password: string;

    if (params.apiKeyId) {
      // Use API key credentials
      const credentials = await this.getRentalsUnitedCredentials(
        params.apiKeyId,
      );
      username = credentials.username;
      password = credentials.password;
    }

    const xmlPayload = `
      <Push_ModifyStay_RQ>
        <Authentication>
          <UserName>${username}</UserName>
          <Password>${password}</Password>
        </Authentication>
        <ReservationID>${params.reservation_id}</ReservationID>
        <Current>
          <PropertyID>${params.current.property_id}</PropertyID>
          <DateFrom>${params.current.date_from}</DateFrom>
          <DateTo>${params.current.date_to}</DateTo>
          ${params.current.res_apa_id ? `<ResApaID>${params.current.res_apa_id}</ResApaID>` : ''}
        </Current>
        <Modify>
          <PropertyID>${params.modify.property_id}</PropertyID>
          <DateFrom>${params.modify.date_from}</DateFrom>
          <DateTo>${params.modify.date_to}</DateTo>
          <ClientPrice>${params.modify.client_price}</ClientPrice>
          <NumberOfGuests>${params.modify.number_of_guests}</NumberOfGuests>
        </Modify>
        <AllowOverbooking>false</AllowOverbooking>
        <UseCurrentPrice>true</UseCurrentPrice>
        <QuoteModeId>2</QuoteModeId>
      </Push_ModifyStay_RQ>
    `;

    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';
    const headers = {
      'Content-Type': 'application/xml',
      'Cache-control': 'no-cache',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );

      return await parseStringPromise(response.data);
    } catch (error) {
      throw new Error(`Rentals United API error: ${error.message}`);
    }
  }

  /**
   * Cancel reservation in Rentals United API
   */
  private async cancelReservationInRentalsUnited(
    reservation_id: string,
    apiKeyId?: string,
  ) {
    let username: string;
    let password: string;

    if (apiKeyId) {
      // Use API key credentials
      const credentials = await this.getRentalsUnitedCredentials(apiKeyId);
      username = credentials.username;
      password = credentials.password;
    }

    const xmlPayload = `
      <Push_CancelReservation_RQ>
        <Authentication>
          <UserName>${username}</UserName>
          <Password>${password}</Password>
        </Authentication>
        <ReservationID>${reservation_id}</ReservationID>
        <CancelTypeID>2</CancelTypeID>
      </Push_CancelReservation_RQ>
    `;

    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';
    const headers = {
      'Content-Type': 'application/xml',
      'Cache-control': 'no-cache',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );

      return await parseStringPromise(response.data);
    } catch (error) {
      throw new Error(`Rentals United API error: ${error.message}`);
    }
  }

  /**
   * Get modification cost quote
   */
  async getModificationCost(
    dto: GetQuoteDto,
  ): Promise<GetQuoteResponseDto | CancellationQuoteResponseDto> {
    const {
      multiunit_id: new_property_id,
      date_from: new_checkin,
      date_to: new_checkout,
      reservation_id: res_id,
      quote_type = 'current_rate',
      cancellation_fee_option,
      custom_fee,
      percentage,
      number_of_guests = 0,
      waive_cancellation_fee = false,
      type,
    } = dto;

    const res = await this.getReservationInfo(res_id);
    if (!res) {
      throw new HttpException('Reservation not found', HttpStatus.NOT_FOUND);
    }

    const finalNumberOfGuests =
      number_of_guests === 0
        ? parseInt(res.number_of_guests)
        : number_of_guests;
    const switching_unit = res.multiunit_id !== new_property_id;

    if (type === 'cancellation') {
      return await this.calculateCancellationFeeWithRefund(
        res,
        cancellation_fee_option,
        custom_fee,
        percentage,
      );
    }

    const new_los = this.getDaysFrom(new_checkin, new_checkout);
    const pre_checkin_los = this.getDaysFrom(new_checkin, res.date_from);
    const post_checkout_los = this.getDaysFrom(res.date_to, new_checkout);
    const ext_los = post_checkout_los + pre_checkin_los;
    const old_num_guests = parseInt(res.number_of_guests);
    const number_of_guests_change = finalNumberOfGuests - old_num_guests;

    let additional_guest_cost = 0;
    if (number_of_guests_change > 0) {
      additional_guest_cost = await this.calculateAdditionalGuestCost(
        new_property_id,
        old_num_guests,
        finalNumberOfGuests,
        new_los,
      );
    }

    let message = '';
    let penalty = 0;
    let cost = 0;
    let current_quote_type = quote_type;

    if (ext_los < 0 && !switching_unit) {
      if (quote_type !== 'current_rate') {
        message += `Ignoring ${quote_type} and using current_rate because extension is negative. `;
        current_quote_type = 'current_rate';
      }
      message += '\nLength of stay is reduced, cost is negative.';
    }

    if (current_quote_type === 'current_rate') {
      const current_nightly_rate =
        res.nightly_rate_with_fee ||
        res.client_price / this.getDaysFrom(res.date_from, res.date_to);
      if (ext_los < 0) {
        const result = await this.getCancellationPolicy(
          current_nightly_rate,
          pre_checkin_los,
          post_checkout_los,
          res.date_from,
          res.date_to,
          waive_cancellation_fee,
        );
        cost = result.cost;
        penalty = result.penalty;
      } else {
        cost = current_nightly_rate * ext_los;
      }
    } else if (
      current_quote_type === 'site_rate' ||
      current_quote_type === 'market_rate'
    ) {
      if (switching_unit) {
        const new_total_cost = await this.getFspPrice(
          new_checkin,
          new_property_id,
          new_los,
          new_los,
        );
        const old_total_cost = res.nightly_rate_with_fee
          ? res.nightly_rate_with_fee *
            this.getDaysFrom(res.date_from, res.date_to)
          : res.client_price;
        cost = new_total_cost - old_total_cost;
      } else {
        let pre_checkin_cost = 0;
        let post_checkout_cost = 0;

        if (pre_checkin_los > 0) {
          pre_checkin_cost = await this.getFspPrice(
            new_checkin,
            res.multiunit_id,
            pre_checkin_los,
            new_los,
          );
        } else {
          const current_nightly_rate =
            res.nightly_rate_with_fee ||
            res.client_price / this.getDaysFrom(res.date_from, res.date_to);
          pre_checkin_cost = current_nightly_rate * pre_checkin_los;
        }

        if (post_checkout_los > 0) {
          post_checkout_cost = await this.getFspPrice(
            res.date_to,
            res.multiunit_id,
            post_checkout_los,
            new_los,
          );
        } else {
          const current_nightly_rate =
            res.nightly_rate_with_fee ||
            res.client_price / this.getDaysFrom(res.date_from, res.date_to);
          post_checkout_cost = current_nightly_rate * post_checkout_los;
        }

        cost = pre_checkin_cost + post_checkout_cost;
      }
    } else if (current_quote_type === 'custom') {
      // For custom quote type, use the cost provided in the DTO
      // This allows frontend to specify custom pricing
      if (dto.cost !== undefined) {
        cost = dto.cost;
      } else {
        // Fallback to current_rate calculation if no custom cost provided
        const current_nightly_rate =
          res.nightly_rate_with_fee ||
          res.client_price / this.getDaysFrom(res.date_from, res.date_to);
        if (ext_los < 0) {
          const result = await this.getCancellationPolicy(
            current_nightly_rate,
            pre_checkin_los,
            post_checkout_los,
            res.date_from,
            res.date_to,
            waive_cancellation_fee,
          );
          cost = result.cost;
          penalty = result.penalty;
        } else {
          cost = current_nightly_rate * ext_los;
        }
      }
    }

    let extension_nightly_rate = 0;
    if (ext_los === 0) {
      if (cost !== 0) {
        if (switching_unit) {
          message += `Stay length was not changed but the change in property caused a cost of ${cost}.`;
        } else if (pre_checkin_los !== 0 || post_checkout_los !== 0) {
          message += `Stay length was not changed but the cost was changed to ${cost}.\n`;
        }
      }
    } else if (ext_los < 0) {
      if (switching_unit) {
        extension_nightly_rate = cost / Math.abs(ext_los);
      } else {
        const current_nightly_rate =
          res.nightly_rate_with_fee ||
          res.client_price / this.getDaysFrom(res.date_from, res.date_to);
        extension_nightly_rate = -current_nightly_rate;
      }
    } else {
      extension_nightly_rate = cost / ext_los;
    }

    if (additional_guest_cost > 0) {
      message += `Additional guest cost of ${additional_guest_cost} was added.`;
      cost += additional_guest_cost;
    }

    const owed = res.client_price - (res.already_paid || 0) + cost;
    let refundable_amount = 0;
    let future_owed = 0;

    if (owed < 0) {
      refundable_amount = Math.round(Math.abs(owed) * 100) / 100;
      future_owed = 0;
      message += `Refundable amount of ${refundable_amount}.`;
    } else {
      refundable_amount = 0;
      future_owed = Math.round(owed * 100) / 100;
    }

    return {
      extension_cost: Math.round(cost * 100) / 100,
      message,
      breakdown: {
        message,
        change_cost: Math.round(cost * 100) / 100,
        additional_guest_cost: Math.round(additional_guest_cost * 100) / 100,
        change_in_guests: number_of_guests_change,
        extension_nightly_rate,
        ext_los,
        penalty: Math.round(penalty * 100) / 100,
        switching_property: switching_unit ? '1' : '0',
        original_client_price: res.client_price,
        refundable_amount,
        future_owed,
      },
    };
  }

  /**
   * Calculate days between two dates
   */
  private getDaysFrom(startDate: string, endDate: string): number {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const diffTime = end.getTime() - start.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  }

  /**
   * Get price using external pricing API for reservation CREATION
   * Uses get_price_discounted endpoint (NOT get_quote)
   */
  private async getFspPrice(
    startDate: string,
    multiunitId: string,
    los: number,
    stayLos: number,
  ): Promise<number> {
    try {
      // Calculate end date from start date and length of stay
      const endDate = new Date(startDate);
      endDate.setDate(endDate.getDate() + los);
      const endDateStr = endDate.toISOString().slice(0, 10);

      // Use get_price_discounted endpoint for creation quotes
      const price = await this.externalPricingService.getDiscountedPrice(
        multiunitId,
        startDate,
        endDateStr,
      );

      console.log(
        `External pricing API: multiunit=${multiunitId} start=${startDate} end=${endDateStr} los=${los} stay_los=${stayLos} price=${price}`,
      );

      return price;
    } catch (error) {
      console.error(
        `Failed to get external price: ${error.message}`,
        error.stack,
      );

      // Fallback to database method if external API fails
      console.warn(
        `Falling back to database pricing for multiunit ${multiunitId}`,
      );
      return this.getFspPriceFromDatabase(startDate, multiunitId, los, stayLos);
    }
  }

  /**
   * Fallback method to get FSP price from database
   */
  private async getFspPriceFromDatabase(
    startDate: string,
    multiunitId: string,
    los: number,
    stayLos: number,
  ): Promise<number> {
    try {
      // First try to get from FSP pricing melted table
      const fspQuery = `
        SELECT price FROM fspPricingMelted 
        WHERE id = ?
      `;
      const fspId = `${startDate}_${multiunitId}_${los}`;
      const fspResult = await this.dataSource.query(fspQuery, [fspId]);

      let originalPrice: number;

      if (fspResult.length === 1) {
        const price = fspResult[0].price;
        // Apply monthly discount to stay
        const oldPctOfMonth = Math.pow(los / 30, 1 / 2);
        const pctMonthlyDiscount = Math.min(oldPctOfMonth * 0.3, 0.3);
        const pctTakenOff = 1 - pctMonthlyDiscount;
        originalPrice = price / pctTakenOff;
      } else {
        // Fallback to nightly prices
        const endDate = new Date(startDate);
        endDate.setDate(endDate.getDate() + los);
        const nightlyPrices = await this.getBasePrices(
          startDate,
          endDate.toISOString().split('T')[0],
          multiunitId,
        );
        originalPrice = nightlyPrices.reduce((sum, price) => sum + price, 0);
      }

      // Apply new monthly discount based on stay length
      const newPctOfMonth = Math.pow(stayLos / 30, 1 / 2);
      const pctMonthlyDiscount = Math.min(newPctOfMonth * 0.3, 0.3);
      const pctTakenOff = 1 - pctMonthlyDiscount;
      return originalPrice * pctTakenOff;
    } catch (error) {
      console.error('Error getting FSP price from database:', error);
      throw new HttpException(
        'Failed to get pricing information from database',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Get base nightly prices
   */
  private async getBasePrices(
    startDate: string,
    endDate: string,
    multiunitId: string,
  ): Promise<number[]> {
    try {
      const query = `
        SELECT price FROM knightlyPrices 
        WHERE multiunit_id = ? AND date >= ? AND date < ?
        ORDER BY date
      `;
      const result = await this.dataSource.query(query, [
        multiunitId,
        startDate,
        endDate,
      ]);
      return result.map((row) => row.price);
    } catch (error) {
      console.error('Error getting base prices:', error);
      return [];
    }
  }

  /**
   * Calculate additional guest cost
   */
  private async calculateAdditionalGuestCost(
    propertyId: string,
    oldNumGuests: number,
    newNumGuests: number,
    newLos: number,
  ): Promise<number> {
    try {
      // This would typically call a pricing service to get guest pricing parameters
      // For now, implementing a basic calculation
      const pricingParams = await this.getPricingParams(propertyId);

      const baseGuestNumber = pricingParams.additional_guest_base || 2;
      const previousOverBase = Math.max(oldNumGuests - baseGuestNumber, 0);
      const currentOverBase = newNumGuests - baseGuestNumber;
      const newOverBase = Math.max(currentOverBase - previousOverBase, 0);

      const additionalGuestPricePerNight =
        pricingParams.additional_guest_price_per_night || 25;
      const additionalGuestPricePerStay =
        pricingParams.additional_guest_price_per_stay || 0;

      return (
        (additionalGuestPricePerNight * newLos + additionalGuestPricePerStay) *
        newOverBase
      );
    } catch (error) {
      console.error('Error calculating additional guest cost:', error);
      return 0;
    }
  }

  /**
   * Get pricing parameters for a property
   */
  private async getPricingParams(propertyId: string): Promise<any> {
    try {
      // This should call Kamrul's pricing endpoint
      // For now, returning default values
      return {
        additional_guest_base: 2,
        max_guests: 8,
        additional_guest_price_per_night: 25,
        additional_guest_price_per_stay: 0,
      };
    } catch (error) {
      console.error('Error getting pricing params:', error);
      return {
        additional_guest_base: 2,
        max_guests: 8,
        additional_guest_price_per_night: 25,
        additional_guest_price_per_stay: 0,
      };
    }
  }

  /**
   * Get cancellation policy cost and penalty
   */
  private async getCancellationPolicy(
    currentNightlyRate: number,
    preCheckinLos: number,
    postCheckoutLos: number,
    dateFrom: string,
    dateTo: string,
    waiveCancellationFee: boolean,
  ): Promise<{ cost: number; penalty: number }> {
    // Implement cancellation policy logic here
    // This is a simplified version - you may need to implement more complex logic
    const totalReduction = Math.abs(preCheckinLos + postCheckoutLos);
    let cost = -currentNightlyRate * totalReduction;
    let penalty = 0;

    if (!waiveCancellationFee) {
      // Apply cancellation penalty if applicable
      penalty = Math.abs(cost) * 0.1; // 10% penalty as example
      cost += penalty;
    }

    return { cost, penalty };
  }

  /**
   * Get reservation information from database
   */
  private async getReservationInfo(reservation_id: string) {
    const query = `
      SELECT 
        reservation_id,
        multiunit_id,
        date_from,
        date_to,
        client_price,
        channel_name,
        res_apa_id,
        number_of_guests,
        nightly_rate_with_fee,
        already_paid
      FROM reservations 
      WHERE reservation_id = ?
    `;

    const result = await this.dataSource.query(query, [reservation_id]);
    return result[0] || null;
  }

  /**
   * Get Rentals United reservation details
   */
  private async getRUReservation(reservation_id: string, apiKeyId?: string) {
    let username: string;
    let password: string;

    if (apiKeyId) {
      // Use API key credentials
      const credentials = await this.getRentalsUnitedCredentials(apiKeyId);
      username = credentials.username;
      password = credentials.password;
    }

    const xmlPayload = `
      <Pull_GetReservationByID_RQ>
        <Authentication>
          <UserName>${username}</UserName>
          <Password>${password}</Password>
        </Authentication>
        <ReservationID>${reservation_id}</ReservationID>
      </Pull_GetReservationByID_RQ>
    `;

    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';
    const headers = {
      'Content-Type': 'application/xml',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );

      // Check for errors like in Python code
      if (
        response.status !== 200 ||
        !response.data.includes('Success</Status>')
      ) {
        console.error('RU API status not 200:', {
          status: response.status,
          data: response.data,
          request: xmlPayload,
        });
        throw new Error(`RU API returned status ${response.status}`);
      }

      const parsedResponse = await parseStringPromise(response.data);

      // Check for API errors in response
      if (parsedResponse.error) {
        console.error('RU API error response:', {
          error: parsedResponse.error,
          request: xmlPayload,
        });
        throw new Error('RU API returned error response');
      }

      // Add rate limiting like Python code
      await new Promise((resolve) => setTimeout(resolve, 1000));

      return parsedResponse;
    } catch (error) {
      console.error('Failed to get RU reservation:', {
        reservation_id,
        error: error.message,
        request: xmlPayload,
      });
      throw new Error(`Failed to get RU reservation: ${error.message}`);
    }
  }

  /**
   * Calculate days between two dates
   */
  // Using the implementation from line 1797
  // private getDaysFrom(dateFrom: string, dateTo: string): number {
  //   const from = new Date(dateFrom);
  //   const to = new Date(dateTo);
  //   return Math.ceil((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
  // }

  /**
   * Update cancellation fee in database
   */
  private async updateCancellationFee(
    reservation_id: string,
    cancellation_fee: number,
  ) {
    const query = `
      UPDATE reservations 
      SET cancellation_fee_manual = ? 
      WHERE reservation_id = ?
    `;

    await this.dataSource.query(query, [cancellation_fee, reservation_id]);
  }

  /**
   * Process cancellation request with enhanced fee calculation
   */
  async processCancellationRequest(
    dto: CancellationRequestDto,
    userEmail: string,
  ) {
    const {
      reservation_id,
      cancellation_fee_option,
      custom_fee,
      percentage,
      confirmation_email = false,
      comments,
      apiKeyId,
    } = dto;

    try {
      // Get current reservation info
      const res = await this.getReservationInfo(reservation_id);
      const user = await this.userModel
        .findOne({ email: userEmail })
        .select('-password');

      if (!res) {
        throw new Error(`Reservation ${reservation_id} not found`);
      }

      let cancellationFee = 0;

      // Calculate cancellation fee based on option
      switch (cancellation_fee_option) {
        case 'Full refund':
          cancellationFee = 0;
          break;
        case 'Custom':
          if (custom_fee === undefined) {
            throw new Error(
              'Custom fee amount is required when using custom option',
            );
          }
          cancellationFee = custom_fee;
          break;
        case 'Percentage':
          if (percentage === undefined) {
            throw new Error(
              'Percentage is required when using percentage option',
            );
          }
          cancellationFee = (percentage / 100) * res.client_price;
          break;
        case '50% cancellation fee':
          cancellationFee = 0.5 * res.client_price;
          break;
        case 'Default policy':
        default:
          // Use default policy calculation
          const quote = await this.calculateCancellationFeeWithRefund(
            res,
            'DEFAULT_POLICY',
          );
          cancellationFee = quote.cancellation_fee;
          break;
      }

      // Apply global maximum cap if not custom fee
      if (cancellation_fee_option !== 'Custom') {
        const lengthOfStay = this.getDaysFrom(res.date_from, res.date_to);
        const nightlyRate =
          res.nightly_rate_with_fee || res.client_price / lengthOfStay;
        const maxFeeCap = 7 * nightlyRate;
        cancellationFee = Math.min(cancellationFee, maxFeeCap);
      }

      // Process the cancellation
      const result = await this.handleCancellation(
        reservation_id,
        res,
        cancellationFee,
        confirmation_email,
        apiKeyId,
        comments,
        user,
      );

      // Calculate refund amount for response
      const refundAmount = Math.max(
        0,
        (res.already_paid || 0) - cancellationFee,
      );

      return {
        ...result,
        body: {
          ...result.body,
          cancellation_fee: Math.round(cancellationFee * 100) / 100,
          refund_amount: Math.round(refundAmount * 100) / 100,
        },
      };
    } catch (error) {
      throw new Error(`Cancellation processing failed: ${error.message}`);
    }
  }

  /**
   * Calculate cancellation fee with refund according to business rules
   */
  private async calculateCancellationFeeWithRefund(
    res: any,
    cancellation_fee_option?: string,
    custom_fee?: number,
    percentage?: number,
  ): Promise<CancellationQuoteResponseDto> {
    const today = new Date();
    const checkInDate = new Date(res.date_from);
    const daysBeforeCheckIn = Math.ceil(
      (checkInDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
    );

    const clientPrice = res.client_price || 0;
    const alreadyPaid = res.already_paid || 0;
    const lengthOfStay = this.getDaysFrom(res.date_from, res.date_to);
    const nightlyRate =
      res.nightly_rate_with_fee ||
      (lengthOfStay > 0 ? clientPrice / lengthOfStay : 0);

    let fee = 0;
    let policyApplied = '';
    let calculatedFeeBeforeCap = 0;

    switch (cancellation_fee_option) {
      case 'CUSTOM':
        calculatedFeeBeforeCap = custom_fee || 0;
        policyApplied = `Custom fee: $${custom_fee || 0}`;
        break;
      case 'PERCENTAGE':
        calculatedFeeBeforeCap = ((percentage || 0) / 100) * clientPrice;
        policyApplied = `${percentage || 0}% cancellation fee`;
        break;
      case 'HALF':
        calculatedFeeBeforeCap = 0.5 * clientPrice;
        policyApplied = '50% cancellation fee';
        break;
      case 'FULL':
        calculatedFeeBeforeCap = 0;
        policyApplied = 'Full refund (0% cancellation fee)';
        break;
      case 'DEFAULT_POLICY':
      default:
        // Default policy based on days before check-in
        if (daysBeforeCheckIn > 30) {
          calculatedFeeBeforeCap = 0;
          policyApplied = 'More than 30 days: 0% fee';
        } else if (daysBeforeCheckIn >= 7) {
          calculatedFeeBeforeCap = 0.5 * clientPrice;
          policyApplied = '30-7 days: 50% fee';
        } else {
          calculatedFeeBeforeCap = clientPrice;
          policyApplied = 'Less than 7 days: 100% fee';
        }
    }

    // Apply global maximum: min(calculated_fee, 7 * nightly_rate) - except for custom fees
    const maxFeeCap = 7 * nightlyRate;
    if (cancellation_fee_option === 'CUSTOM') {
      fee = calculatedFeeBeforeCap;
    } else {
      fee = Math.min(calculatedFeeBeforeCap, maxFeeCap);
    }

    // Calculate refund amount (display only)
    const refundAmount = Math.max(0, alreadyPaid - fee);

    return {
      cancellation_fee: Math.round(fee * 100) / 100,
      refund_amount: Math.round(refundAmount * 100) / 100,
      message: `Cancellation fee calculated using ${policyApplied}. Refund: ${Math.round(refundAmount * 100) / 100}`,
      breakdown: {
        original_reservation_total: Math.round(clientPrice * 100) / 100,
        already_paid: Math.round(alreadyPaid * 100) / 100,
        days_before_checkin: daysBeforeCheckIn,
        cancellation_policy_applied: policyApplied,
        calculated_fee_before_cap:
          Math.round(calculatedFeeBeforeCap * 100) / 100,
        nightly_rate: Math.round(nightlyRate * 100) / 100,
        max_fee_cap: Math.round(maxFeeCap * 100) / 100,
        final_cancellation_fee: Math.round(fee * 100) / 100,
        refund_amount: Math.round(refundAmount * 100) / 100,
      },
    };
  }

  /**
   * Log reservation modification
   */
  private async logReservationModification(
    reservation_id: string,
    log_type: string,
    data: any,
    comments?: string,
    user?,
  ) {
    try {
      await this.dataSource.query(
        `INSERT INTO logs (key_type, \`key\`, log_type, data, date) VALUES (?, ?, ?, ?, ?)`,
        [
          'reservation',
          reservation_id,
          log_type,
          JSON.stringify({ ...data, user, default_comments: comments }),
          new Date(),
        ],
      );
    } catch (error) {
      console.error('Failed to log reservation modification:', error);
    }
  }

  /**
   * Send template email
   * TypeScript equivalent of Python send_template_email function
   */
  async sendTemplateEmail(
    guestInfo: any,
    templateId: number,
    emailOverride: string | false = false,
  ) {
    try {
      // Query to get message template
      const query = `
        SELECT message, subject FROM message_template 
        WHERE message_template.id = ?
      `;

      const results = await this.dataSource.query(query, [templateId]);

      if (results.length === 1) {
        const result = results[0];
        const subject = result.subject;

        // Handle email override
        if (emailOverride) {
          guestInfo.email = emailOverride;
        }

        // Filter out datetime objects from guest_info (equivalent to Python datetime filter)
        const filteredGuestInfo = Object.fromEntries(
          Object.entries(guestInfo).filter(
            ([key, value]) => !(value instanceof Date),
          ),
        );

        // Prepare payload for API call
        const payload = {
          comment: result.message,
          ticket_subject: subject,
          publicity: false, // Set to false for testing as requested
          reservation: filteredGuestInfo,
          email_override: emailOverride,
          ticket_status: 'solved',
        };
        // Make HTTP POST request to the API endpoint
        const apiUrl =
          'https://fqpf4b97ni.execute-api.us-east-1.amazonaws.com/dev/zendesk/create-zendesk-ticket-on-behalf';

        const headers = {
          'x-api-key': process.env.AWS_ZENDESK_TICKET_CREATE_TOKEN,
          'Content-Type': 'application/json',
        };

        const response = await firstValueFrom(
          this.httpService.post(apiUrl, payload, { headers }),
        );

        return response.data;
      } else {
        throw new Error(`Template with ID ${templateId} not found`);
      }
    } catch (error) {
      console.error('Error sending template email:', error.data);
      throw error;
    }
  }

  /**
   * Manage block reservation - update or delete
   */
  async manageBlockReservation(
    dto: ManageBlockReservationDto,
    userEmail: string,
  ) {
    const { reservationId, action, dateFrom, dateTo } = dto;
    const user = await this.userModel.findOne({ email: userEmail });
    try {
      // Validate that the reservation exists and is a block reservation
      const existingReservation = await this.dataSource.query(
        'SELECT * FROM reservations WHERE reservation_id = ? AND reservation_id LIKE "BLK%"',
        [reservationId],
      );

      if (!existingReservation || existingReservation.length === 0) {
        throw new HttpException(
          'Block reservation not found',
          HttpStatus.NOT_FOUND,
        );
      }

      const reservation = existingReservation[0];

      if (action === 'delete') {
        // Delete the block reservation
        await this.dataSource.query(
          `UPDATE reservations set reservation_status = 'cancelled', last_mod = NOW() WHERE reservation_id = ?`,
          [reservationId],
        );

        //call syncing webhook
        await this.callHyatusSyncingWebhook(reservationId);

        // Log the deletion
        await this.logReservationModification(
          reservationId,
          'block_reservation_deleted',
          {
            reservationId,
            action: 'delete',
            deletedAt: new Date().toISOString(),
          },
          '',
          user,
        );

        return {
          success: true,
          message: 'Block reservation deleted successfully',
          reservationId,
          action: 'delete',
        };
      } else if (action === 'update') {
        // Validate that dates are provided for update
        if (!dateFrom || !dateTo) {
          throw new HttpException(
            'dateFrom and dateTo are required for update action',
            HttpStatus.BAD_REQUEST,
          );
        }

        // Check for overlapping reservations/blocks on this specific subunit (excluding current reservation)
        const overlapCheck = await this.hasOverlapWithSubunit(
          reservation.property_id,
          dateFrom,
          dateTo,
          reservationId,
        );

        if (overlapCheck.hasOverlap) {
          const conflictDetails = overlapCheck.conflictingReservations
            .map(
              (conflict) =>
                `${conflict.reservation_id} (${conflict.reservation_status}): ${conflict.date_from} to ${conflict.date_to}`,
            )
            .join(', ');

          throw new HttpException(
            `Cannot update block ${reservationId} for subunit ${reservation.property_id}. Overlapping reservations found: ${conflictDetails}`,
            HttpStatus.CONFLICT,
          );
        }

        // Update the block reservation dates (length_of_stay is a generated column)
        // Also update date_to_for_melted = date_to for GPT Pricing sync
        await this.dataSource.query(
          'UPDATE reservations SET date_from = ?, date_to = ?, date_to_for_melted = ?, last_mod = NOW() WHERE reservation_id = ?',
          [dateFrom, dateTo, dateTo, reservationId],
        );

        //call syncing webhook
        await this.callHyatusSyncingWebhook(reservationId);

        // Log the update
        await this.logReservationModification(
          reservationId,
          'block_reservation_updated',
          {
            reservationId,
            action: 'update',
            oldDateFrom: reservation.date_from,
            oldDateTo: reservation.date_to,
            newDateFrom: dateFrom,
            newDateTo: dateTo,
            updatedAt: new Date().toISOString(),
          },
          '',
          user,
        );

        return {
          success: true,
          message: 'Block reservation updated successfully',
          reservationId,
          action: 'update',
          dateFrom,
          dateTo,
        };
      } else {
        throw new HttpException(
          'Invalid action. Must be either "update" or "delete"',
          HttpStatus.BAD_REQUEST,
        );
      }
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      console.error('Error managing block reservation:', error);
      throw new HttpException(
        'Internal server error while managing block reservation',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async findLinkableBlocks(dto: FindLinkableBlocksDto) {
    const { linkType, multiUnitId, resDateFrom, resDateTo } = dto;

    let dateCondition: string;
    let dateValue: string;

    if (linkType === 'start') {
      dateCondition = `DATE(r.date_to) = ?`;
      dateValue = resDateFrom;
    } else {
      dateCondition = `DATE(r.date_from) = ?`;
      dateValue = resDateTo;
    }

    const sql = `
      SELECT 
        r.reservation_id,
        r.date_from AS dateFrom,
        r.date_to AS dateTo,
        r.subtype AS blockSubtype
      FROM reservations r
      WHERE  r.multiunit_id = ?
        AND ${dateCondition}
        AND r.reservation_id NOT LIKE 'BLK%'
        AND reservation_status = 'active'
      ORDER BY r.date_from DESC
    `;

    const results = await this.dataSource.query(sql, [multiUnitId, dateValue]);
    return results;
  }

  async callHyatusSyncingWebhook(reservationId: string) {
    const updatedReservation = await this.dataSource.query(
      'SELECT * FROM reservations WHERE reservation_id = ?',
      [reservationId],
    );

    const reservationData = updatedReservation[0];

    // Format reservation data for webhook
    const formattedReservationData = Object.fromEntries(
      Object.entries(reservationData).map(([k, v]) => [
        k,
        v instanceof Date ? v.toISOString().slice(0, 19).replace('T', ' ') : v,
      ]),
    );

    // Send webhook notification for block reservation update
    try {
      const apiUrl = 'https://api.gptpricing.com/pms/webhook/hyatus';
      const headers = {
        accept: '*/*',
        'Content-Type': 'application/json',
      };
      const payload = {
        event: 'reservation.updated',
        reservation: formattedReservationData,
        hyatusUserEmail: reservationData.email,
      };

      const webhookResponse = await firstValueFrom(
        this.httpService.post(apiUrl, payload, { headers }),
      );

      console.log('Webhook response for block reservation update:', {
        reservationId,
        status: webhookResponse.status,
        data: webhookResponse.data,
      });
    } catch (webhookError) {
      console.error('Failed to send webhook for block reservation update:', {
        reservationId,
        error: webhookError.message,
      });
      // Don't throw error here as reservation was updated successfully
    }
  }

  async getAutoAssignerSubunit(payload: any, userEmail?: string) {
    try {
      const response = await firstValueFrom(
        this.httpService.post(
          'https://x5hkbcoi49.execute-api.us-east-1.amazonaws.com/dev/manage/rerun-unit-assigner',
          payload,
          { headers: { 'Content-Type': 'application/json' }, timeout: 60000 },
        ),
      );

      const body = response.data;
      let result: any;

      if ((body.success && body.property_id) || !payload.multiunit_id) {
        result = {
          success: true,
          propertyId: body.property_id,
          reservationId: body.reservation_id,
        };
      } else if (payload.multiunit_id) {
        result = {
          success: true,
          changed_reservations: body.changed_reservations,
        };
      } else {
        throw new Error('Auto-assigner did not return a property ID.');
      }

      // Log the multiunit assigner operation
      try {
        await this.dataSource.query(
          `INSERT INTO logs (key_type, \`key\`, log_type, data, date) VALUES (?, ?, ?, ?, ?)`,
          [
            'multiunit_assigner',
            payload.multiunit_id || payload.reservation_id || 'unknown',
            'rerun_multiunit_assigner',
            JSON.stringify({
              payload,
              result,
              triggered_by: userEmail || 'system',
              timestamp: new Date().toISOString(),
            }),
            new Date(),
          ],
        );
      } catch (logError) {
        console.error('Failed to log multiunit assigner operation:', logError);
      }

      return result;
    } catch (err) {
      // Log the failed operation
      try {
        await this.dataSource.query(
          `INSERT INTO logs (key_type, \`key\`, log_type, data, date) VALUES (?, ?, ?, ?, ?)`,
          [
            'multiunit_assigner',
            payload.multiunit_id || payload.reservation_id || 'unknown',
            'rerun_multiunit_assigner_failed',
            JSON.stringify({
              payload,
              error: err.message,
              triggered_by: userEmail || 'system',
              timestamp: new Date().toISOString(),
            }),
            new Date(),
          ],
        );
      } catch (logError) {
        console.error('Failed to log multiunit assigner error:', logError);
      }

      throw new HttpException(
        `Failed to get auto-assigned subunit: ${err.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private async getCalamariWorkSchedules(): Promise<any[]> {
    try {
      if (
        !keys.calamariTenantName ||
        !keys.calamariUsername ||
        !keys.calamariPassword
      ) {
        return [];
      }

      const base = `https://${keys.calamariTenantName}.calamari.io/api`;
      const resp = await firstValueFrom(
        this.httpService.post(
          `${base}/working-week/v1/all`,
          {},
          {
            auth: {
              username: keys.calamariUsername,
              password: keys.calamariPassword,
            },
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      );

      return resp.data || [];
    } catch (error) {
      console.error('Error fetching Calamari work schedules:', error);
      return [];
    }
  }

  private isUserOnlineOutsideScheduleFromTodaysSchedule(
    userStatus: string,
    todaysSchedule: any,
    currentTime: Date = new Date(),
  ): boolean {
    try {
      // If user is not online (started/break), they can't be outside schedule
      if (!['started', 'break'].includes(userStatus?.toLowerCase())) {
        return false;
      }

      if (!todaysSchedule) {
        return false; // No schedule to compare against
      }
      if (!todaysSchedule.isWorkingDay) {
        return true; // User is online on a non-working day
      }

      if (!todaysSchedule.startTime || !todaysSchedule.finishTime) {
        return false; // No specific time constraints
      }

      // Parse current time
      const currentHour = currentTime.getHours();
      const currentMinute = currentTime.getMinutes();
      const currentTimeMinutes = currentHour * 60 + currentMinute;

      // Parse start time (assuming format like "09:00:00.000" or "09:00")
      const startTimeParts = todaysSchedule.startTime.split(':').map(Number);
      const startTimeMinutes = startTimeParts[0] * 60 + startTimeParts[1];

      // Parse finish time (assuming format like "17:00:00.000" or "17:00")
      const finishTimeParts = todaysSchedule.finishTime.split(':').map(Number);
      const finishTimeMinutes = finishTimeParts[0] * 60 + finishTimeParts[1];

      // Check if current time is outside working hours
      return (
        currentTimeMinutes < startTimeMinutes ||
        currentTimeMinutes > finishTimeMinutes
      );
    } catch (error) {
      console.error(
        'Error checking schedule alignment from todays schedule:',
        error,
      );
      return false;
    }
  }

  private getTodaysScheduleInfo(
    workSchedule: any,
    currentTime: Date = new Date(),
  ): any {
    try {
      if (!workSchedule?.workingDays) {
        return null;
      }

      const currentDay = currentTime
        .toLocaleDateString('en-US', { weekday: 'long' })
        .toLowerCase();
      const todaysSchedule = workSchedule.workingDays.find(
        (day: any) => day.name?.toLowerCase() === currentDay,
      );

      if (!todaysSchedule) {
        return null;
      }

      return {
        isWorkingDay: todaysSchedule.isWorking || false,
        startTime: todaysSchedule.startTime,
        finishTime: todaysSchedule.finishTime,
        duration: todaysSchedule.duration,
      };
    } catch (error) {
      console.error("Error getting today's schedule info:", error);
      return null;
    }
  }

  async getOnlineCustomerService(): Promise<{
    teams: Array<{
      teamName: string;
      agents: Array<{
        person: { firstName: string; lastName: string; email: string };
        status: string;
        calamariStatus: string;
        zendeskStatus: 'online' | 'offline' | 'unknown';
        slackProfileId?: string;
        slackUrl?: string;
        workSchedule?: {
          scheduleName: string;
          workingDays: Array<{
            dayName: string;
            isWorkingDay: boolean;
            startTime?: string;
            finishTime?: string;
            duration?: number;
          }>;
          todaysSchedule?: {
            dayName?: string;
            isWorkingDay: boolean;
            startTime?: string;
            finishTime?: string;
            duration?: number;
          };
          isOnlineOutsideSchedule?: boolean;
        };
      }>;
    }>;
    htmlContent: string;
  }> {
    try {
      // Execute all API calls in parallel for better performance
      console.log('Starting parallel API calls...');
      const startTime = Date.now();

      const [calamariAgents, dbUsers, zendeskOnlineAgents] = await Promise.all([
        Promise.race([
          this.getCalamariAgentsByStatus(['started', 'break']),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Calamari API timeout')), 3000),
          ),
        ]).catch((error) => {
          console.warn(
            'Calamari agents API failed/timeout, continuing with empty data:',
            error.message,
          );
          return [];
        }),
        Promise.race([
          this.getUsersWithSlackProfiles(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('DB users timeout')), 2000),
          ),
        ]).catch((error) => {
          console.warn(
            'Slack profile lookup failed/timeout, continuing with empty data:',
            error.message,
          );
          return [];
        }),
        Promise.race([
          this.getZendeskOnlineAgents(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Zendesk API timeout')), 3000),
          ),
        ]).catch((error) => {
          console.warn(
            'Zendesk API failed/timeout, continuing with empty data:',
            error.message,
          );
          return [];
        }),
      ]);

      const apiCallsTime = Date.now() - startTime;

      // Ensure arrays are properly typed
      const calamariAgentsList = Array.isArray(calamariAgents)
        ? calamariAgents
        : [];
      const dbUsersList = Array.isArray(dbUsers) ? dbUsers : [];
      const zendeskOnlineAgentsList = Array.isArray(zendeskOnlineAgents)
        ? zendeskOnlineAgents
        : [];

      console.log(
        `Parallel API calls completed in ${apiCallsTime}ms (Calamari: ${calamariAgentsList.length}, Zendesk: ${zendeskOnlineAgentsList.length}, DB Users: ${dbUsersList.length})`,
      );

      // Create lookup maps for O(1) performance instead of O(n) array.find()
      const dbUsersMap = new Map<string, any>();
      dbUsersList.forEach((user) =>
        dbUsersMap.set(user.email.toLowerCase(), user),
      );

      const zendeskAgentsMap = new Map<string, any>();
      zendeskOnlineAgentsList.forEach((agent) =>
        zendeskAgentsMap.set(agent.email?.toLowerCase(), agent),
      );

      // 5. Merge data and group by teams
      const teamsMap = new Map<string, any[]>();
      const processedEmails = new Set<string>();

      // First, process all Calamari agents (online in Calamari)
      for (const calamariAgent of calamariAgentsList) {
        const email = calamariAgent?.email;
        if (!email) continue;

        processedEmails.add(email.toLowerCase());

        // Use map lookups for O(1) performance
        const dbUser = dbUsersMap.get(email.toLowerCase());
        const zendeskAgent = zendeskAgentsMap.get(email.toLowerCase());
        const zendeskStatus = zendeskAgent ? 'online' : 'offline';

        // Skip work schedule fetching for performance - can be loaded separately if needed
        const workScheduleInfo = null;

        // Get team name
        const teamName =
          this.getTeamNameFromCalamariAgent(calamariAgent) || 'Unknown Team';
        if (!teamsMap.has(teamName)) {
          teamsMap.set(teamName, []);
        }

        const agent = {
          person: {
            firstName: calamariAgent?.firstName || 'Unknown',
            lastName: calamariAgent?.lastName || '',
            email: email,
          },
          status: calamariAgent.status || 'unknown',
          calamariStatus: calamariAgent.status || 'unknown',
          zendeskStatus: zendeskStatus as 'online' | 'offline' | 'unknown',
          slackProfileId: dbUser?.slack_profile_id,
          slackUrl: dbUser?.slack_profile_id
            ? `https://hyatus.slack.com/team/${dbUser.slack_profile_id}`
            : undefined,
          workSchedule: workScheduleInfo,
        };

        teamsMap.get(teamName)!.push(agent);
      }

      // Second, process Zendesk-only agents (online in Zendesk but not in Calamari)
      for (const zendeskAgent of zendeskOnlineAgentsList) {
        const email = zendeskAgent?.email;
        if (!email || processedEmails.has(email.toLowerCase())) continue;
        // Use map lookup for O(1) performance
        const dbUser = dbUsersMap.get(email.toLowerCase());

        // Skip if this user is not in our CS database (not a CS team member)
        if (!dbUser) continue;

        processedEmails.add(email.toLowerCase());

        // For Zendesk-only users, use a default team name or try to get from DB
        const teamName = 'Customer Service'; // Default since they're in our CS database

        if (!teamsMap.has(teamName)) {
          teamsMap.set(teamName, []);
        }

        // Skip work schedule fetching for performance - can be loaded separately if needed
        const workScheduleInfo = null;

        const agent = {
          person: {
            firstName: zendeskAgent.name?.split(' ')[0] || 'Unknown',
            lastName: zendeskAgent.name?.split(' ').slice(1).join(' ') || '',
            email: email,
          },
          status: 'offline', // Not online in Calamari
          calamariStatus: 'offline',
          zendeskStatus: 'online' as 'online' | 'offline' | 'unknown',
          slackProfileId: dbUser?.slack_profile_id,
          slackUrl: dbUser?.slack_profile_id
            ? `https://hyatus.slack.com/team/${dbUser.slack_profile_id}`
            : undefined,
          workSchedule: workScheduleInfo,
        };

        teamsMap.get(teamName)!.push(agent);
      }

      // Convert map to array
      const teams = Array.from(teamsMap.entries()).map(
        ([teamName, agents]) => ({
          teamName,
          agents,
        }),
      );

      const processingTime = Date.now() - startTime;
      console.log(
        `Data processing completed in ${processingTime - apiCallsTime}ms (Total: ${processingTime}ms)`,
      );

      // Generate enhanced HTML content
      let htmlContent = '<div class="teams-container">';
      teams.forEach((team) => {
        htmlContent += `<div class="team-section">`;
        htmlContent += `<h4 class="team-name">${team.teamName}</h4>`;
        htmlContent += `<div class="row">`;

        team.agents.forEach((agent: any) => {
          const calamariColor =
            agent.calamariStatus === 'started' ? 'green' : 'orange';
          const zendeskColor =
            agent.zendeskStatus === 'online' ? 'green' : 'red';

          const calamariIndicator = `<span style="width:12px;height:12px;border-radius:50%;display:inline-block;margin-right:8px;background:${calamariColor};" title="Calamari: ${agent.calamariStatus}"></span>`;
          const zendeskIndicator = `<span style="width:12px;height:12px;border-radius:50%;display:inline-block;margin-right:8px;background:${zendeskColor};" title="Zendesk: ${agent.zendeskStatus}"></span>`;

          const slackLink = agent.slackUrl
            ? `<a href="${agent.slackUrl}" target="_blank" style="text-decoration:none;">`
            : '';
          const slackLinkClose = agent.slackUrl ? '</a>' : '';

          const name = `${calamariIndicator}${zendeskIndicator}${slackLink}<span>${agent.person.firstName} ${agent.person.lastName}</span>${slackLinkClose}`;
          htmlContent += `<div class="col-lg-3 col-6" style="margin-bottom:10px;">${name}</div>`;
        });

        htmlContent += `</div></div>`;
      });
      htmlContent += '</div>';

      return {
        teams,
        htmlContent,
      };
    } catch (error) {
      throw new HttpException(
        `Failed to get online customer service: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  private async getCalamariAgentsByStatus(statuses: string[]): Promise<any[]> {
    const agents: any[] = [];

    if (
      keys.calamariTenantName &&
      keys.calamariUsername &&
      keys.calamariPassword
    ) {
      try {
        // Use Calamari Shift Status endpoint to get real-time statuses for all people
        // POST https://{tenant}.calamari.io/api/clockin/shift/status/v1/get-current-for-all
        const base = `https://${keys.calamariTenantName}.calamari.io/api`;
        const resp = await firstValueFrom(
          this.httpService.post(
            `${base}/clockin/shift/status/v1/get-current-for-all`,
            {},
            {
              auth: {
                username: keys.calamariUsername,
                password: keys.calamariPassword,
              },
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        );

        const statusEntries: Array<any> = resp.data || [];
        const allowedStatuses = new Set(statuses.map((s) => s.toLowerCase()));

        // Collect emails we care about
        const candidateEntries = statusEntries.filter((entry: any) => {
          const rawStatus: string | undefined =
            entry?.status || entry?.Status || entry?.currentStatus;
          const normalizedStatus = (rawStatus || '')
            .toString()
            .trim()
            .toLowerCase();
          return normalizedStatus && allowedStatuses.has(normalizedStatus);
        });

        const emailSet = new Set<string>();
        candidateEntries.forEach((entry: any) => {
          const person = entry?.person || {};
          const email = (person?.email || person?.mail || '')
            .toString()
            .trim()
            .toLowerCase();
          if (email) emailSet.add(email);
        });

        // Fetch employees list to enrich with team info
        const emailToEmployee: Record<string, any> = {};
        try {
          let page = 0;
          while (true) {
            const empResp = await firstValueFrom(
              this.httpService.post(
                `${base}/employees/v1/list`,
                { page },
                {
                  auth: {
                    username: keys.calamariUsername,
                    password: keys.calamariPassword,
                  },
                  headers: { 'Content-Type': 'application/json' },
                },
              ),
            );
            const employeesBatch = empResp.data?.employees || [];
            employeesBatch.forEach((emp: any) => {
              const empEmail = (emp?.email || '')
                .toString()
                .trim()
                .toLowerCase();
              if (empEmail && emailSet.has(empEmail)) {
                emailToEmployee[empEmail] = emp;
              }
            });
            const totalPages =
              empResp.data?.totalPages ??
              (employeesBatch.length === 0 ? page : page + 1);
            page += 1;
            if (page >= totalPages) break;
            // Early exit if we have mapped all emails
            if (Object.keys(emailToEmployee).length === emailSet.size) break;
          }
        } catch (e) {
          console.log(
            'Warning: failed to enrich Calamari shift statuses with employee teams:',
            e?.message,
          );
        }

        // Build final agents enriched with team data if available
        for (const entry of candidateEntries) {
          const rawStatus: string | undefined =
            entry?.status || entry?.Status || entry?.currentStatus;
          const normalizedStatus = (rawStatus || '')
            .toString()
            .trim()
            .toLowerCase();
          const person = entry?.person || {};
          const email = (person?.email || person?.mail || '')
            .toString()
            .trim()
            .toLowerCase();
          const employee = email ? emailToEmployee[email] : null;

          const agent: any = {
            email: email || null,
            firstName:
              person?.firstName || person?.name || employee?.firstName || '',
            lastName: person?.lastName || employee?.lastName || '',
            status: normalizedStatus,
          };
          if (employee) {
            if (Array.isArray(employee.teams)) agent.teams = employee.teams;
            if (employee.team) agent.team = employee.team;
            if (employee.teamName) agent.teamName = employee.teamName;
            if (employee.department) agent.department = employee.department;
            if (employee.departmentName)
              agent.departmentName = employee.departmentName;
            if (employee.organizationUnit?.name)
              agent.organizationUnit = employee.organizationUnit;
          }
          agents.push(agent);
        }
      } catch (error) {
        console.log(
          'Error fetching Calamari shift statuses:',
          error?.response?.status,
          error?.message,
        );
      }
    } else {
      // Without tenant Basic Auth we cannot reliably fetch real-time shift status
      console.log('Calamari credentials missing for shift status endpoint');
    }

    return agents;
  }

  private async getUsersWithSlackProfiles(): Promise<
    Array<{ email: string; slack_profile_id?: string }>
  > {
    try {
      // Use cache if available and not expired
      const now = Date.now();
      if (
        this.dbUsersCache &&
        now - this.dbUsersCache.timestamp < this.CACHE_DURATION
      ) {
        console.log('Using cached DB users data');
        return this.dbUsersCache.data;
      }

      // Fetch fresh data and cache it
      console.log('Fetching fresh DB users data');
      const data = await this.usersService.getUsersWithSlackProfiles();
      this.dbUsersCache = { data, timestamp: now };
      return data;
    } catch (error) {
      console.log('Error fetching users with Slack profiles:', error.message);
      // Return cached data if available, even if expired, as fallback
      return this.dbUsersCache?.data || [];
    }
  }

  private async getZendeskOnlineAgents(): Promise<
    Array<{ email: string; name: string; agent_id: string }>
  > {
    try {
      const subdomain = process.env.ZENDESK_SUBDOMAIN;
      const email = process.env.ZENDESK_EMAIL;
      const apiToken = process.env.ZENDESK_API_TOKEN;

      if (!subdomain || !email || !apiToken) {
        console.log('Zendesk credentials not configured');
        return [];
      }

      const baseUrl = `https://${subdomain}.zendesk.com/api/v2`;
      const auth = Buffer.from(`${email}/token:${apiToken}`).toString('base64');
      const headers = {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      };

      // Try different Zendesk API endpoints to find the correct one
      const possibleUrls = [
        `${baseUrl}/agent_availabilities/?filter[agent_status_name]="online"`,
        `${baseUrl}/agent_availabilities.json?filter[agent_status_name]="online"`,
        `${baseUrl}/agent_availabilities?filter[agent_status_name]=online`,
        `${baseUrl}/agent_availabilities.json?filter[agent_status_name]=online`,
      ];

      let response: any = null;
      let workingUrl = '';

      for (const url of possibleUrls) {
        try {
          console.log(`Trying Zendesk URL: ${url}`);
          response = await firstValueFrom(
            this.httpService.get(url, { headers }),
          );
          workingUrl = url;
          console.log(`Success with URL: ${url}`);
          break;
        } catch (error: any) {
          console.log(
            `Failed with URL ${url}: ${error.response?.status} - ${error.message}`,
          );
          continue;
        }
      }

      if (!response) {
        console.log('All Zendesk API endpoints failed');
        return [];
      }

      const agentAvailabilities =
        response.data?.data || response.data?.agent_availabilities || [];
      console.log(`Found ${agentAvailabilities.length} agent availabilities`);

      const onlineAgents: Array<{
        email: string;
        name: string;
        agent_id: string;
      }> = [];

      for (const availability of agentAvailabilities) {
        const agentId =
          availability.attributes?.agent_id || availability.agent_id;
        if (agentId) {
          try {
            // Get agent details
            const agentResponse = await firstValueFrom(
              this.httpService.get(`${baseUrl}/users/${agentId}.json`, {
                headers,
              }),
            );

            const agent = agentResponse.data?.user;
            if (agent) {
              onlineAgents.push({
                agent_id: agentId,
                name: agent.name || '',
                email: agent.email || '',
              });
            }
          } catch (error: any) {
            console.log(
              `Error fetching agent details for ${agentId}: ${error.response?.status} - ${error.message}`,
            );
          }
        }
      }

      console.log(`Found ${onlineAgents.length} online agents with details`);
      return onlineAgents;
    } catch (error: any) {
      console.log(
        'Error fetching Zendesk online agents:',
        error.response?.status,
        error.response?.data || error.message,
      );
      return [];
    }
  }

  private isCustomerServiceAgent(agent: any): boolean {
    // Reuse the same logic from UsersService
    if (Array.isArray(agent?.teams)) {
      const teamNamesUpper = agent.teams
        .map((t: any) =>
          (t?.name || t?.shortName || '').toString().trim().toUpperCase(),
        )
        .filter(Boolean);
      if (teamNamesUpper.includes('CS')) return true;
      if (teamNamesUpper.includes('CUSTOMER SERVICE')) return true;
    }

    const fieldsUpper = [
      agent?.team,
      agent?.teamName,
      agent?.department,
      agent?.departmentName,
      agent?.organizationUnit?.name,
    ]
      .filter(Boolean)
      .map((s: any) => s.toString().trim().toUpperCase());
    if (fieldsUpper.includes('CS') || fieldsUpper.includes('CUSTOMER SERVICE'))
      return true;

    return false;
  }

  private getTeamNameFromCalamariAgent(agent: any): string | null {
    if (Array.isArray(agent?.teams) && agent.teams.length > 0) {
      // Sort teams alphabetically by name to ensure consistent assignment for multi-team users
      const sortedTeams = agent.teams
        .map((team: any) => team?.name || team?.shortName || '')
        .filter(Boolean)
        .sort((a: string, b: string) => a.localeCompare(b));

      return sortedTeams.length > 0 ? sortedTeams[0] : null;
    }

    return (
      agent?.team ||
      agent?.teamName ||
      agent?.department ||
      agent?.departmentName ||
      null
    );
  }

  /**
   * Public method to get work schedule for a specific user (used by controller)
   */
  async getUserWorkScheduleForUser(email: string) {
    return await this.usersService.getUserWorkSchedule(email);
  }

  /**
   * Create reservation directly in database for testing purposes
   */
  private async createReservationInDatabase(reservationData: {
    reservation_id: string;
    property_id: string;
    multiunit_id?: string;
    date_from: string;
    date_to: string;
    number_of_guests: number;
    client_price?: number;
    already_paid?: number;
    name: string;
    surname: string;
    email: string;
    phone?: string;
    address?: string;
    zip_code?: string;
    comments?: string;
    reservation_status: string;
    channel_name: string;
  }) {
    const insertQuery = `
      INSERT INTO reservations (
        reservation_id,
        property_id,
        multiunit_id,
        date_from,
        date_to,
        number_of_guests,
        client_price,
        already_paid,
        name,
        sur_name,
        email,
        phone,
        guest_address,
        zip_code,
        reservation_status,
        comments,
        channel_name,
        date_inquiry_created
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
    `;

    const queryParams = [
      reservationData.reservation_id,
      reservationData.property_id,
      reservationData.multiunit_id || null,
      reservationData.date_from,
      reservationData.date_to,
      reservationData.number_of_guests,
      reservationData.client_price || null,
      reservationData.already_paid || null,
      reservationData.name,
      reservationData.surname,
      reservationData.email,
      reservationData.phone || null,
      reservationData.address || null,
      reservationData.zip_code || null,
      reservationData.reservation_status,
      reservationData.comments || null,
      reservationData.channel_name,
    ];

    await this.dataSource.query(insertQuery, queryParams);
    console.log(
      `Reservation ${reservationData.reservation_id} created in database for testing purposes`,
    );
  }

  /**
   * Check if a reservation is flagged as high risk
   * @param reservationId - Reservation ID to check
   * @returns Object with high risk status and warning message
   */
  async checkHighRiskStatus(reservationId: string): Promise<{
    isHighRisk: boolean;
    message?: string;
    canOverride: boolean;
  }> {
    const query = `
      SELECT high_risk 
      FROM reservations 
      WHERE reservation_id = ?
    `;

    const result = await this.dataSource.query(query, [reservationId]);

    if (!result || result.length === 0) {
      throw new NotFoundException(`Reservation ${reservationId} not found`);
    }

    const isHighRisk = Boolean(result[0].high_risk);

    if (isHighRisk) {
      return {
        isHighRisk: true,
        message:
          '⚠️ WARNING: This reservation is flagged as HIGH RISK. Check-in requirements (ID, background check, etc.) CANNOT be manually overridden or marked as completed without proper verification.',
        canOverride: false,
      };
    }

    return {
      isHighRisk: false,
      canOverride: true,
    };
  }

  /**
   * Update the high risk flag for a reservation
   * @param reservationId - Reservation ID to update
   * @param highRisk - High risk flag value (true/false)
   * @param reason - Optional reason for flagging
   * @returns Success message
   */
  async updateHighRiskFlag(
    reservationId: string,
    highRisk: boolean,
    reason?: string,
  ): Promise<{ success: boolean; message: string }> {
    // Check if reservation exists
    const checkQuery = `
      SELECT reservation_id 
      FROM reservations 
      WHERE reservation_id = ?
    `;

    const exists = await this.dataSource.query(checkQuery, [reservationId]);

    if (!exists || exists.length === 0) {
      throw new NotFoundException(`Reservation ${reservationId} not found`);
    }

    // Update high risk flag
    const updateQuery = `
      UPDATE reservations 
      SET high_risk = ? 
      WHERE reservation_id = ?
    `;

    await this.dataSource.query(updateQuery, [highRisk ? 1 : 0, reservationId]);

    return {
      success: true,
      message: highRisk
        ? `Reservation ${reservationId} has been flagged as HIGH RISK. Check-in requirement overrides are now blocked.`
        : `High risk flag removed from reservation ${reservationId}.`,
    };
  }

  /**
   * Validate if requirement override is allowed for a reservation
   * Use this before allowing manual override of ID, background check, etc.
   * @param reservationId - Reservation ID to validate
   * @throws BadRequestException if override is not allowed
   */
  async validateRequirementOverride(reservationId: string): Promise<void> {
    const status = await this.checkHighRiskStatus(reservationId);

    if (status.isHighRisk && !status.canOverride) {
      throw new HttpException(
        {
          message: status.message,
          reservationId,
          highRisk: true,
          canOverride: false,
        },
        HttpStatus.FORBIDDEN,
      );
    }
  }
}
