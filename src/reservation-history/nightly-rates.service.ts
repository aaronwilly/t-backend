import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Listing } from 'src/pms/schemas/listing.schema';
import {
  PricingParams,
  PricingParamsDocument,
} from 'src/market/schemas/price-params.schema';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

@Injectable()
export class NightlyRatesService {
  private readonly baseUrl =
    'http://pricing-api-alb-334785694.us-east-1.elb.amazonaws.com';

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    @InjectModel(Listing.name, 'listings') private listingModel: Model<Listing>,
    @InjectModel(PricingParams.name, 'listings')
    private pricingParamsModel: Model<PricingParamsDocument>,
    private readonly httpService: HttpService,
  ) {}

  // Cache for unique cities
  private citiesCache: string[] = null;
  private citiesCacheTimestamp: number = 0;
  private readonly CACHE_TTL = 60 * 60 * 1000; // 1 hour in milliseconds

  async getNightlyRates(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    city?: string,
  ) {
    try {
      // For multiple multiunit_ids, we need to use a custom approach
      if (multiunitIds && multiunitIds.length > 0) {
        // Create placeholders for all multiunit_ids
        const idList = multiunitIds.join("','");

        // Build the query with direct string interpolation for dates to avoid parameter binding issues
        let query = `
          SELECT 
            br.booked_rate_city, 
            br.nightly_rate_est_city,
            br.booked_rate_city_past, 
            br.nightly_rate_est_city_past,
            br.booked_rate, 
            br.nightly_rate_est,
            br.booked_rate_past, 
            br.nightly_rate_est_past,
            br.strong_booked_rate,
            DATE_FORMAT(br.date, '%Y-%m-%d') AS date,
            DATE_FORMAT(br.date_past, '%Y-%m-%d') AS date_past,
            br.multiunit_id,
            br.id_booked_rates,
            br.predicted_booked_rate,
            br.predicted_final_vacancy,
            br.max_capacity,
            br.booked_rate_raw_past,
            br.num_bookings_past,
            br.booked_rate_raw,
            br.num_bookings,
            (br.num_bookings * br.booked_rate_raw) as revenue,
            (br.num_bookings_past * br.booked_rate_raw_past) as revenue_past,
            br_past.predicted_booked_rate AS predicted_booked_rate_past,
            br_past.predicted_final_vacancy AS predicted_final_vacancy_past,
            br_past.max_capacity AS max_capacity_past,
            s.nights_created_city,
            s.nights_created_unit,
            s.max_capacity_unit,
            s.bookings_created_unit,
            s.pct_vacant,
            s.pct_vacant_city,
            s.expected_pct_vacant,
            (s.expected_pct_vacant + np.vacancy_diff_average) as vacancy_average,
            np.price,
            np.monthly_price,
            np.event,
            np.pricelabs_event,
            np.base_custom,
            np.base,
            np.seasonality,
            np.dow,
            np.shoulder,
            np.vacancy,
            np.dow_vacancy,
            np.event_vacancy,
            np.event_specific_vacancy,
            np.last_min,
            DATE_FORMAT(np.last_modified, '%Y-%m-%d %H:%i:%s') AS last_modified,
            COALESCE(ml.city, 'Unknown') as city,
            stnp.latest_price,
            stnp.mean,
            stnp.median,
            stnp.stdev,
            stnp.min,
            stnp.max
          FROM booked_rates br
          LEFT JOIN booked_rates br_past 
          ON br_past.id_booked_rates = CONCAT(br.multiunit_id, '_', br.date_past)
          LEFT JOIN nightly_prices np ON np.id_nightly_prices = br.id_booked_rates
          LEFT JOIN summary s ON br.id_booked_rates = s.id_summary
          LEFT JOIN mongo_listings ml ON br.multiunit_id = ml.multiunit_id
          LEFT JOIN summary summary_past ON br.date_past = summary_past.date AND br.multiunit_id = summary_past.multiunit_id
          LEFT JOIN summary_tracked_nightly_prices stnp ON br.date = stnp.tracked_date AND br.multiunit_id = stnp.multiunit_id
          WHERE br.multiunit_id IN ('${idList}')
        `;

        // Add date conditions with direct string interpolation
        if (startDate && endDate) {
          query += ` AND br.date BETWEEN '${startDate}' AND '${endDate}'`;
        } else if (startDate) {
          query += ` AND br.date >= '${startDate}'`;
        } else if (endDate) {
          query += ` AND br.date <= '${endDate}'`;
        }

        // Add city filter
        if (city) {
          query += ` AND ml.city = '${city}'`;
        }

        // Add ordering
        query += ` ORDER BY br.multiunit_id, br.date DESC`;
        const results = await this.dataSource.query(query);

        // Ensure no null/empty cities in response
        return results.map((row) => ({
          ...row,
          city: row.city || 'Unknown',
          // date: row.date ? new Date(row.date).toISOString().split('T')[0] : null,
          // date_past: row.date_past ? new Date(row.date_past).toISOString().split('T')[0] : null
        }));
      }
      // For no multiunit_id specified, use the original query builder approach
      else {
        const query = this.dataSource
          .createQueryBuilder()
          .select([
            'br.booked_rate_city',
            'br.nightly_rate_est_city',
            'br.booked_rate_city_past',
            'br.nightly_rate_est_city_past',
            'br.booked_rate',
            'br.nightly_rate_est',
            'br.booked_rate_past',
            'br.nightly_rate_est_past',
            'br.strong_booked_rate',
            `DATE_FORMAT(br.date, '%Y-%m-%d') AS date`,
            `DATE_FORMAT(br.date_past, '%Y-%m-%d') AS date_past`,
            'br.multiunit_id',
            'br.id_booked_rates',
            'br.predicted_booked_rate',
            'br.predicted_final_vacancy',
            'br.max_capacity',
            'br.booked_rate_raw_past',
            'br.booked_rate_raw',
            'br.num_bookings_past',
            'br.num_bookings',
            '(br.num_bookings * br.booked_rate_raw) AS revenue',
            '(br.num_bookings_past * br.booked_rate_raw_past) AS revenue_past',
            'br_past.predicted_booked_rate AS predicted_booked_rate_past',
            'br_past.predicted_final_vacancy AS predicted_final_vacancy_past',
            'br_past.max_capacity AS max_capacity_past',
            's.nights_created_city',
            's.nights_created_unit',
            's.max_capacity_unit',
            's.bookings_created_unit',
            's.pct_vacant',
            's.pct_vacant_city',
            's.expected_pct_vacant',
            '(s.expected_pct_vacant + np.vacancy_diff_average) as vacancy_average',
            'np.price',
            'np.monthly_price',
            'np.event',
            'np.pricelabs_event',
            'np.base_custom',
            'np.base',
            'np.seasonality',
            'np.dow',
            'np.shoulder',
            'np.vacancy',
            'np.dow_vacancy',
            'np.event_vacancy',
            'np.event_specific_vacancy',
            'np.last_min',
            `DATE_FORMAT(np.last_modified, '%Y-%m-%d %H:%i:%s') AS last_modified,`,
            "COALESCE(ml.city, 'Unknown') as city",
          ])
          .from('booked_rates', 'br')
          .leftJoin(
            'booked_rates',
            'br_past',
            `br_past.id_booked_rates = CONCAT(br.multiunit_id, '_', br.date_past)`,
          )
          .leftJoin(
            'nightly_prices',
            'np',
            'np.id_nightly_prices = br.id_booked_rates',
          )
          .leftJoin('summary', 's', 'br.id_booked_rates = s.id_summary')
          .leftJoin('mongo_listings', 'ml', 'br.multiunit_id = ml.multiunit_id')
          .orderBy('br.date', 'DESC');

        // Add date range filtering
        if (startDate && endDate) {
          query.andWhere('br.date BETWEEN :startDate AND :endDate', {
            startDate,
            endDate,
          });
        } else if (startDate) {
          query.andWhere('br.date >= :startDate', { startDate });
        } else if (endDate) {
          query.andWhere('br.date <= :endDate', { endDate });
        }

        // Add city filter
        if (city) {
          query.andWhere('ml.city = :city', { city });
        }

        const results = await query.getRawMany();

        // Ensure no null/empty cities in response
        return results.map((row) => ({
          ...row,
          city: row.city || 'Unknown',
          // date: row.date ? new Date(row.date).toISOString().split('T')[0] : null,
          // date_past: row.date_past ? new Date(row.date_past).toISOString().split('T')[0] : null,
          revenue: row.revenue ?? 0,
          revenue_past: row.revenue_past ?? 0,
        }));
      }
    } catch (error) {
      console.error('Error in getNightlyRates:', error);
      throw error;
    }
  }

  async getUniqueMultiunitIds(activePms?: any[]) {
    try {
      // If no activePms provided, return empty array
      if (!activePms || activePms.length === 0) {
        return [];
      }

      // Step 1: Fetch all externalListingIds associated with the user's active PMS (single query)
      const userListings = await this.listingModel
        .find({
          apiKey: { $in: activePms },
          typeOfUnit: { $ne: 'MTL_CHILD' },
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
      return multiunitIds.map((id) => {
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
    } catch (error) {
      console.error('Error in getUniqueMultiunitIds:', error);
      throw error;
    }
  }

  // Also add a method to get unique cities
  async getUniqueCities() {
    try {
      // Check if we have a valid cache
      const now = Date.now();
      if (
        this.citiesCache &&
        now - this.citiesCacheTimestamp < this.CACHE_TTL
      ) {
        return this.citiesCache;
      }

      // If not, fetch from database
      const query = this.dataSource
        .createQueryBuilder()
        .select('DISTINCT ml.city')
        .from('mongo_listings', 'ml')
        .where("ml.city IS NOT NULL AND ml.city != '' ")
        .orderBy('ml.city', 'ASC');

      const results = await query.getRawMany();

      // Transform results to a simple array of city names and ensure no empty strings
      const cities = results
        .map((item) => item.city)
        .filter((city) => city && city.trim() !== '');

      // Update the cache
      this.citiesCache = cities;
      this.citiesCacheTimestamp = now;

      return cities;
    } catch (error) {
      console.error('Error in getUniqueCities:', error);
      // If error, return cached value if available, otherwise throw
      if (this.citiesCache) {
        return this.citiesCache;
      }
      throw error;
    }
  }

  async getVacancyComponents(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    city?: string,
  ) {
    try {
      // Helper function to fetch and build coefficient lookup map
      const getCoefficientMap = async (uniqueMultiunitIds: string[]) => {
        const coefficientMap: Record<
          string,
          {
            integral: number;
            derivative: number;
          }
        > = {};

        // Get all unique multiunit_ids plus default
        const pricingParamClasses = [
          ...uniqueMultiunitIds,
          'gptpricing_default',
        ];

        // Fetch coefficients for all multiunit_ids and default
        const coefficients = await this.pricingParamsModel
          .find({
            pricing_param_class: { $in: pricingParamClasses },
            param: {
              $in: [
                'pid_vacancy_integral_coefficient',
                'pid_vacancy_derivative_coefficient',
              ],
            },
          })
          .lean()
          .exec();

        // First, populate defaults
        const defaultIntegral = coefficients.find(
          (c) =>
            c.pricing_param_class === 'gptpricing_default' &&
            c.param === 'pid_vacancy_integral_coefficient',
        )?.val;
        const defaultDerivative = coefficients.find(
          (c) =>
            c.pricing_param_class === 'gptpricing_default' &&
            c.param === 'pid_vacancy_derivative_coefficient',
        )?.val;

        // Initialize all multiunit_ids with defaults
        uniqueMultiunitIds.forEach((id) => {
          coefficientMap[id] = {
            integral: defaultIntegral ? parseFloat(defaultIntegral) : 1,
            derivative: defaultDerivative ? parseFloat(defaultDerivative) : 1,
          };
        });

        // Override with multiunit_id-specific values if they exist
        uniqueMultiunitIds.forEach((id) => {
          const integralCoeff = coefficients.find(
            (c) =>
              c.pricing_param_class === id &&
              c.param === 'pid_vacancy_integral_coefficient',
          )?.val;
          const derivativeCoeff = coefficients.find(
            (c) =>
              c.pricing_param_class === id &&
              c.param === 'pid_vacancy_derivative_coefficient',
          )?.val;

          if (integralCoeff) {
            coefficientMap[id].integral = parseFloat(integralCoeff);
          }
          if (derivativeCoeff) {
            coefficientMap[id].derivative = parseFloat(derivativeCoeff);
          }
        });

        return coefficientMap;
      };

      // For multiple multiunit_ids, we need to use a custom approach
      if (multiunitIds && multiunitIds.length > 0) {
        // Create placeholders for all multiunit_ids
        const idList = multiunitIds.join("','");

        // Build the query with direct string interpolation for dates to avoid parameter binding issues
        let query = `
          SELECT 
            br.multiunit_id,
            DATE_FORMAT(br.date, '%Y-%m-%d') AS date,
            np.vacancy_diff_integral,
            np.vacancy_diff_derivative,
            np.vacancy_diff_average,
            COALESCE(ml.city, 'Unknown') as city
          FROM booked_rates br
          LEFT JOIN nightly_prices np ON np.id_nightly_prices = br.id_booked_rates
          LEFT JOIN mongo_listings ml ON br.multiunit_id = ml.multiunit_id
          WHERE br.multiunit_id IN ('${idList}')
        `;

        // Add date conditions with direct string interpolation
        if (startDate && endDate) {
          query += ` AND br.date BETWEEN '${startDate}' AND '${endDate}'`;
        } else if (startDate) {
          query += ` AND br.date >= '${startDate}'`;
        } else if (endDate) {
          query += ` AND br.date <= '${endDate}'`;
        }

        // Add city filter
        if (city) {
          query += ` AND ml.city = '${city}'`;
        }

        // Add ordering
        query += ` ORDER BY br.multiunit_id, br.date DESC`;
        const results = await this.dataSource.query(query);

        // Get unique multiunit_ids from results
        const uniqueMultiunitIds: string[] = Array.from(
          new Set(
            results
              .map((row: any) => row.multiunit_id as string)
              .filter((id: string | null | undefined): id is string =>
                Boolean(id),
              ),
          ),
        );

        // Fetch coefficients
        const coefficientMap = await getCoefficientMap(uniqueMultiunitIds);

        // Ensure no null/empty cities in response and apply coefficients
        return results.map((row) => {
          const multiunitId = row.multiunit_id;
          const coefficients = coefficientMap[multiunitId] || {
            integral: 1,
            derivative: 1,
          };

          return {
            ...row,
            city: row.city || 'Unknown',
            vacancy_diff_integral:
              row.vacancy_diff_integral != null
                ? row.vacancy_diff_integral * coefficients.integral
                : row.vacancy_diff_integral,
            vacancy_diff_derivative:
              row.vacancy_diff_derivative != null
                ? row.vacancy_diff_derivative * coefficients.derivative
                : row.vacancy_diff_derivative,
          };
        });
      }
      // For no multiunit_id specified, use the original query builder approach
      else {
        const query = this.dataSource
          .createQueryBuilder()
          .select([
            'br.multiunit_id',
            `DATE_FORMAT(br.date, '%Y-%m-%d') AS date`,
            'np.vacancy_diff_integral',
            'np.vacancy_diff_derivative',
            'np.vacancy_diff_average',
            "COALESCE(ml.city, 'Unknown') as city",
          ])
          .from('booked_rates', 'br')
          .leftJoin(
            'nightly_prices',
            'np',
            'np.id_nightly_prices = br.id_booked_rates',
          )
          .leftJoin('mongo_listings', 'ml', 'br.multiunit_id = ml.multiunit_id')
          .orderBy('br.multiunit_id', 'ASC')
          .addOrderBy('br.date', 'DESC');

        // Add date range filtering
        if (startDate && endDate) {
          query.andWhere('br.date BETWEEN :startDate AND :endDate', {
            startDate,
            endDate,
          });
        } else if (startDate) {
          query.andWhere('br.date >= :startDate', { startDate });
        } else if (endDate) {
          query.andWhere('br.date <= :endDate', { endDate });
        }

        // Add city filter
        if (city) {
          query.andWhere('ml.city = :city', { city });
        }

        const results = await query.getRawMany();

        // Get unique multiunit_ids from results
        const uniqueMultiunitIds: string[] = Array.from(
          new Set(
            results
              .map((row: any) => row.multiunit_id as string)
              .filter((id: string | null | undefined): id is string =>
                Boolean(id),
              ),
          ),
        );

        // Fetch coefficients
        const coefficientMap = await getCoefficientMap(uniqueMultiunitIds);

        // Ensure no null/empty cities in response and apply coefficients
        return results.map((row) => {
          const multiunitId = row.multiunit_id;
          const coefficients = coefficientMap[multiunitId] || {
            integral: 1,
            derivative: 1,
          };

          return {
            ...row,
            city: row.city || 'Unknown',
            vacancy_diff_integral:
              row.vacancy_diff_integral != null
                ? row.vacancy_diff_integral * coefficients.integral
                : row.vacancy_diff_integral,
            vacancy_diff_derivative:
              row.vacancy_diff_derivative != null
                ? row.vacancy_diff_derivative * coefficients.derivative
                : row.vacancy_diff_derivative,
          };
        });
      }
    } catch (error) {
      console.error('Error in getVacancyComponents:', error);
      throw error;
    }
  }

  async getVacancyFactors(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
  ) {
    try {
      // Return empty array if no multiunit_ids provided
      if (!multiunitIds || multiunitIds.length === 0) {
        return [];
      }

      // Take the first multiunit_id if multiple are provided
      const multiunitId = multiunitIds[0];

      // Build the payload for the external API
      const payload = {
        multiunit_id: multiunitId,
        start_date: startDate,
        end_date: endDate,
      };

      // Make the POST request to the external API
      const response = await firstValueFrom(
        this.httpService.post(`${this.baseUrl}/get_vacancy_factors`, payload, {
          timeout: 20000,
          headers: {
            'Content-Type': 'application/json',
          },
        }),
      );

      // Return the data from the external API response
      return response.data?.json_data || [];
    } catch (error) {
      console.error('Error in getVacancyFactors:', error);
      throw error;
    }
  }
}
