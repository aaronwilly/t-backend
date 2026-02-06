import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Listing } from 'src/pms/schemas/listing.schema';

@Injectable()
export class StayRatesService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    @InjectModel(Listing.name, 'listings') private listingModel: Model<Listing>,
  ) {}

  async getStayRates(
    propertyIds?: string[],
    startDate?: string,
    endDate?: string,
    minLos?: number,
    maxLos?: number,
    city?: string,
  ) {
    try {
      // For multiple propertyIds, we need to use a custom approach
      if (propertyIds && propertyIds.length > 0) {
        // Create placeholders for all propertyIds
        const idList = propertyIds.join("','");

        // Build the query with direct string interpolation for dates to avoid parameter binding issues
        let query = `
            SELECT 
            sr.*,
            DATE_FORMAT(sr.start_date, '%Y-%m-%d') AS start_date,
            DATE_FORMAT(sr.end_date, '%Y-%m-%d') AS end_date,
            DATE_FORMAT(sr.last_modified, '%Y-%m-%d %H:%i:%s') AS last_modified,
            COALESCE(sr.staging_price, 0) AS hostaway_price,
            COALESCE(ml.city, 'Unknown') as city,
            ROUND(COALESCE(br.strong_booked_rate, 0), 2) AS strong_booked_rate,
            ROUND(COALESCE(br.booked_rate, 0), 2) AS booked_rate,
            ROUND(COALESCE(br.booked_rate_raw, 0), 2) AS booked_rate_raw,
            ROUND(COALESCE(br.booked_rate_vacancy_adjusted, 0), 2) AS booked_rate_vacancy_adjusted
          FROM fspPricingMelted sr
          LEFT JOIN mongo_listings ml ON sr.property_id = ml.multiunit_id
          LEFT JOIN booked_rates br 
            ON br.id_booked_rates = CONCAT(sr.property_id, '_', DATE(sr.start_date))
          WHERE sr.property_id IN ('${idList}')
        `;

        // Add date conditions with direct string interpolation
        if (startDate && endDate) {
          query += ` AND sr.start_date BETWEEN '${startDate}' AND '${endDate}'`;
        } else if (startDate) {
          query += ` AND sr.start_date >= '${startDate}'`;
        } else if (endDate) {
          query += ` AND sr.start_date <= '${endDate}'`;
        }

        // Add LOS filter conditions
        if (minLos !== undefined) {
          query += ` AND sr.los >= ${minLos}`;
        }
        if (maxLos !== undefined) {
          query += ` AND sr.los <= ${maxLos}`;
        }

        // Add city filter
        if (city) {
          query += ` AND ml.city = '${city}'`;
        }

        // Add ordering
        query += ` ORDER BY sr.property_id, sr.start_date, sr.los`;

        const results = await this.dataSource.query(query);

        // const ids = ['2789103'];
        // const losIdList = ids.join("','");
        // let losQuery = `
        //     SELECT
        //     sr.*,
        //     DATE_FORMAT(sr.start_date, '%Y-%m-%d') AS start_date,
        //     DATE_FORMAT(sr.end_date, '%Y-%m-%d') AS end_date,
        //     DATE_FORMAT(sr.last_modified, '%Y-%m-%d %H:%i:%s') AS last_modified,
        //     COALESCE(sr.staging_price, 0) AS hostaway_price,
        //     COALESCE(ml.city, 'Unknown') as city,
        //     ROUND(COALESCE(br.strong_booked_rate, 0), 2) AS strong_booked_rate,
        //     ROUND(COALESCE(br.booked_rate, 0), 2) AS booked_rate,
        //     ROUND(COALESCE(br.booked_rate_raw, 0), 2) AS booked_rate_raw,
        //     ROUND(COALESCE(br.booked_rate_vacancy_adjusted, 0), 2) AS booked_rate_vacancy_adjusted
        //   FROM fspPricingMelted sr
        //   LEFT JOIN mongo_listings ml ON sr.property_id = ml.multiunit_id
        //   LEFT JOIN booked_rates br
        //     ON br.id_booked_rates = CONCAT(sr.property_id, '_', DATE(sr.start_date))
        //   WHERE sr.property_id = '2789103'
        // `;

        // // // Add date conditions with direct string interpolation
        // if (startDate && endDate) {
        //   losQuery += ` AND sr.start_date BETWEEN '${startDate}' AND '${endDate}'`;
        // } else if (startDate) {
        //   losQuery += ` AND sr.start_date >= '${startDate}'`;
        // } else if (endDate) {
        //   losQuery += ` AND sr.start_date <= '${endDate}'`;
        // }
        // if (city) {
        //   losQuery += ` AND ml.city = '${city}'`;
        // }
        // losQuery += ` ORDER BY sr.property_id, sr.start_date, sr.los`;

        // const losResults = await this.dataSource.query(losQuery);

        // console.log(losResults);

        // Ensure no null/empty cities in response
        return results.map((row) => ({
          ...row,
          city: row.city || 'Unknown',
        }));
      }
      // For no propertyId specified, use the query builder approach
      else {
        const query = this.dataSource
          .createQueryBuilder()
          .select('sr')
          .addSelect("DATE_FORMAT(sr.start_date, '%Y-%m-%d')", 'start_date')
          .addSelect("DATE_FORMAT(sr.end_date, '%Y-%m-%d')", 'end_date')
          .addSelect(
            "DATE_FORMAT(sr.last_modified, '%Y-%m-%d %H:%i:%s')",
            'last_modified',
          )
          .addSelect("COALESCE(ml.city, 'Unknown')", 'city')
          .addSelect('COALESCE(sr.staging_price, 0)', 'hostaway_price')
          .addSelect(
            'ROUND(COALESCE(br.strong_booked_rate, 0), 2)',
            'strong_booked_rate',
          )
          .addSelect('ROUND(COALESCE(br.booked_rate, 0), 2)', 'booked_rate')
          .addSelect(
            'ROUND(COALESCE(br.booked_rate_raw, 0), 2)',
            'booked_rate_raw',
          )
          .addSelect(
            'ROUND(COALESCE(br.booked_rate_vacancy_adjusted, 0), 2)',
            'booked_rate_vacancy_adjusted',
          )
          .from('fspPricingMelted', 'sr')
          .leftJoin('mongo_listings', 'ml', 'sr.property_id = ml.multiunit_id')
          .leftJoin(
            'booked_rates',
            'br',
            `br.id_booked_rates = CONCAT(sr.property_id, '_', DATE(sr.start_date))`,
          )
          .orderBy('sr.property_id', 'ASC')
          .addOrderBy('sr.start_date', 'ASC')
          .addOrderBy('sr.los', 'ASC');

        // Add date range filtering
        if (startDate && endDate) {
          query.andWhere('sr.start_date BETWEEN :startDate AND :endDate', {
            startDate,
            endDate,
          });
        } else if (startDate) {
          query.andWhere('sr.start_date >= :startDate', { startDate });
        } else if (endDate) {
          query.andWhere('sr.start_date <= :endDate', { endDate });
        }

        // Add LOS filter conditions
        if (minLos !== undefined) {
          query.andWhere('sr.los >= :minLos', { minLos });
        }
        if (maxLos !== undefined) {
          query.andWhere('sr.los <= :maxLos', { maxLos });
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
        }));
      }
    } catch (error) {
      console.error('Error in getStayRates:', error);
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
          active: true,
        })
        .select('externalListingId name nickname address parentExternalId')
        .lean()
        .exec();

      // Extract just the IDs and remove the debug console.log
      if (userListings.length === 0) {
        return [];
      }

      // Step 2: Create a unique array of listing IDs
      const externalListingIds = [
        ...new Set(userListings.map((listing) => listing.externalListingId)),
      ];

      // Step 3: Build a SQL query to fetch matching property_ids
      const idList = externalListingIds.map((id) => `'${id}'`).join(',');
      const query = `SELECT DISTINCT property_id FROM fspPricingMelted WHERE property_id IN (${idList}) AND property_id IS NOT NULL`;
      const results = await this.dataSource.query(query);

      // Transform results to a simple array of property_ids
      const propertyIds = results.map((item) => item.property_id);

      // If no matching property_ids, return empty array
      if (propertyIds.length === 0) {
        return [];
      }

      // Create a lookup map for quick access to listing details
      const listingMap = {};
      userListings.forEach((listing) => {
        listingMap[listing.externalListingId] = listing;
      });

      // Map propertyIds to listing details
      return propertyIds.map((id) => {
        // Find the listing by matching externalListingId
        const listing = userListings.find(
          (l) => l.externalListingId === id,
        ) || {
          name: 'Unknown',
          nickname: '',
          address: { city: '', state: '' },
        };

        return {
          id: id,
          name: listing.name || 'Unknown',
          nickname: listing.nickname || '',
          location: listing.address
            ? `${listing.address.city || ''}, ${listing.address.state || ''}`
            : '',
          property_id: id,
        };
      });
    } catch (error) {
      console.error('Error in getUniqueMultiunitIds:', error);
      throw error;
    }
  }

  // Cache for unique cities
  private citiesCache: string[] = null;
  private citiesCacheTimestamp: number = 0;
  private readonly CACHE_TTL = 60 * 60 * 1000; // 1 hour in milliseconds

  // Add a method to get unique cities for filtering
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
        .innerJoin('fspPricingMelted', 'sr', 'sr.property_id = ml.multiunit_id')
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

  async getGlobalMinMaxPct(
    propertyId?: string[],
    startDate?: string,
    endDate?: string,
  ) {
    type GlobalMinMaxResult = {
      id: string;
      start_date: string;
      property_id: string;
      los: number;
      price: number;
      global_minimum: number;
      global_maximum: number;
    };
    type GroupedByLosItem = {
      property_id: string;
      los: number;
      global_minimum: number;
      global_maximum: number;
      min_price_count: number;
      max_price_count: number;
      total_price_count: number;
    };

    const isNearMin = (price: number, globalMin: number): boolean => {
      return Math.abs(price - globalMin) <= globalMin * 0.02; // within 2%
    };

    const isNearMax = (price: number, globalMax: number): boolean => {
      return Math.abs(price - globalMax) <= globalMax * 0.02; // within 2%
    };

    try {
      // Validate input
      if (!propertyId || propertyId.length === 0) {
        throw new Error('Property IDs are required');
      }
      if (!startDate || !endDate) {
        throw new Error('Both startDate and endDate are required');
      }

      if (typeof propertyId === 'string') {
        propertyId = [propertyId];
      }

      const query = `
      SELECT
      id,
      DATE_FORMAT(fsp.start_date, '%Y-%m-%d') AS start_date,
      property_id,
      los,
      price,
      global_minimum,
      global_maximum
      FROM fspPricingMelted fsp 
      WHERE fsp.property_id IN ('${propertyId.join("','")}')
      AND fsp.los <= '30'
      AND fsp.start_date BETWEEN '${startDate}' AND '${endDate}'`;

      const result: GlobalMinMaxResult[] = await this.dataSource.query(query);

      const groupedByLos: Record<string, GroupedByLosItem> = {};

      for (const item of result) {
        if (
          typeof item.price !== 'number' ||
          typeof item.global_minimum !== 'number' ||
          typeof item.global_maximum !== 'number'
        )
          continue; // Skip if any of these are not numbers

        // Ensure prices are a number
        const price = Number(item.price.toFixed(2));
        const globalMin = Number(item.global_minimum.toFixed(2));
        const globalMax = Number(item.global_maximum.toFixed(2));

        const pairKey = `${item.property_id}_${item.los}`;

        // Set the los as key and set the losItem if it doesn't exist
        if (!groupedByLos[pairKey]) {
          groupedByLos[pairKey] = {
            property_id: item.property_id,
            los: item.los,
            global_minimum: item.global_minimum,
            global_maximum: item.global_maximum,
            min_price_count: 0,
            max_price_count: 0,
            total_price_count: 0,
          };
        }

        // make this condition true if the price is 2% of the global min or max
        // Consider anything withi 2% of the global min or max to be hitting it
        if (isNearMin(price, globalMin)) {
          groupedByLos[pairKey].min_price_count++;
        }
        if (isNearMax(price, globalMax)) {
          groupedByLos[pairKey].max_price_count++;
        }
        // accumulate total price
        groupedByLos[pairKey].total_price_count++;
      }

      // Calculate percentages for each los
      const data = Object.values(groupedByLos).map((losItem) => {
        const { total_price_count, max_price_count, min_price_count } = losItem;
        const min_percent =
          Number(((min_price_count / total_price_count) * 100).toFixed(2)) || 0;
        const max_percent =
          Number(((max_price_count / total_price_count) * 100).toFixed(2)) || 0;
        return {
          ...losItem,
          min_percent,
          max_percent,
        };
      });

      return data;
    } catch (error) {
      console.error('Error in getGlobalMinMaxPct:', error);
      throw error;
    }
  }
}
