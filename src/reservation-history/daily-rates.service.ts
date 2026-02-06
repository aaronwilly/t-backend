import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InjectModel } from '@nestjs/mongoose';
import { Model, PipelineStage } from 'mongoose';
import { Listing } from 'src/pms/schemas/listing.schema';
import * as moment from 'moment';
import { Reservation } from 'src/pms/schemas/reservation.schema';
import { ReservationMelted } from 'src/pms/schemas/reservation-melted.schema';

@Injectable()
export class DailyRatesService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    @InjectModel(Listing.name, 'listings') private listingModel: Model<Listing>,
    @InjectModel(Reservation.name, 'listings')
    private ReservationModel: Model<Reservation>,
    @InjectModel(ReservationMelted.name, 'listings')
    private ReservationMeltedModel: Model<ReservationMelted>,
  ) {}

  async getDailyRates(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    city?: string,
  ) {
    try {
      // Build the base query with specific fields
      let query = `
        SELECT 
          mdt.multiunit_id,
          mdt.date,
          mdt.booked_rate_raw,
          mdt.date_created,
          mdt.day_type,
          mdt.units,
          mdt.reservation_status,
          COALESCE(ml.city, 'Unknown') as city
        FROM mongo_daily_table mdt
        LEFT JOIN mongo_listings ml ON mdt.multiunit_id = ml.multiunit_id
        WHERE mdt.reservation_status IN ('active', 'vacant')
      `;

      // Add conditions based on parameters
      const conditions = [];

      // Handle multiunit_id filter
      if (multiunitIds && multiunitIds.length > 0) {
        const idList = multiunitIds.join("','");
        conditions.push(`mdt.multiunit_id IN ('${idList}')`);
      }

      // Handle date range filter
      if (startDate && endDate) {
        conditions.push(`mdt.date BETWEEN '${startDate}' AND '${endDate}'`);
      } else if (startDate) {
        conditions.push(`mdt.date >= '${startDate}'`);
      } else if (endDate) {
        conditions.push(`mdt.date <= '${endDate}'`);
      }

      // Handle city filter
      if (city) {
        conditions.push(`ml.city = '${city}'`);
      }

      // Append conditions to the query
      if (conditions.length > 0) {
        query += ` AND ${conditions.join(' AND ')}`;
      }

      // Add ordering
      query += ` ORDER BY mdt.multiunit_id, mdt.date ASC`; // Changed to ASC for clearer graph data

      // Execute the query
      const results = await this.dataSource.query(query);

      // Graph data calculation - Compare Revenue
      let compareRevenueGraph = null;

      if (startDate && endDate) {
        // Calculate last year's date range
        const currentStartDate = moment(startDate);
        const currentEndDate = moment(endDate);

        const lastYearStartDate = moment(currentStartDate).subtract(1, 'year');
        const lastYearEndDate = moment(currentEndDate).subtract(1, 'year');

        // Format dates for SQL query
        const lastYearStartStr = lastYearStartDate.format('YYYY-MM-DD');
        const lastYearEndStr = lastYearEndDate.format('YYYY-MM-DD');

        // Calculate date_created filter for last year (one year before start_date)
        const lastYearCreatedDate = moment(currentStartDate).subtract(
          1,
          'year',
        );
        const lastYearCreatedStr = lastYearCreatedDate.format('YYYY-MM-DD');

        // Build query for current period data with date_created filter
        let currentPeriodQuery = `
          SELECT 
            mdt.date,
            mdt.booked_rate_raw,
            mdt.date_created,
            mdt.multiunit_id
          FROM mongo_daily_table mdt
          WHERE mdt.date_created <= '${startDate}'
          AND mdt.date BETWEEN '${startDate}' AND '${endDate}'
          `;

        // Add other conditions (multiunit_ids, city) to current period query
        if (multiunitIds && multiunitIds.length > 0) {
          const idList = multiunitIds.join("','");
          currentPeriodQuery += ` AND mdt.multiunit_id IN ('${idList}')`;
        }
        if (city) {
          currentPeriodQuery += ` AND ml.city = '${city}'`;
        }
        currentPeriodQuery += ` ORDER BY mdt.date ASC`;

        // Build query for last year's data
        let lastYearQuery = `
          SELECT 
            mdt.date,
            mdt.booked_rate_raw,
            mdt.date_created,
            mdt.multiunit_id
          FROM mongo_daily_table mdt
          WHERE mdt.date_created <= '${lastYearCreatedStr}'
          AND mdt.date BETWEEN '${lastYearStartStr}' AND '${lastYearEndStr}'
          `;

        // Add other conditions to last year query
        if (multiunitIds && multiunitIds.length > 0) {
          const idList = multiunitIds.join("','");
          lastYearQuery += ` AND mdt.multiunit_id IN ('${idList}')`;
        }
        if (city) {
          lastYearQuery += ` AND ml.city = '${city}'`;
        }
        lastYearQuery += ` ORDER BY mdt.date ASC`;

        // Execute both queries for revenue comparison
        const currentPeriodResults =
          await this.dataSource.query(currentPeriodQuery);
        const lastYearResults = await this.dataSource.query(lastYearQuery);

        // Prepare data for the graph - current period
        const currentPeriodData = {};
        currentPeriodResults.forEach((row) => {
          const dateStr = moment(row.date).format('YYYY-MM-DD');
          if (!currentPeriodData[dateStr]) {
            currentPeriodData[dateStr] = 0;
          }
          currentPeriodData[dateStr] += parseFloat(row.booked_rate_raw) || 0;
        });

        // Prepare data for the graph - last year period
        const lastYearPeriodData = {};
        lastYearResults.forEach((row) => {
          const dateStr = moment(row.date).format('YYYY-MM-DD');
          if (!lastYearPeriodData[dateStr]) {
            lastYearPeriodData[dateStr] = 0;
          }
          lastYearPeriodData[dateStr] += parseFloat(row.booked_rate_raw) || 0;
        });

        // Create graph data structure
        compareRevenueGraph = {
          current_period: {
            start_date: startDate,
            end_date: endDate,
            data: Object.keys(currentPeriodData)
              .map((date) => ({
                date,
                revenue: currentPeriodData[date],
              }))
              .sort(
                (a, b) => moment(a.date).valueOf() - moment(b.date).valueOf(),
              ),
          },
          last_year_period: {
            start_date: lastYearStartStr,
            end_date: lastYearEndStr,
            data: Object.keys(lastYearPeriodData)
              .map((date) => ({
                date,
                revenue: lastYearPeriodData[date],
              }))
              .sort(
                (a, b) => moment(a.date).valueOf() - moment(b.date).valueOf(),
              ),
          },
        };
      }

      // Ensure no null/empty cities in response
      const formattedResults = results.map((row) => ({
        ...row,
        city: row.city || 'Unknown',
        date: row.date ? moment(row.date).format('YYYY-MM-DD') : null,
        date_created: row.date_created
          ? moment(row.date_created).format('YYYY-MM-DD')
          : null,
      }));

      // Fetch lead time distribution for the same filters
      let leadTimeQuery = `
      SELECT reservation_id, date, lead_time_reservation, property_id
      FROM mongo_daily_table
      WHERE lead_time_reservation IS NOT NULL
      `;

      // Apply same filters
      const ltConditions = [];
      if (multiunitIds?.length) {
        const ids = multiunitIds.map((id) => `'${id}'`).join(',');
        ltConditions.push(`multiunit_id IN (${ids})`);
      }
      if (startDate && endDate) {
        ltConditions.push(`date BETWEEN '${startDate}' AND '${endDate}'`);
      } else if (startDate) {
        ltConditions.push(`date >= '${startDate}'`);
      } else if (endDate) {
        ltConditions.push(`date <= '${endDate}'`);
      }
      if (city) {
        ltConditions.push(`multiunit_id IN (
        SELECT ml.multiunit_id FROM mongo_listings ml WHERE ml.city = '${city}'
      )`);
      }
      if (ltConditions.length) {
        leadTimeQuery += ` AND ${ltConditions.join(' AND ')}`;
      }
      leadTimeQuery += ` ORDER BY date ASC`;

      const leadTimeDistribution = await this.dataSource.query(leadTimeQuery);

      return {
        daily_rates: formattedResults,
        compare_revenue_graph: compareRevenueGraph,
        lead_time_distribution: leadTimeDistribution,
      };
    } catch (error) {
      console.error('Error in getDailyRates:', error);
      throw error;
    }
  }

  private multiunitCache: Map<
    string,
    { multiunitIds: string[]; timestamp: number }
  > = new Map();
  async getUniqueMultiunitIds(activePms?: any[], email?: string) {
    try {
      // If no activePms provided, return empty array
      if (!activePms || activePms.length === 0) {
        return [];
      }

      const now = moment().valueOf();
      const cacheKey = email;
      const cacheData = this.multiunitCache.get(cacheKey);
      if (cacheData && now - cacheData.timestamp < this.CACHE_TTL) {
        // Return cached data if it's valid
        return cacheData.multiunitIds;
      }

      // Step 1: Fetch all externalListingIds associated with the user's active PMS (single query)
      const userListings = await this.listingModel
        .find({
          apiKey: { $in: activePms },
          active: true,
        })
        .select('externalListingId name nickname address parentExternalId')
        .lean()
        .exec();

      if (userListings.length === 0) {
        return [];
      }

      // Step 2: Create a unique array of listing IDs
      const externalListingIds = [
        ...new Set(userListings.map((listing) => listing.externalListingId)),
      ];

      // Step 3: Build a SQL query to fetch matching multiunit_ids
      const idList = externalListingIds.map((id) => `'${id}'`).join(',');
      const query = `SELECT DISTINCT multiunit_id FROM booked_rates WHERE multiunit_id IN (${idList}) AND multiunit_id IS NOT NULL`;
      const results = await this.dataSource.query(query);

      // Transform results to a simple array of multiunit_ids
      const multiunitIds = results.map((item) => item.multiunit_id);

      // If no matching multiunit_ids, return empty array
      if (multiunitIds.length === 0) {
        return [];
      }

      // Create a lookup map for quick access to listing details
      const listingMap = {};
      userListings.forEach((listing) => {
        listingMap[listing.externalListingId] = listing;
      });

      // Get building information from MySQL database
      const buildingQuery = `
        SELECT DISTINCT
          aa.multiunit_id,
          aa.building,
          ma.listing_name,
          ma.city
        FROM apartment_attributes aa
        INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
        WHERE aa.multiunit_id IN (${multiunitIds.map((id) => `'${id}'`).join(',')})
      `;

      let buildingResults = [];
      if (multiunitIds.length > 0) {
        buildingResults = await this.dataSource.query(buildingQuery);
      }

      // Create building map for quick lookup
      const buildingMap = {};
      buildingResults.forEach((building) => {
        buildingMap[building.multiunit_id] = building;
      });

      // Map multiunitIds to listing details
      const detailedMultiunitIds = multiunitIds.map((id) => {
        // Find the listing by matching externalListingId
        const listing = userListings.find(
          (l) => l.externalListingId === id,
        ) || {
          name: 'Unknown',
          nickname: '',
          address: { city: '', state: '' },
        };

        const buildingInfo = buildingMap[id];
        const displayName = buildingInfo
          ? `${buildingInfo.listing_name || listing.name || 'Unknown'} - ${buildingInfo.building}`
          : listing.name || 'Unknown';

        return {
          id: id,
          name: displayName,
          nickname: listing.nickname || '',
          location: listing.address
            ? `${listing.address.city || ''}, ${listing.address.state || ''}`
            : '',
          multiunit_id: id,
          building: buildingInfo?.building || null,
        };
      });

      // Store the result in the cache
      this.multiunitCache.set(cacheKey, {
        multiunitIds: detailedMultiunitIds,
        timestamp: now,
      });

      return detailedMultiunitIds;
    } catch (error) {
      console.error('Error in getUniqueMultiunitIds:', error);
      throw error;
    }
  }

  async getPropertyIdsFromMultiunitIds(
    multiunitIds: string[],
  ): Promise<string[]> {
    if (!multiunitIds || multiunitIds.length === 0) {
      return [];
    }

    try {
      // Query MongoDB listings collection where parentExternalId matches any of the multiunitIds
      const listings = await this.listingModel
        .find(
          {
            $and: [
              {
                $or: [
                  { externalListingId: { $in: multiunitIds } },
                  { parentListingId: { $in: multiunitIds } },
                ],
              },
              {
                $expr: { $eq: ['$parentExternalId', '$externalListingId'] }, // Only include non-duplicates
              },
            ],
          },
          {
            externalListingId: 1,
            _id: 0,
          },
        )
        .lean()
        .exec();
      // Extract and return externalListingId array
      return listings.map((l) => l.externalListingId).filter(Boolean);
    } catch (error) {
      console.error('Error fetching listings from MongoDB:', error);
      return [];
    }
  }

  // Cache for unique cities, now using email as the key
  private citiesCache: Map<string, { cities: string[]; timestamp: number }> =
    new Map();
  private readonly CACHE_TTL = 60 * 60 * 1000; // 1 hour in milliseconds

  async getUniqueCities(activePms?: any[], email?: string) {
    try {
      if (!email) {
        throw new Error('Email is required for cache lookup');
      }

      const now = moment().valueOf();
      const citiesPerUser: string[] = [];

      // Use email as the cache key
      const cacheKey = email;

      const cacheData = this.citiesCache.get(cacheKey);

      // Check if we have a valid cache for this user
      if (cacheData && now - cacheData.timestamp < this.CACHE_TTL) {
        citiesPerUser.push(...cacheData.cities);
      } else {
        for (const apiKey of activePms) {
          const userListings = await this.listingModel
            .find({
              apiKey: apiKey,
              active: true,
            })
            .select('address.city')
            .distinct('address.city')
            .lean()
            .exec();

          if (userListings.length === 0) {
            continue;
          }

          const cities = userListings.filter(
            (city) => city && city.trim() !== '',
          );

          citiesPerUser.push(...cities);
        }

        const uniqueCities = Array.from(new Set(citiesPerUser));

        // Update the cache for this user (email)
        this.citiesCache.set(cacheKey, {
          cities: uniqueCities,
          timestamp: now,
        });
      }

      return citiesPerUser;
    } catch (error) {
      console.error('Error in getUniqueCities:', error);
      throw error;
    }
  }

  async getDailyRatesMongo(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    minLos?: number,
    maxLos?: number,
    channel?: string,
    priceChoice: string = 'afterFeesNightly',
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const lastYearStart = moment(start).subtract(1, 'year').toDate();
    const lastYearEnd = moment(end).subtract(1, 'year').toDate();
    minLos = isNaN(Number(minLos)) ? undefined : Number(minLos);
    maxLos = isNaN(Number(maxLos)) ? undefined : Number(maxLos);

    try {
      const PROPERTY_ID =
        await this.getPropertyIdsFromMultiunitIds(multiunitIds);

      const buildPipeline = (
        rangeStart: Date,
        rangeEnd: Date,
        compareMode: boolean = false,
        yearType?: 'current' | 'lastYear',
      ) => {
        const match: any = {
          linkedVacantPropertyId: { $in: PROPERTY_ID },
          date: { $gte: rangeStart, $lte: rangeEnd },
        };

        const postUnwindMatch: any = {};

        if (compareMode) {
          postUnwindMatch['reservationDoc.reservationCreatedAt'] = {
            $lte: rangeStart,
          };
        }

        // ✅ Apply LOS filtering once
        if (typeof minLos === 'number' || typeof maxLos === 'number') {
          postUnwindMatch['reservationDoc.lengthOfStay'] = {};
          if (typeof minLos === 'number')
            postUnwindMatch['reservationDoc.lengthOfStay'].$gte = minLos;
          if (typeof maxLos === 'number')
            postUnwindMatch['reservationDoc.lengthOfStay'].$lte = maxLos;
        }

        // Apply channel filtering AFTER unwind, not in lookup
        if (channel && channel.trim()) {
          // postUnwindMatch['reservationDoc.channel'] = channel;
          postUnwindMatch['reservationDoc.channel'] = {
            $in: [channel, 'unknown', '', null],
          };
          // Or: { $in: [channel] } if multiple
        }

        const projectStage: any = {
          _id: 1,
          property_id: '$linkedVacantPropertyId',
          date: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
          revenue: { $ifNull: [`$reservationDoc.${priceChoice}`, 0] },
          booked_rate_raw: { $ifNull: [`$reservationDoc.${priceChoice}`, 0] },
          date_created: {
            $dateToString: {
              format: '%Y-%m-%d',
              date: '$reservationDoc.reservationCreatedAt',
            },
          },
          reservation_status: '$status',
          length_of_stay: '$reservationDoc.lengthOfStay',
          length_of_stay_bucket: {
            $switch: {
              branches: [
                {
                  case: { $lte: ['$reservationDoc.lengthOfStay', 3] },
                  then: '1–3 nights',
                },
                {
                  case: {
                    $and: [
                      { $gte: ['$reservationDoc.lengthOfStay', 4] },
                      { $lte: ['$reservationDoc.lengthOfStay', 7] },
                    ],
                  },
                  then: '4–7 nights',
                },
                {
                  case: {
                    $and: [
                      { $gte: ['$reservationDoc.lengthOfStay', 8] },
                      { $lte: ['$reservationDoc.lengthOfStay', 14] },
                    ],
                  },
                  then: '8–14 nights',
                },
              ],
              default: '15+ nights',
            },
          },
          day_type: {
            $cond: {
              if: {
                $in: [{ $dayOfWeek: '$date' }, [6, 7]], // 6 = Saturday, 7 = Sunday
              },
              then: 'Weekend',
              else: 'Weekday',
            },
          },
          units: {
            $cond: {
              if: { $eq: ['$status', 'reserved'] },
              then: 1,
              else: 0,
            },
          },
          multiunit_id: multiunitIds,
          city: { $ifNull: ['$reservationDoc.city', 'unknown'] },
          channel: { $ifNull: ['$reservationDoc.channel', 'unknown'] },
        };

        if (compareMode && yearType) {
          projectStage.yearType = { $literal: yearType };
        }

        const pipeline = [
          { $match: match },
          {
            $lookup: {
              from: 'reservations',
              localField: 'reservation',
              foreignField: '_id',
              as: 'reservationDoc',
              // pipeline: [{ $match: { channel: { $in: [channel] } } }],
            },
          },
          {
            $unwind: {
              path: '$reservationDoc',
              preserveNullAndEmptyArrays: true,
            },
          },
          ...(Object.keys(postUnwindMatch).length > 0
            ? [{ $match: postUnwindMatch }]
            : []),
          { $project: projectStage },
        ];

        // console.log('Pipeline:', JSON.stringify(pipeline, null, 2));
        return pipeline;
      };

      const [dailyRates, priorYearDailyRates] = await Promise.all([
        this.ReservationMeltedModel.aggregate(buildPipeline(start, end)).exec(),
        this.ReservationMeltedModel.aggregate(
          buildPipeline(lastYearStart, lastYearEnd, false),
        ).exec(),
      ]);

      return {
        daily_rates: dailyRates,
        prior_year_daily_rates: priorYearDailyRates,
      };
    } catch (error) {
      console.error('Error in getAllRatesMongo:', error);
      throw new InternalServerErrorException(
        'Error in getAllRatesMongo: ' + error.message,
      );
    }
  }

  async getDowClassificationReport(
    startDate?: Date,
    endDate?: Date,
    multiunit_ids?: string[],
  ) {
    try {
      let query = `
          SELECT 
            br.date,
            br.date_past,
            br.booked_rate_raw,
            br.multiunit_id,
            br.current_vacancy,
            br.max_capacity,
            br.id_booked_rates,
            br.num_bookings,
            br.num_bookings_past,
            CASE 
              WHEN br.dow > 0 THEN 'Weekend'
              ELSE 'Weekday'
            END AS base_day_type,
            CASE 
              WHEN br.event > 0 THEN 'Event'
              ELSE 'Not event'
            END AS event_type,
            CASE 
              WHEN br.dow_past > 0 THEN 'Weekend'
              ELSE 'Weekday'
            END AS base_day_type_past,
            CASE 
              WHEN br.event_past > 0 THEN 'Event'
              ELSE 'Not event'
            END AS event_type_past
          FROM booked_rates br
          WHERE br.dow IS NOT NULL
        `;

      const startStr = startDate
        ? moment(startDate).format('YYYY-MM-DD')
        : null;
      const endStr = endDate ? moment(endDate).format('YYYY-MM-DD') : null;

      if (startStr && endStr) {
        query += ` AND br.date BETWEEN '${startStr}' AND '${endStr}'`;
      } else if (startStr) {
        query += ` AND br.date >= '${startStr}'`;
      } else if (endStr) {
        query += ` AND br.date <= '${endStr}'`;
      }

      if (multiunit_ids && multiunit_ids.length > 0) {
        const ids = multiunit_ids.map((id) => `'${id}'`).join(', ');
        query += ` AND br.multiunit_id IN (${ids})`;
      }

      query += ` ORDER BY br.date DESC`;

      const results = await this.dataSource.query(query);

      return results.reduce(
        (acc, row) => {
          const totalUnits = row.max_capacity;
          const bookedUnits = row.num_bookings;
          const vacantUnits = totalUnits - bookedUnits;
          const bookedUnitsPast = row.num_bookings_past;
          const vacantUnitsPast = totalUnits - bookedUnitsPast;

          // Create booked and vacant rows for the current data
          const bookedRows = Array.from({ length: bookedUnits }).map(() => ({
            id: row.id_booked_rates,
            booked_rate_raw_past: row.num_bookings_past,
            total_units: row.max_capacity,
            units: 1,
            booked_rate_raw: row.booked_rate_raw,
            revenue: row.booked_rate_raw,
            date: row.date ? moment(row.date).format('YYYY-MM-DD') : null,
            day_type: `${row.base_day_type} & ${row.event_type}`,
            day: row.base_day_type,
            event: row.event_type,
            multiunit_id: row.multiunit_id,
            reservation_status: 'reserved',
          }));

          const vacantRows = Array.from({ length: vacantUnits }).map(() => ({
            id: row.id_booked_rates,
            units: 0,
            booked_rate_raw: 0,
            booked_rate_raw_past: row.num_bookings_past,
            total_units: row.max_capacity,
            revenue: 0,
            date: row.date ? moment(row.date).format('YYYY-MM-DD') : null,
            day_type: `${row.base_day_type} & ${row.event_type}`,
            day: row.base_day_type,
            event: row.event_type,
            multiunit_id: row.multiunit_id,
            reservation_status: 'vacant',
          }));

          // Create booked and vacant rows for the past data
          const bookedRowsPast = Array.from({ length: bookedUnitsPast }).map(
            () => ({
              id: row.id_booked_rates,
              booked_rate_raw_past: row.num_bookings_past,
              total_units: row.max_capacity,
              units: 1,
              booked_rate_raw: row.booked_rate_raw,
              revenue: row.booked_rate_raw,
              date: row.date_past
                ? moment(row.date_past).format('YYYY-MM-DD')
                : null,
              day_type: `${row.base_day_type_past} & ${row.event_type_past}`,
              multiunit_id: row.multiunit_id,
              reservation_status: 'reserved',
              day: row.base_day_type_past,
              event: row.event_type_past,
            }),
          );

          const vacantRowsPast = Array.from({ length: vacantUnitsPast }).map(
            () => ({
              id: row.id_booked_rates,
              units: 0,
              booked_rate_raw: 0,
              booked_rate_raw_past: row.num_bookings_past,
              total_units: row.max_capacity,
              revenue: 0,
              date: row.date_past
                ? moment(row.date_past).format('YYYY-MM-DD')
                : null,
              day_type: `${row.base_day_type_past} & ${row.event_type_past}`,
              multiunit_id: row.multiunit_id,
              reservation_status: 'vacant',
              day: row.base_day_type_past,
              event: row.event_type_past,
            }),
          );

          // Add the new rows to the corresponding 'current' and 'past' arrays
          acc.current.push(...bookedRows, ...vacantRows);
          acc.past.push(...bookedRowsPast, ...vacantRowsPast);

          return acc;
        },
        { current: [], past: [] }, // Initialize the accumulator with empty arrays
      );
    } catch (error) {
      console.error('Error in getDowClassificationReport:', error);
      throw new InternalServerErrorException(
        'Error in getDowClassificationReport: ' + error.message,
      );
    }
  }

  async getCompareRevenueGraph(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    minLos?: number,
    maxLos?: number,
    channel?: string,
    priceChoice: string = 'afterFeesNightly',
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const lastYearStart = moment(start).subtract(1, 'year').toDate();
    const lastYearEnd = moment(end).subtract(1, 'year').toDate();
    minLos = isNaN(Number(minLos)) ? undefined : Number(minLos);
    maxLos = isNaN(Number(maxLos)) ? undefined : Number(maxLos);

    try {
      const PROPERTY_ID =
        await this.getPropertyIdsFromMultiunitIds(multiunitIds);

      const buildPipeline = (
        rangeStart: Date,
        rangeEnd: Date,
        compareMode: boolean = false,
        yearType?: 'current' | 'lastYear',
      ) => {
        const match: any = {
          linkedVacantPropertyId: { $in: PROPERTY_ID },
          date: { $gte: rangeStart, $lte: rangeEnd },
        };

        const postUnwindMatch: any = {};

        if (compareMode) {
          postUnwindMatch['reservationDoc.reservationCreatedAt'] = {
            $lte: rangeStart,
          };
        }

        if (channel && channel.trim()) {
          postUnwindMatch['reservationDoc.channel'] = channel;
        }

        // ✅ Apply LOS filtering once
        if (typeof minLos === 'number' || typeof maxLos === 'number') {
          postUnwindMatch['reservationDoc.lengthOfStay'] = {};
          if (typeof minLos === 'number')
            postUnwindMatch['reservationDoc.lengthOfStay'].$gte = minLos;
          if (typeof maxLos === 'number')
            postUnwindMatch['reservationDoc.lengthOfStay'].$lte = maxLos;
        }

        const projectStage: any = {
          _id: 1,
          property_id: '$linkedVacantPropertyId',
          date: compareMode
            ? { $dateToString: { format: '%Y-%m-%d', date: '$date' } }
            : '$date',
          revenue: { $ifNull: [`$reservationDoc.${priceChoice}`, 0] },
          booked_rate_raw: { $ifNull: [`$reservationDoc.${priceChoice}`, 0] },
          date_created: '$reservationDoc.reservationCreatedAt',
          reservation_status: '$status',
          length_of_stay: '$reservationDoc.lengthOfStay',
          length_of_stay_bucket: {
            $switch: {
              branches: [
                {
                  case: { $lte: ['$reservationDoc.lengthOfStay', 3] },
                  then: '1–3 nights',
                },
                {
                  case: {
                    $and: [
                      { $gte: ['$reservationDoc.lengthOfStay', 4] },
                      { $lte: ['$reservationDoc.lengthOfStay', 7] },
                    ],
                  },
                  then: '4–7 nights',
                },
                {
                  case: {
                    $and: [
                      { $gte: ['$reservationDoc.lengthOfStay', 8] },
                      { $lte: ['$reservationDoc.lengthOfStay', 14] },
                    ],
                  },
                  then: '8–14 nights',
                },
              ],
              default: '15+ nights',
            },
          },
        };

        if (compareMode && yearType) {
          projectStage.yearType = { $literal: yearType };
        }

        const pipeline = [
          { $match: match },
          {
            $lookup: {
              from: 'reservations',
              localField: 'reservation',
              foreignField: '_id',
              as: 'reservationDoc',
            },
          },
          {
            $unwind: {
              path: '$reservationDoc',
              preserveNullAndEmptyArrays: true,
            },
          },
          ...(Object.keys(postUnwindMatch).length > 0
            ? [{ $match: postUnwindMatch }]
            : []),
          { $project: projectStage },
        ];

        // console.log('Pipeline:', JSON.stringify(pipeline, null, 2));
        return pipeline;
      };

      const [currentYearData, lastYearData] = await Promise.all([
        this.ReservationMeltedModel.aggregate(
          buildPipeline(start, end, true, 'current'),
        ).exec(),
        this.ReservationMeltedModel.aggregate(
          buildPipeline(lastYearStart, lastYearEnd, true, 'lastYear'),
        ).exec(),
      ]);

      const groupByDate = (entries) =>
        Object.values(
          entries.reduce((acc, item) => {
            if (!acc[item.date])
              acc[item.date] = { date: item.date, revenue: 0 };
            acc[item.date].revenue += item.revenue;
            return acc;
          }, {}),
        ).sort(
          (a: any, b: any) =>
            new Date(a.date).getTime() - new Date(b.date).getTime(),
        );

      const compare_revenue_graph = {
        current_period: {
          start_date: moment(start).format('YYYY-MM-DD'),
          end_date: moment(end).format('YYYY-MM-DD'),
          data: groupByDate(currentYearData),
        },
        last_year_period: {
          start_date: moment(lastYearStart).format('YYYY-MM-DD'),
          end_date: moment(lastYearEnd).format('YYYY-MM-DD'),
          data: groupByDate(lastYearData),
        },
      };

      return {
        compare_revenue_graph,
      };
    } catch (error) {
      console.error('Error in getAllRatesMongo:', error);
      throw new InternalServerErrorException(
        'Error in getAllRatesMongo: ' + error.message,
      );
    }
  }

  async getLeadTimeDistribution(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    minLos?: number,
    maxLos?: number,
    channel?: string,
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    minLos = isNaN(Number(minLos)) ? undefined : Number(minLos);
    maxLos = isNaN(Number(maxLos)) ? undefined : Number(maxLos);

    try {
      const PROPERTY_ID =
        await this.getPropertyIdsFromMultiunitIds(multiunitIds);

      const buildLeadTimePipeline = (rangeStart: Date, rangeEnd: Date) => {
        const match: any = {
          linkedVacantPropertyId: { $in: PROPERTY_ID },
          date: { $gte: rangeStart, $lte: rangeEnd },
        };

        const pipeline: any[] = [
          { $match: match },
          {
            $lookup: {
              from: 'reservations',
              localField: 'reservation',
              foreignField: '_id',
              as: 'reservationDoc',
            },
          },
          { $unwind: '$reservationDoc' },
        ];

        const losMatch: any = {};
        if (typeof minLos === 'number') losMatch.$gte = minLos;
        if (typeof maxLos === 'number') losMatch.$lte = maxLos;

        const postUnwindMatch = {};

        if (Object.keys(losMatch).length > 0) {
          postUnwindMatch['reservationDoc.lengthOfStay'] = losMatch;
        }
        if (channel) {
          postUnwindMatch['reservationDoc.channel'] = channel;
        }

        if (Object.keys(postUnwindMatch).length > 0)
          pipeline.push({ $match: postUnwindMatch });

        pipeline.push(
          {
            $project: {
              _id: 1,
              date: 1,
              lead_time_reservation: {
                $dateDiff: {
                  startDate: '$reservationDoc.reservationCreatedAt',
                  endDate: '$reservationDoc.checkInDate',
                  unit: 'day',
                },
              },
              property_id: '$linkedVacantPropertyId',
              reservation_id: '$reservationId',
            },
          },
          {
            $match: {
              lead_time_reservation: { $gte: 0 },
              date: { $ne: null },
            },
          },
          { $sort: { date: 1 } },
        );

        return pipeline;
      };

      const lead_time_distribution =
        await this.ReservationMeltedModel.aggregate(
          buildLeadTimePipeline(start, end),
        ).exec();

      return lead_time_distribution;
    } catch (error) {
      console.error('Error in getAllRatesMongo:', error);
      throw new InternalServerErrorException(
        'Error in getAllRatesMongo: ' + error.message,
      );
    }
  }

  async getLosBucketSummary(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    minLos?: number,
    maxLos?: number,
    customRangeStart?: number,
    customRangeEnd?: number,
    channel?: string,
    priceChoice: string = 'afterFeesNightly',
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    minLos = isNaN(Number(minLos)) ? undefined : Number(minLos);
    maxLos = isNaN(Number(maxLos)) ? undefined : Number(maxLos);

    customRangeStart = isNaN(Number(customRangeStart))
      ? undefined
      : Number(customRangeStart);
    customRangeEnd = isNaN(Number(customRangeEnd))
      ? undefined
      : Number(customRangeEnd);

    // Custom range validation - updated logic
    const isCustomRange = customRangeStart && customRangeStart > 0;

    try {
      const PROPERTY_ID =
        await this.getPropertyIdsFromMultiunitIds(multiunitIds);

      // Function to build the bucket summary pipeline
      const buildBucketSummaryPipeline = (rangeStart: Date, rangeEnd: Date) => {
        const losMatch: any = {};
        if (typeof minLos === 'number') losMatch.$gte = minLos;
        if (typeof maxLos === 'number') losMatch.$lte = maxLos;

        // Default buckets for 1-3, 4-7, 8-14, and 15+ nights
        let lengthOfStayBuckets = [
          {
            case: { $lte: ['$reservationDoc.lengthOfStay', 3] },
            then: '1–3 nights',
          },
          {
            case: {
              $and: [
                { $gte: ['$reservationDoc.lengthOfStay', 4] },
                { $lte: ['$reservationDoc.lengthOfStay', 7] },
              ],
            },
            then: '4–7 nights',
          },
          {
            case: {
              $and: [
                { $gte: ['$reservationDoc.lengthOfStay', 8] },
                { $lte: ['$reservationDoc.lengthOfStay', 14] },
              ],
            },
            then: '8–14 nights',
          },
          {
            case: { $gte: ['$reservationDoc.lengthOfStay', 15] },
            then: '15+ nights',
          },
        ];

        // If custom range is provided, adjust the bucket logic
        if (isCustomRange) {
          // Handle both closed ranges (with end) and open ranges (without end)
          if (customRangeEnd && customRangeEnd > customRangeStart) {
            // Closed range: 20-25 nights
            lengthOfStayBuckets = [
              {
                case: {
                  $and: [
                    {
                      $gte: ['$reservationDoc.lengthOfStay', 1],
                    },
                    {
                      $lte: [
                        '$reservationDoc.lengthOfStay',
                        customRangeStart - 1,
                      ],
                    },
                  ],
                },
                then: `1–${customRangeStart - 1} nights`,
              },
              {
                case: {
                  $and: [
                    {
                      $gte: ['$reservationDoc.lengthOfStay', customRangeStart],
                    },
                    { $lte: ['$reservationDoc.lengthOfStay', customRangeEnd] },
                  ],
                },
                then: `${customRangeStart}–${customRangeEnd} nights`,
              },
              {
                case: {
                  $gte: ['$reservationDoc.lengthOfStay', customRangeEnd + 1],
                },
                then: `${customRangeEnd + 1}+ nights`,
              },
            ];
          } else {
            // Open range: 20+ nights
            lengthOfStayBuckets = [
              {
                case: {
                  $and: [
                    {
                      $gte: ['$reservationDoc.lengthOfStay', 1],
                    },
                    {
                      $lte: [
                        '$reservationDoc.lengthOfStay',
                        customRangeStart - 1,
                      ],
                    },
                  ],
                },
                then: `1–${customRangeStart - 1} nights`,
              },
              {
                case: {
                  $gte: ['$reservationDoc.lengthOfStay', customRangeStart],
                },
                then: `${customRangeStart}+ nights`,
              },
            ];
          }
        }

        console.log('Length of stay buckets:', lengthOfStayBuckets);
        console.log('Custom range params:', {
          customRangeStart,
          customRangeEnd,
          isCustomRange,
        });

        const pipeline: any[] = [
          {
            $match: {
              linkedVacantPropertyId: { $in: PROPERTY_ID },
              date: { $gte: rangeStart, $lte: rangeEnd },
            },
          },
          {
            $lookup: {
              from: 'reservations',
              localField: 'reservation',
              foreignField: '_id',
              as: 'reservationDoc',
            },
          },
          {
            $unwind: {
              path: '$reservationDoc',
              preserveNullAndEmptyArrays: true,
            },
          },
        ];

        const matchStage: any = {
          'reservationDoc.lengthOfStay': {
            ...losMatch,
            $ne: null,
          },
        };
        // Only add channel filter if `channel` is provided and truthy
        if (channel) {
          matchStage['reservationDoc.channel'] = channel;
        }

        pipeline.push({ $match: matchStage });

        pipeline.push(
          {
            $addFields: {
              length_of_stay_bucket: {
                $switch: {
                  branches: lengthOfStayBuckets,
                  default: 'Unknown',
                },
              },
            },
          },
          // Use $facet to calculate bucket stats and overall stats in parallel
          {
            $facet: {
              buckets: [
                {
                  $group: {
                    _id: '$length_of_stay_bucket',
                    totalRevenue: {
                      $sum: {
                        $ifNull: [`$reservationDoc.${priceChoice}`, 0],
                      },
                    },
                    avgNightlyRate: {
                      $avg: {
                        $ifNull: [`$reservationDoc.${priceChoice}`, 0],
                      },
                    },
                    avgLengthOfStay: {
                      $avg: { $ifNull: ['$reservationDoc.lengthOfStay', 0] },
                    },
                    minLengthOfStay: {
                      $min: { $ifNull: ['$reservationDoc.lengthOfStay', 0] },
                    },
                    maxLengthOfStay: {
                      $max: { $ifNull: ['$reservationDoc.lengthOfStay', 0] },
                    },
                    count: { $sum: 1 },
                    lengthOfStayValues: {
                      $push: '$reservationDoc.lengthOfStay',
                    },
                  },
                },
              ],
              overall: [
                {
                  $group: {
                    _id: null,
                    totalRevenue: {
                      $sum: {
                        $ifNull: ['$reservationDoc.bankPriceNightly', 0],
                      },
                    },
                    avgNightlyRate: {
                      $avg: {
                        $ifNull: ['$reservationDoc.bankPriceNightly', 0],
                      },
                    },
                    avgLengthOfStay: {
                      $avg: { $ifNull: ['$reservationDoc.lengthOfStay', 0] },
                    },
                    minLengthOfStay: {
                      $min: { $ifNull: ['$reservationDoc.lengthOfStay', 0] },
                    },
                    maxLengthOfStay: {
                      $max: { $ifNull: ['$reservationDoc.lengthOfStay', 0] },
                    },
                    totalReservations: { $sum: 1 },
                    lengthOfStayValues: {
                      $push: '$reservationDoc.lengthOfStay',
                    },
                  },
                },
              ],
            },
          },
        );

        return pipeline;
      };

      // Running the single aggregation with facets
      const result = await this.ReservationMeltedModel.aggregate(
        buildBucketSummaryPipeline(start, end),
      ).exec();

      // Calculate median for each bucket and overall
      const calculateMedian = (values: number[]): number => {
        if (!values || values.length === 0) return 0;
        const sorted = [...values].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 === 0
          ? (sorted[mid - 1] + sorted[mid]) / 2
          : sorted[mid];
      };

      const los_bucket_summary = result[0]?.buckets || [];
      const overallStatsArray = result[0]?.overall || [];

      // Add median to each bucket
      const bucketsWithMedian = los_bucket_summary.map((bucket) => {
        const median = calculateMedian(bucket.lengthOfStayValues);
        // Remove the raw values array from the response

        return {
          ...bucket,
          medianLengthOfStay: parseFloat(median.toFixed(2)),
          avgLengthOfStay: parseFloat((bucket.avgLengthOfStay || 0).toFixed(2)),
          avgNightlyRate: parseFloat((bucket.avgNightlyRate || 0).toFixed(2)),
          totalRevenue: parseFloat((bucket.totalRevenue || 0).toFixed(2)),
        };
      });

      // Calculate overall statistics
      let overallSummary = null;
      if (overallStatsArray && overallStatsArray.length > 0) {
        const stats = overallStatsArray[0];
        const overallMedian = calculateMedian(stats.lengthOfStayValues);

        overallSummary = {
          totalRevenue: parseFloat((stats.totalRevenue || 0).toFixed(2)),
          avgNightlyRate: parseFloat((stats.avgNightlyRate || 0).toFixed(2)),
          avgLengthOfStay: parseFloat((stats.avgLengthOfStay || 0).toFixed(2)),
          medianLengthOfStay: parseFloat(overallMedian.toFixed(2)),
          minLengthOfStay: stats.minLengthOfStay || 0,
          maxLengthOfStay: stats.maxLengthOfStay || 0,
          totalReservations: stats.totalReservations || 0,
        };
      }

      return {
        buckets: bucketsWithMedian,
        overall: overallSummary,
      };
    } catch (error) {
      console.error('Error in getAllRatesMongo:', error);
      throw new InternalServerErrorException(
        'Error in getAllRatesMongo: ' + error.message,
      );
    }
  }

  async getRevenueByDayType(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    priceChoice: string = 'afterFeesNightly',
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    try {
      let query = `
        SELECT 
          br.date,
          br.date_past,
          br.booked_rate_raw,
          br.multiunit_id,
          br.current_vacancy,
          br.max_capacity,
          br.id_booked_rates,
          br.num_bookings,
          br.num_bookings_past,
          CASE 
            WHEN br.dow > 0 THEN 'Weekend'
            ELSE 'Weekday'
          END AS base_day_type,
          CASE 
            WHEN br.event > 0 THEN 'Event'
            ELSE 'Not event'
          END AS event_type,
          CASE 
            WHEN br.dow_past > 0 THEN 'Weekend'
            ELSE 'Weekday'
          END AS base_day_type_past,
          CASE 
            WHEN br.event_past > 0 THEN 'Event'
            ELSE 'Not event'
          END AS event_type_past
        FROM booked_rates br
        WHERE br.dow IS NOT NULL
      `;

      const startStr = start ? moment(start).format('YYYY-MM-DD') : null;
      const endStr = end ? moment(end).format('YYYY-MM-DD') : null;

      if (startStr && endStr) {
        query += ` AND br.date BETWEEN '${startStr}' AND '${endStr}'`;
      } else if (startStr) {
        query += ` AND br.date >= '${startStr}'`;
      } else if (endStr) {
        query += ` AND br.date <= '${endStr}'`;
      }

      if (multiunitIds && multiunitIds.length > 0) {
        const ids = multiunitIds.map((id) => `'${id}'`).join(', ');
        query += ` AND br.multiunit_id IN (${ids})`;
      }

      query += ` ORDER BY br.date DESC`;

      const results = await this.dataSource.query(query);
      const revenue_by_day_type = results.reduce(
        (acc, row) => {
          const totalUnits = row.max_capacity;
          const bookedUnits = row.num_bookings;
          const vacantUnits = totalUnits - bookedUnits;
          const bookedUnitsPast = row.num_bookings_past;
          const vacantUnitsPast = totalUnits - bookedUnitsPast;

          // Create booked and vacant rows for the current data
          const bookedRows = Array.from({ length: bookedUnits }).map(() => ({
            id: row.id_booked_rates,
            booked_rate_raw_past: row.num_bookings_past,
            total_units: row.max_capacity,
            units: 1,
            booked_rate_raw: row.booked_rate_raw,
            revenue: row.booked_rate_raw,
            date: row.date ? moment(row.date).format('YYYY-MM-DD') : null,
            day_type: `${row.base_day_type} & ${row.event_type}`,
            day: row.base_day_type,
            event: row.event_type,
            multiunit_id: row.multiunit_id,
            reservation_status: 'reserved',
          }));

          const vacantRows = Array.from({ length: vacantUnits }).map(() => ({
            id: row.id_booked_rates,
            units: 0,
            booked_rate_raw: 0,
            booked_rate_raw_past: row.num_bookings_past,
            total_units: row.max_capacity,
            revenue: 0,
            date: row.date ? moment(row.date).format('YYYY-MM-DD') : null,
            day_type: `${row.base_day_type} & ${row.event_type}`,
            day: row.base_day_type,
            event: row.event_type,
            multiunit_id: row.multiunit_id,
            reservation_status: 'vacant',
          }));

          // Create booked and vacant rows for the past data
          const bookedRowsPast = Array.from({ length: bookedUnitsPast }).map(
            () => ({
              id: row.id_booked_rates,
              booked_rate_raw_past: row.num_bookings_past,
              total_units: row.max_capacity,
              units: 1,
              booked_rate_raw: row.booked_rate_raw,
              revenue: row.booked_rate_raw,
              date: row.date_past
                ? moment(row.date_past).format('YYYY-MM-DD')
                : null,
              day_type: `${row.base_day_type_past} & ${row.event_type_past}`,
              multiunit_id: row.multiunit_id,
              reservation_status: 'reserved',
              day: row.base_day_type_past,
              event: row.event_type_past,
            }),
          );

          const vacantRowsPast = Array.from({ length: vacantUnitsPast }).map(
            () => ({
              id: row.id_booked_rates,
              units: 0,
              booked_rate_raw: 0,
              booked_rate_raw_past: row.num_bookings_past,
              total_units: row.max_capacity,
              revenue: 0,
              date: row.date_past
                ? moment(row.date_past).format('YYYY-MM-DD')
                : null,
              day_type: `${row.base_day_type_past} & ${row.event_type_past}`,
              multiunit_id: row.multiunit_id,
              reservation_status: 'vacant',
              day: row.base_day_type_past,
              event: row.event_type_past,
            }),
          );

          // Add the new rows to the corresponding 'current' and 'past' arrays
          acc.current.push(...bookedRows, ...vacantRows);
          acc.past.push(...bookedRowsPast, ...vacantRowsPast);

          return acc;
        },
        { current: [], past: [] }, // Initialize the accumulator with empty arrays
      );

      return {
        revenue_by_day_type: revenue_by_day_type.current,
        revenue_by_day_type_prior: revenue_by_day_type?.past,
      };
    } catch (error) {
      console.error('Error in getDowClassificationReport:', error);
      throw new InternalServerErrorException(
        'Error in getDowClassificationReport: ' + error.message,
      );
    }
  }

  async getLosStats(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    minLos?: number,
    maxLos?: number,
    channel?: string,
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    minLos = isNaN(Number(minLos)) ? undefined : Number(minLos);
    maxLos = isNaN(Number(maxLos)) ? undefined : Number(maxLos);

    try {
      const PROPERTY_ID =
        await this.getPropertyIdsFromMultiunitIds(multiunitIds);

      const buildDailyLosStatsPipeline = (
        rangeStart: Date,
        rangeEnd: Date,
      ): PipelineStage[] => {
        const losMatch: any = {};
        if (typeof minLos === 'number') losMatch.$gte = minLos;
        if (typeof maxLos === 'number') losMatch.$lte = maxLos;
        const channelMatch = {
          'reservationDoc.lengthOfStay': {
            $ne: null,
            ...losMatch,
          },
        };

        if (channel) {
          channelMatch['reservationDoc.channel'] = channel;
        }

        return [
          {
            $match: {
              linkedVacantPropertyId: { $in: PROPERTY_ID },
              date: { $gte: rangeStart, $lte: rangeEnd },
            },
          },
          {
            $lookup: {
              from: 'reservations',
              localField: 'reservation',
              foreignField: '_id',
              as: 'reservationDoc',
            },
          },
          { $unwind: '$reservationDoc' },
          {
            $match: channelMatch,
          },
          {
            $project: {
              date: {
                $dateToString: { format: '%Y-%m-%d', date: '$date' },
              },
              length_of_stay: '$reservationDoc.lengthOfStay',
            },
          },
          {
            $group: {
              _id: '$date',
              lengths: { $push: '$length_of_stay' },
              avg: { $avg: '$length_of_stay' },
            },
          },
          {
            $project: {
              _id: 0,
              date: '$_id',
              avg: '$avg',
              median: {
                $let: {
                  vars: {
                    sorted: {
                      $sortArray: {
                        input: '$lengths',
                        sortBy: 1,
                      },
                    },
                    count: { $size: '$lengths' },
                  },
                  in: {
                    $cond: [
                      { $eq: [{ $mod: ['$$count', 2] }, 0] }, // even
                      {
                        $avg: [
                          {
                            $arrayElemAt: [
                              '$$sorted',
                              { $subtract: [{ $divide: ['$$count', 2] }, 1] },
                            ],
                          },
                          {
                            $arrayElemAt: [
                              '$$sorted',
                              { $divide: ['$$count', 2] },
                            ],
                          },
                        ],
                      },
                      {
                        $arrayElemAt: [
                          '$$sorted',
                          { $floor: { $divide: ['$$count', 2] } },
                        ],
                      },
                    ],
                  },
                },
              },
            },
          },
          { $sort: { date: 1 } },
        ];
      };

      const los_stats = await this.ReservationMeltedModel.aggregate(
        buildDailyLosStatsPipeline(start, end),
      ).exec();

      return los_stats;
    } catch (error) {
      console.error('Error in getAllRatesMongo:', error);
      throw new InternalServerErrorException(
        'Error in getAllRatesMongo: ' + error.message,
      );
    }
  }

  async getLeadTimeStats(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    minLos?: number,
    maxLos?: number,
    channel?: string,
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    minLos = isNaN(Number(minLos)) ? undefined : Number(minLos);
    maxLos = isNaN(Number(maxLos)) ? undefined : Number(maxLos);

    try {
      const PROPERTY_ID =
        await this.getPropertyIdsFromMultiunitIds(multiunitIds);

      const buildLeadTimeStatsPipeline = (rangeStart: Date, rangeEnd: Date) => {
        const match: any = {
          linkedVacantPropertyId: { $in: PROPERTY_ID },
          date: { $gte: rangeStart, $lte: rangeEnd },
        };

        const losMatch: any = {};
        if (typeof minLos === 'number') losMatch.$gte = minLos;
        if (typeof maxLos === 'number') losMatch.$lte = maxLos;

        const pipeline: any[] = [
          { $match: match },
          {
            $lookup: {
              from: 'reservations',
              localField: 'reservation',
              foreignField: '_id',
              as: 'reservationDoc',
            },
          },
          { $unwind: '$reservationDoc' },
        ];

        const postUnwindMatch = {};

        if (Object.keys(losMatch).length > 0) {
          postUnwindMatch['reservationDoc.lengthOfStay'] = losMatch;
        }
        if (channel) {
          postUnwindMatch['reservationDoc.channel'] = channel;
        }

        if (Object.keys(postUnwindMatch).length > 0)
          pipeline.push({ $match: postUnwindMatch });

        pipeline.push(
          {
            $project: {
              date: {
                $dateToString: { format: '%Y-%m-%d', date: '$date' }, // forces desired format
              },
              lead_time_reservation: {
                $dateDiff: {
                  startDate: '$reservationDoc.reservationCreatedAt',
                  endDate: '$reservationDoc.checkInDate',
                  unit: 'day',
                },
              },
            },
          },
          {
            $match: {
              lead_time_reservation: { $gte: 0 },
              date: { $ne: null },
            },
          },
          {
            $group: {
              _id: '$date',
              meanLeadTime: { $avg: '$lead_time_reservation' },
              allLeadTimes: { $push: '$lead_time_reservation' },
            },
          },
          {
            $project: {
              _id: 0,
              date: '$_id',
              meanLeadTime: 1,
              medianLeadTime: {
                $let: {
                  vars: {
                    sorted: {
                      $sortArray: { input: '$allLeadTimes', sortBy: 1 },
                    },
                    count: { $size: '$allLeadTimes' },
                  },
                  in: {
                    $cond: [
                      { $eq: [{ $mod: ['$$count', 2] }, 0] },
                      {
                        $avg: [
                          {
                            $arrayElemAt: [
                              '$$sorted',
                              { $subtract: [{ $divide: ['$$count', 2] }, 1] },
                            ],
                          },
                          {
                            $arrayElemAt: [
                              '$$sorted',
                              { $divide: ['$$count', 2] },
                            ],
                          },
                        ],
                      },
                      {
                        $arrayElemAt: [
                          '$$sorted',
                          { $floor: { $divide: ['$$count', 2] } },
                        ],
                      },
                    ],
                  },
                },
              },
            },
          },
          { $sort: { date: 1 } },
        );

        return pipeline;
      };

      const lead_time_stats = await this.ReservationMeltedModel.aggregate(
        buildLeadTimeStatsPipeline(start, end),
      ).exec();

      return lead_time_stats;
    } catch (error) {
      console.error('Error in getAllRatesMongo:', error);
      throw new InternalServerErrorException(
        'Error in getAllRatesMongo: ' + error.message,
      );
    }
  }

  async getChannelStats(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    minLos?: number,
    maxLos?: number,
    channel?: string,
    priceChoice: string = 'afterFeesNightly',
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    minLos = isNaN(Number(minLos)) ? undefined : Number(minLos);
    maxLos = isNaN(Number(maxLos)) ? undefined : Number(maxLos);

    try {
      const PROPERTY_ID =
        await this.getPropertyIdsFromMultiunitIds(multiunitIds);

      const pipeline: any[] = [
        {
          $match: {
            linkedVacantPropertyId: { $in: PROPERTY_ID },
            date: { $gte: start, $lte: end },
            reservation: { $exists: true, $ne: null },
          },
        },
        {
          $lookup: {
            from: 'reservations',
            localField: 'reservation',
            foreignField: '_id',
            as: 'reservationDoc',
            // pipeline: [{ $match: { channel: channel } }],
          },
        },
        {
          $unwind: {
            path: '$reservationDoc',
            preserveNullAndEmptyArrays: false,
          },
        },
      ];

      // Add LOS filtering after $unwind if minLos or maxLos are provided
      if (typeof minLos === 'number' || typeof maxLos === 'number') {
        const losMatch: any = {};
        if (typeof minLos === 'number') {
          losMatch['reservationDoc.lengthOfStay'] = { $gte: minLos };
        }
        if (typeof maxLos === 'number') {
          if (losMatch['reservationDoc.lengthOfStay']) {
            losMatch['reservationDoc.lengthOfStay'].$lte = maxLos;
          } else {
            losMatch['reservationDoc.lengthOfStay'] = { $lte: maxLos };
          }
        }
        pipeline.push({ $match: losMatch });
      }

      // Apply channel filtering AFTER unwind, not in lookup
      if (channel && channel.trim()) {
        const postUnwindMatch: any = {};
        postUnwindMatch['reservationDoc.channel'] = channel;
        pipeline.push({ $match: postUnwindMatch });
      }

      // Continue with the rest of the pipeline stages
      pipeline.push(
        {
          $project: {
            channel: '$reservationDoc.channel',
            afterFeesNightly: `$reservationDoc.${priceChoice}`,
            length_of_stay: '$reservationDoc.lengthOfStay',
          },
        },
        {
          $addFields: {
            normalizedChannel: {
              $cond: {
                if: {
                  $or: [
                    { $eq: ['$channel', ''] },
                    { $eq: ['$channel', null] },
                    { $eq: ['$channel', undefined] },
                  ],
                },
                then: 'unknown',
                else: '$channel',
              },
            },
          },
        },
        {
          $group: {
            _id: '$normalizedChannel',
            totalNightlyFees: { $sum: `$${priceChoice}` },
          },
        },
        {
          $group: {
            _id: null,
            channels: {
              $push: {
                channel: '$_id',
                totalNightlyFees: '$totalNightlyFees',
              },
            },
            grandTotal: { $sum: '$totalNightlyFees' },
          },
        },
        {
          $unwind: '$channels',
        },
        {
          $project: {
            _id: 0,
            channel: '$channels.channel',
            totalNightlyFees: '$channels.totalNightlyFees',
            percentage: {
              $cond: {
                if: { $eq: ['$grandTotal', 0] },
                then: 0,
                else: {
                  $multiply: [
                    { $divide: ['$channels.totalNightlyFees', '$grandTotal'] },
                    100,
                  ],
                },
              },
            },
            grandTotal: '$grandTotal',
          },
        },
        {
          $sort: { totalNightlyFees: -1 },
        },
      );

      const result =
        await this.ReservationMeltedModel.aggregate(pipeline).exec();

      return result;
    } catch (error) {
      console.error('Error in getChannelStats:', error);
      throw new InternalServerErrorException(
        'Error in getChannelStats: ' + error.message,
      );
    }
  }

  async getRevenueByMultiUnit(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    priceChoice: string = 'afterFeesNightly',
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    try {
      let query = `
        SELECT 
          br.multiunit_id,
          ma.multi_building,
          ma.city,
          b.building_name,
          b.*,
          SUM(br.num_bookings * br.booked_rate_raw) AS revenue,
          br.max_capacity AS unit
        FROM booked_rates br
        LEFT JOIN multiunit_attributes ma ON br.multiunit_id = ma.multiunit_id
        LEFT JOIN buildings b ON b.building_name = ma.multi_building
        WHERE br.booked_rate_raw IS NOT NULL AND br.booked_rate_raw != 0
      `;

      const startStr = start ? moment(start).format('YYYY-MM-DD') : null;
      const endStr = end ? moment(end).format('YYYY-MM-DD') : null;

      if (startStr && endStr) {
        query += ` AND br.date BETWEEN '${startStr}' AND '${endStr}'`;
      } else if (startStr) {
        query += ` AND br.date >= '${startStr}'`;
      } else if (endStr) {
        query += ` AND br.date <= '${endStr}'`;
      }

      if (multiunitIds && multiunitIds.length > 0) {
        const ids = multiunitIds.map((id) => `'${id}'`).join(', ');
        query += ` AND br.multiunit_id IN (${ids})`;
      }

      query += ` GROUP BY br.multiunit_id, ma.multi_building, ma.city
        ORDER BY revenue DESC;`;

      const results = await this.dataSource.query(query);

      // Calculate total nights in date range
      const totalNights =
        startStr && endStr
          ? moment(endStr).diff(moment(startStr), 'days') + 1
          : 0;

      // Manual split configuration for 2789103
      const MANUAL_SPLITS = {
        '2789103': {
          Parkside: 8 / 16, // 8 units out of 16
          Maddox: 2 / 16, // 2 units out of 16
          Aura: 6 / 16, // 6 units out of 16
        },
      };

      // Process results and apply manual splits
      let totalRevenue = 0;
      const cityRevenueTotals = {};
      const buildingRevenueTotals = {};
      const multiunitResults = [];
      const processedResults = [];

      // Track unit counts separately to avoid double counting
      const cityUnitTotals = {};
      const buildingUnitTotals = {};
      const multiunitUnits = new Map(); // Use Map to track unique multiunit units

      // First pass: identify rows that need manual splitting
      results.forEach((row) => {
        const multiunitId = row.multiunit_id;

        if (MANUAL_SPLITS[multiunitId]) {
          // This multiunit needs manual splitting
          const originalRevenue = row.revenue;
          const splits = MANUAL_SPLITS[multiunitId];
          const originalUnits = row.unit;

          // Create separate entries for each building
          Object.entries(splits).forEach(
            ([building, ratio]: [string, number]) => {
              const splitRevenue = originalRevenue * ratio;
              const splitUnits = originalUnits * ratio;
              processedResults.push({
                multiunit_id: multiunitId,
                multi_building: building,
                city: row.city,
                revenue: splitRevenue,
                unit: splitUnits,
              });
            },
          );
        } else {
          // No manual split needed, use as-is
          processedResults.push(row);
        }
      });

      // Second pass: calculate totals from processed results
      processedResults.forEach((row) => {
        const city = row.city || 'Unknown';
        const building = row.multi_building || 'Unknown';
        const multiunitId = row.multiunit_id;

        // Calculate revenue totals
        totalRevenue += row.revenue;
        cityRevenueTotals[city] = (cityRevenueTotals[city] || 0) + row.revenue;
        buildingRevenueTotals[building] =
          (buildingRevenueTotals[building] || 0) + row.revenue;

        // Calculate unit totals - avoid double counting for multiunit
        cityUnitTotals[city] = (cityUnitTotals[city] || 0) + row.unit;
        buildingUnitTotals[building] =
          (buildingUnitTotals[building] || 0) + row.unit;

        // For multiunit units, only count each multiunit_id once
        if (!multiunitUnits.has(multiunitId)) {
          // Find the original unit count for this multiunit (before any splits)
          const originalRow = results.find(
            (r) => r.multiunit_id === multiunitId,
          );
          multiunitUnits.set(
            multiunitId,
            originalRow ? originalRow.unit : row.unit,
          );
        }

        // For multiunit results, we need to aggregate by multiunit_id
        const existingMultiunit = multiunitResults.find(
          (item) => item.name === multiunitId,
        );
        if (existingMultiunit) {
          existingMultiunit.revenue += row.revenue;
        } else {
          multiunitResults.push({
            revenue: row.revenue,
            name: multiunitId,
            unit: multiunitUnits.get(multiunitId), // Use the original unit count
          });
        }
      });

      // Calculate percentages for multiunit results
      multiunitResults.forEach((item) => {
        item.percentage =
          ((item.revenue / totalRevenue) * 100).toFixed(2) + '%';
        item.avg_revenue_per_night =
          totalNights > 0
            ? parseFloat((item.revenue / totalNights).toFixed(2))
            : 0;
      });

      // Build city and building results with percentages and unit counts
      const cityResults = Object.entries(cityRevenueTotals).map(
        ([city, revenue]: [string, number]) => ({
          revenue: revenue,
          percentage: ((revenue / totalRevenue) * 100).toFixed(2) + '%',
          name: city,
          unit: cityUnitTotals[city] || 0,
          avg_revenue_per_night:
            totalNights > 0
              ? parseFloat((revenue / totalNights).toFixed(2))
              : 0,
        }),
      );

      const buildingResults = Object.entries(buildingRevenueTotals).map(
        ([building, revenue]: [string, number]) => ({
          revenue: revenue,
          percentage: ((revenue / totalRevenue) * 100).toFixed(2) + '%',
          name: building,
          unit: buildingUnitTotals[building] || 0,
          avg_revenue_per_night:
            totalNights > 0
              ? parseFloat((revenue / totalNights).toFixed(2))
              : 0,
        }),
      );

      return {
        city: cityResults,
        building: buildingResults,
        multiunit: multiunitResults,
        total_revenue: totalRevenue,
        avg_revenue_per_night:
          totalNights > 0
            ? parseFloat((totalRevenue / totalNights).toFixed(2))
            : 0,
      };
    } catch (error) {
      console.error('Error in getRevenueByMultiUnit:', error);
      throw new InternalServerErrorException(
        'Error in getRevenueByMultiUnit: ' + error.message,
      );
    }
  }

  async getReservationStats(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    minLos?: number,
    maxLos?: number,
    channel?: string,
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    minLos = isNaN(Number(minLos)) ? undefined : Number(minLos);
    maxLos = isNaN(Number(maxLos)) ? undefined : Number(maxLos);

    try {
      const PROPERTY_ID =
        await this.getPropertyIdsFromMultiunitIds(multiunitIds);

      const buildPipeline = (
        rangeStart: Date,
        rangeEnd: Date,
        groupData?: boolean,
      ) => {
        const match: any = {
          linkedVacantPropertyId: { $in: PROPERTY_ID },
          date: { $gte: rangeStart, $lte: rangeEnd },
          reservation: { $exists: true, $ne: null },
          status: 'reserved',
        };

        const postUnwindMatch: any = {};

        // Apply LOS filtering after unwind
        if (typeof minLos === 'number' || typeof maxLos === 'number') {
          postUnwindMatch['reservationDoc.lengthOfStay'] = {};
          if (typeof minLos === 'number')
            postUnwindMatch['reservationDoc.lengthOfStay'].$gte = minLos;
          if (typeof maxLos === 'number')
            postUnwindMatch['reservationDoc.lengthOfStay'].$lte = maxLos;
        }

        if (channel) {
          postUnwindMatch['reservationDoc.channel'] = channel;
        }

        const projectStage: any = {
          _id: 1,
          property_id: '$linkedVacantPropertyId',
          date: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
          reservation_id: '$reservationDoc._id',
          num_of_guests: { $ifNull: ['$reservationDoc.numberOfGuests', 0] },
          multiunit_id: multiunitIds,
        };

        const group: any = {
          _id: '$reservation_id',
          num_of_guests: { $first: '$num_of_guests' },
          date: { $first: '$date' },
          date_created: { $first: '$date_created' },
          reservation_status: { $first: '$reservation_status' },
        };

        // Build pipeline with conditional stages
        const pipeline: any[] = [
          { $match: match },
          {
            $lookup: {
              from: 'reservations',
              localField: 'reservation',
              foreignField: '_id',
              as: 'reservationDoc',
            },
          },
          {
            $unwind: {
              path: '$reservationDoc',
              preserveNullAndEmptyArrays: true,
            },
          },
        ];

        // Add post-unwind match only if there are conditions
        if (Object.keys(postUnwindMatch).length > 0) {
          pipeline.push({ $match: postUnwindMatch });
        }

        // Add project stage
        pipeline.push({ $project: projectStage });

        // Add group stage only if groupData is true
        if (groupData) {
          pipeline.push({ $group: group });
        }

        return pipeline;
      };

      const [nights, reservations] = await Promise.all([
        this.ReservationMeltedModel.aggregate(
          buildPipeline(start, end, false),
        ).exec(),
        this.ReservationMeltedModel.aggregate(
          buildPipeline(start, end, true),
        ).exec(),
      ]);

      const totalNights = nights.length;
      const totalReservations = reservations.length;
      const sumOfReservationsGuests = reservations.reduce(
        (total, reservation) => total + reservation.num_of_guests,
        0,
      );
      const sumOfNightsGuests = nights.reduce(
        (total, reservation) => total + reservation.num_of_guests,
        0,
      );

      return {
        nights,
        reservations,
        avgGuestsPerNight: sumOfNightsGuests / totalNights,
        avgGuestsPerReservation: sumOfReservationsGuests / totalReservations,
        totalNights,
        totalReservations,
        sumOfNightsGuests,
        sumOfReservationsGuests,
      };
    } catch (error) {
      console.error('Error in getReservationStats:', error);
      throw new InternalServerErrorException(
        'Error in getReservationStats: ' + error.message,
      );
    }
  }

  async getBookingVelocityStats(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    targetStartDate?: string,
    targetEndDate?: string,
    minLos?: number,
    maxLos?: number,
    channel?: string,
  ) {
    const creationStart = new Date(startDate);
    const creationEnd = new Date(endDate);
    minLos = isNaN(Number(minLos)) ? undefined : Number(minLos);
    maxLos = isNaN(Number(maxLos)) ? undefined : Number(maxLos);

    try {
      const PROPERTY_ID =
        await this.getPropertyIdsFromMultiunitIds(multiunitIds);

      if (PROPERTY_ID.length === 0) {
        return {
          nights: [],
          totalNights: 0,
          uniqueReservations: 0,
          avgGuestsPerNight: 0,
          sumOfNightsGuests: 0,
          creationDateRange: { start: startDate, end: endDate },
          targetDateRange:
            targetStartDate && targetEndDate
              ? { start: targetStartDate, end: targetEndDate }
              : null,
          multiunitCapacityByDate: {},
        };
      }

      if (!targetStartDate || !targetEndDate) {
        throw new Error(
          'targetStartDate and targetEndDate are required for this optimized path',
        );
      }

      const targetStart = new Date(targetStartDate);
      const targetEnd = new Date(targetEndDate);

      const pipeline: any[] = [
        {
          $match: {
            linkedVacantPropertyId: { $in: PROPERTY_ID },
            date: { $gte: targetStart, $lte: targetEnd },
            // NO status filter here → includes vacant + reserved
          },
        },
        {
          $lookup: {
            from: 'listings',
            localField: 'linkedVacantPropertyId',
            foreignField: 'externalListingId',
            as: 'listingDoc',
          },
        },
        {
          $unwind: {
            path: '$listingDoc',
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $facet: {
            // Branch 1: Max capacity per multiunit per day (all units)
            capacity: [
              {
                $match: {
                  'listingDoc.parentListingId': { $ne: null },
                },
              },
              {
                $group: {
                  _id: {
                    date: {
                      $dateToString: { format: '%Y-%m-%d', date: '$date' },
                    },
                    multiunit_id: '$listingDoc.parentListingId',
                  },
                  capacity: { $sum: 1 },
                },
              },
              {
                $group: {
                  _id: '$_id.date',
                  multiunits: {
                    $push: {
                      k: { $toString: '$_id.multiunit_id' },
                      v: '$capacity',
                    },
                  },
                },
              },
              {
                $project: {
                  date: '$_id',
                  capacity: { $arrayToObject: '$multiunits' },
                },
              },
              {
                $group: {
                  _id: null,
                  capacities: { $push: { k: '$date', v: '$capacity' } },
                },
              },
              {
                $project: {
                  _id: 0,
                  multiunitCapacityByDate: { $arrayToObject: '$capacities' },
                },
              },
            ],

            // Branch 2: Booked nights details
            bookedNights: [
              {
                $match: {
                  status: 'reserved',
                  reservation: { $exists: true, $ne: null },
                },
              },
              {
                $lookup: {
                  from: 'reservations',
                  localField: 'reservation',
                  foreignField: '_id',
                  as: 'reservationDoc',
                },
              },
              {
                $unwind: {
                  path: '$reservationDoc',
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $match: {
                  'reservationDoc.reservationCreatedAt': {
                    $gte: creationStart,
                    $lte: creationEnd,
                  },
                  ...(typeof minLos === 'number' || typeof maxLos === 'number'
                    ? {
                        'reservationDoc.lengthOfStay': {
                          ...(typeof minLos === 'number'
                            ? { $gte: minLos }
                            : {}),
                          ...(typeof maxLos === 'number'
                            ? { $lte: maxLos }
                            : {}),
                        },
                      }
                    : {}),
                  ...(channel ? { 'reservationDoc.channel': channel } : {}),
                },
              },
              {
                $sort: {
                  'reservationDoc.reservationCreatedAt': 1,
                },
              },
              {
                $project: {
                  date: {
                    $dateToString: { format: '%Y-%m-%d', date: '$date' },
                  },
                  reservation_created_at: {
                    $dateToString: {
                      format: '%Y-%m-%d',
                      date: '$reservationDoc.reservationCreatedAt',
                    },
                  },
                  property_id: '$linkedVacantPropertyId',
                  num_of_guests: {
                    $ifNull: ['$reservationDoc.numberOfGuests', 0],
                  },
                  reservation_id: '$reservationDoc._id',
                  length_of_stay: {
                    $ifNull: ['$reservationDoc.lengthOfStay', 0],
                  },
                  channel: { $ifNull: ['$reservationDoc.channel', ''] },
                  multiunit_id: {
                    $ifNull: ['$listingDoc.parentListingId', null],
                  },
                },
              },
            ],
          },
        },
      ];

      const [result] =
        await this.ReservationMeltedModel.aggregate(pipeline).exec();

      const nights = result?.bookedNights || [];
      const multiunitCapacityByDate =
        result?.capacity[0]?.multiunitCapacityByDate || {};

      // Optional: Enrich each night with its multiunit's capacity
      nights.forEach((night: any) => {
        if (
          night.multiunit_id &&
          multiunitCapacityByDate[night.date]?.[night.multiunit_id]
        ) {
          night.multiunitCapacity =
            multiunitCapacityByDate[night.date][night.multiunit_id];
        } else {
          night.multiunitCapacity = null;
        }
      });

      const totalNights = nights.length;
      const uniqueReservations = new Set(
        nights.map((n: any) => n.reservation_id?.toString()).filter(Boolean),
      ).size;
      const sumOfNightsGuests = nights.reduce(
        (sum: number, n: any) => sum + (n.num_of_guests || 0),
        0,
      );
      const avgGuestsPerNight =
        totalNights > 0 ? sumOfNightsGuests / totalNights : 0;

      return {
        nights,
        totalNights,
        uniqueReservations,
        avgGuestsPerNight,
        sumOfNightsGuests,
        creationDateRange: { start: startDate, end: endDate },
        targetDateRange: { start: targetStartDate, end: targetEndDate },
        multiunitCapacityByDate,
      };
    } catch (error) {
      throw new InternalServerErrorException(
        'Error in getBookingVelocityStats: ' + error.message,
      );
    }
  }

  private toSeries = (
    rows: Array<{ date: string; channel: string; value: number }>,
  ) => {
    const byChannel: Record<
      string,
      { channel: string; data: Array<{ date: string; value: number }> }
    > = {};
    for (const r of rows) {
      if (!byChannel[r.channel])
        byChannel[r.channel] = { channel: r.channel, data: [] };
      byChannel[r.channel].data.push({ date: r.date, value: r.value });
    }
    // ensure dates are sorted inside each channel
    for (const k of Object.keys(byChannel)) {
      byChannel[k].data.sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
      );
    }
    return Object.values(byChannel);
  };

  async getChannelNightlyRates(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    minLos?: number,
    maxLos?: number,
    channel?: string,
    priceChoice: string = 'afterFeesNightly',
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    minLos = isNaN(Number(minLos)) ? undefined : Number(minLos);
    maxLos = isNaN(Number(maxLos)) ? undefined : Number(maxLos);

    try {
      const PROPERTY_ID =
        await this.getPropertyIdsFromMultiunitIds(multiunitIds);

      const buildPipeline = (rangeStart: Date, rangeEnd: Date) => {
        const losMatch: any = {};
        if (typeof minLos === 'number') losMatch.$gte = minLos;
        if (typeof maxLos === 'number') losMatch.$lte = maxLos;

        const pipeline: any[] = [
          {
            $match: {
              linkedVacantPropertyId: { $in: PROPERTY_ID },
              date: { $gte: rangeStart, $lte: rangeEnd },
              reservation: { $exists: true, $ne: null },
            },
          },
          {
            $lookup: {
              from: 'reservations',
              localField: 'reservation',
              foreignField: '_id',
              as: 'reservationDoc',
            },
          },
          {
            $unwind: {
              path: '$reservationDoc',
              preserveNullAndEmptyArrays: false,
            },
          },
        ];

        if (Object.keys(losMatch).length > 0) {
          pipeline.push({
            $match: { 'reservationDoc.lengthOfStay': losMatch },
          });
        }
        if (channel && channel.trim()) {
          const postUnwindMatch: any = {};
          postUnwindMatch['reservationDoc.channel'] = channel;
          pipeline.push({ $match: postUnwindMatch });
        }

        pipeline.push(
          {
            $project: {
              date: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
              channel: {
                $cond: [
                  {
                    $or: [
                      { $eq: ['$reservationDoc.channel', ''] },
                      { $eq: ['$reservationDoc.channel', null] },
                      { $not: ['$reservationDoc.channel'] },
                    ],
                  },
                  'unknown',
                  '$reservationDoc.channel',
                ],
              },
              nightly: { $ifNull: [`$reservationDoc.${priceChoice}`, 0] },
            },
          },
          {
            $group: {
              _id: { date: '$date', channel: '$channel' },
              value: { $avg: '$nightly' },
            },
          },
          {
            $project: {
              _id: 0,
              date: '$_id.date',
              channel: '$_id.channel',
              value: 1,
            },
          },
          { $sort: { date: 1, channel: 1 } },
        );

        return pipeline;
      };

      const avgRows = await this.ReservationMeltedModel.aggregate(
        buildPipeline(start, end),
      ).exec();

      return this.toSeries(avgRows);
    } catch (error) {
      console.error('Error in getChannelRateTimeSeries:', error);
      throw new InternalServerErrorException(
        'Error in getChannelRateTimeSeries: ' + error.message,
      );
    }
  }
  async getChannelSumRates(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    minLos?: number,
    maxLos?: number,
    channel?: string,
    priceChoice: string = 'afterFeesNightly',
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    minLos = isNaN(Number(minLos)) ? undefined : Number(minLos);
    maxLos = isNaN(Number(maxLos)) ? undefined : Number(maxLos);

    try {
      const PROPERTY_ID =
        await this.getPropertyIdsFromMultiunitIds(multiunitIds);

      const buildPipeline = (rangeStart: Date, rangeEnd: Date) => {
        const losMatch: any = {};
        if (typeof minLos === 'number') losMatch.$gte = minLos;
        if (typeof maxLos === 'number') losMatch.$lte = maxLos;

        const pipeline: any[] = [
          {
            $match: {
              linkedVacantPropertyId: { $in: PROPERTY_ID },
              date: { $gte: rangeStart, $lte: rangeEnd },
              reservation: { $exists: true, $ne: null },
            },
          },
          {
            $lookup: {
              from: 'reservations',
              localField: 'reservation',
              foreignField: '_id',
              as: 'reservationDoc',
            },
          },
          {
            $unwind: {
              path: '$reservationDoc',
              preserveNullAndEmptyArrays: false,
            },
          },
        ];

        if (Object.keys(losMatch).length > 0) {
          pipeline.push({
            $match: { 'reservationDoc.lengthOfStay': losMatch },
          });
        }

        if (channel) {
          const postUnwindMatch: any = {};
          postUnwindMatch['reservationDoc.channel'] = channel;
          pipeline.push({ $match: postUnwindMatch });
        }

        pipeline.push(
          {
            $project: {
              date: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
              channel: {
                $cond: [
                  {
                    $or: [
                      { $eq: ['$reservationDoc.channel', ''] },
                      { $eq: ['$reservationDoc.channel', null] },
                      { $not: ['$reservationDoc.channel'] },
                    ],
                  },
                  'unknown',
                  '$reservationDoc.channel',
                ],
              },
              nightly: { $ifNull: [`$reservationDoc.${priceChoice}`, 0] },
            },
          },
          {
            $group: {
              _id: { date: '$date', channel: '$channel' },
              value: { $sum: '$nightly' },
            },
          },
          {
            $project: {
              _id: 0,
              date: '$_id.date',
              channel: '$_id.channel',
              value: 1,
            },
          },
          { $sort: { date: 1, channel: 1 } },
        );

        return pipeline;
      };

      const sumRows = await this.ReservationMeltedModel.aggregate(
        buildPipeline(start, end),
      ).exec();

      return this.toSeries(sumRows);
    } catch (error) {
      console.error('Error in getChannelRateTimeSeries:', error);
      throw new InternalServerErrorException(
        'Error in getChannelRateTimeSeries: ' + error.message,
      );
    }
  }

  async getBookingVelocity(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    targetStartDate?: string,
    targetEndDate?: string,
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const targetStart = targetStartDate ? new Date(targetStartDate) : null;
    const targetEnd = targetEndDate ? new Date(targetEndDate) : null;

    try {
      const startStr = start ? moment(start).format('YYYY-MM-DD') : null;
      const endStr = end ? moment(end).format('YYYY-MM-DD') : null;
      const targetStartStr = targetStart
        ? moment(targetStart).format('YYYY-MM-DD')
        : null;
      const targetEndStr = targetEnd
        ? moment(targetEnd).format('YYYY-MM-DD')
        : null;

      let query = `
        SELECT 
          DATE(mdt.date_created) as booking_date,
          COUNT(DISTINCT mdt.reservation_id) as booking_count,
          SUM(br.booked_rate_raw) as total_revenue,
          COUNT(*) as total_nights,
          mdt.multiunit_id,
          ma.number_of_available_units as total_units,
          AVG(br.max_capacity) as max_capacity,
          SUM(s.nights_created_unit) as nights_created_unit,
          COUNT(*) / NULLIF(ma.number_of_available_units, 0) as velocity,
          DATE(mdt.date) as stay_date
        FROM mongo_daily_table mdt
        LEFT JOIN multiunit_attributes ma ON mdt.multiunit_id = ma.multiunit_id
        LEFT JOIN booked_rates br ON CONCAT(mdt.multiunit_id, '_', DATE(mdt.date)) = br.id_booked_rates
        LEFT JOIN summary s ON CONCAT(mdt.multiunit_id, '_', DATE(mdt.date)) = s.id_summary
        WHERE mdt.reservation_status = 'active'
          AND mdt.after_fees > 10
      `;

      if (startStr && endStr) {
        query += ` AND mdt.date_created >= '${startStr}' AND mdt.date_created <= '${endStr}'`;
      } else if (startStr) {
        query += ` AND mdt.date_created >= '${startStr}'`;
      } else if (endStr) {
        query += ` AND mdt.date_created <= '${endStr}'`;
      }

      if (targetStartStr && targetEndStr) {
        query += ` AND mdt.date >= '${targetStartStr}' AND mdt.date <= '${targetEndStr}'`;
      } else if (targetStartStr) {
        query += ` AND mdt.date >= '${targetStartStr}'`;
      } else if (targetEndStr) {
        query += ` AND mdt.date <= '${targetEndStr}'`;
      }

      if (multiunitIds && multiunitIds.length > 0) {
        const idList = multiunitIds.map((id) => `'${id}'`).join(', ');
        query += ` AND mdt.multiunit_id IN (${idList})`;
      }

      query += `
        GROUP BY DATE(mdt.date_created), mdt.multiunit_id, ma.number_of_available_units
        ORDER BY DATE(mdt.date_created) ASC
      `;

      console.log('Booking Velocity Query:', query);
      const results = await this.dataSource.query(query);
      console.log('Booking Velocity Results Count:', results.length);

      return results.map((row) => ({
        date: moment(row.booking_date).format('YYYY-MM-DD'),
        booking_count: parseInt(row.booking_count) || 0,
        revenue: parseFloat(row.total_revenue) || 0,
        total_nights: parseInt(row.total_nights) || 0,
        multiunit_id: row.multiunit_id,
        total_units: parseInt(row.total_units) || 0,
        max_capacity: parseFloat(row.max_capacity) || 0,
        nights_created_unit: parseFloat(row.nights_created_unit) || 0,
        velocity: parseFloat(row.velocity) || 0,
        stay_date: moment(row.stay_date).format('YYYY-MM-DD'),
      }));
    } catch (error) {
      console.error('Error in getBookingVelocity:', error);
      throw new InternalServerErrorException(
        'Error in getBookingVelocity: ' + error.message,
      );
    }
  }
}
