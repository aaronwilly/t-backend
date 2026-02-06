import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ReservationMelted } from 'src/pms/schemas/reservation-melted.schema';
import { Reservation } from 'src/pms/schemas/reservation.schema';
import { Listing } from 'src/pms/schemas/listing.schema';

interface ReservationResult {
  propertyId?: string;
  linkedVacantPropertyId?: string;
  date?: Date;
  status?: string;
  reservation?: {
    nightlyRate?: number;
    priceClient?: number;
    afterFeesNightly?: number;
    lengthOfStay?: number;
    channel?: string;
  };
}

interface DateGroup {
  date: string | null;
  nightly_rate: number;
  client_price: number;
  reservation_status: string;
  channel: string;
  length_of_stay: number;
  after_fees_nightly: number;
  child_count: number;
  total_nightly_rate: number;
  total_client_price: number;
  total_after_fees_nightly: number;
  count: number;
}

export interface ChannelFrequency {
  [channel: string]: number;
}

export interface ProcessedResult {
  multiunit_id: string;
  property_id: string;
  date: string | null;
  nightly_rate: number;
  client_price: number;
  reservation_status: string;
  channel: string;
  length_of_stay: number;
  after_fees_nightly: number;
  city: string;
  child_count: number;
  total_nightly_rate: number;
  total_client_price: number;
  total_after_fees_nightly: number;
  channel_frequencies?: ChannelFrequency;
}

@Injectable()
export class PerformanceHistoryService {
  constructor(
    @InjectModel(ReservationMelted.name, 'listings')
    private reservationMeltedModel: Model<ReservationMelted>,
    @InjectModel(Reservation.name, 'listings')
    private reservationModel: Model<Reservation>,
    @InjectModel(Listing.name, 'listings') private listingModel: Model<Listing>,
  ) {}

  // Cache for unique cities
  private citiesCache: string[] = null;
  private citiesCacheTimestamp: number = 0;
  private readonly CACHE_TTL = 60 * 60 * 1000; // 1 hour in milliseconds

  async getPerformanceHistory(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    city?: string,
  ): Promise<ProcessedResult[]> {
    try {
      // Start with a basic filter for active status
      // const filter: any = { status: 'reserved' };
      const filter: any = {};

      // Add date range filters if provided
      if (startDate || endDate) {
        filter.date = {};
        if (startDate) {
          filter.date.$gte = new Date(startDate);
        }
        if (endDate) {
          filter.date.$lte = new Date(endDate);
        }
      }

      let results = [];
      let expandedMultiunitIds = [...(multiunitIds || [])];
      let listings = [];

      // If multiunitIds are provided, check for MTL listings and their children
      if (multiunitIds && multiunitIds.length > 0) {
        // Query the listings collection to find MTL listings and their children
        const listingsQuery: any = {
          $or: [
            { externalListingId: { $in: multiunitIds } },
            { parentListingId: { $in: multiunitIds } },
          ],
        };

        // Add city filter to the listings query if provided
        if (city) {
          listingsQuery['address.city'] = city;
        }

        listings = await this.listingModel
          .find(listingsQuery)
          .select('externalListingId parentListingId typeOfUnit')
          .lean()
          .exec();

        // Find MTL parent listings
        const mtlParents = listings.filter((x) => x.typeOfUnit === 'MTL');

        // If we found MTL parents, get all their children
        if (mtlParents.length > 0) {
          const mtlParentIds = mtlParents.map(
            (parent) => parent.externalListingId,
          );

          // Find all child listings for these MTL parents
          const childListingsQuery: any = {
            parentListingId: { $in: mtlParentIds },
          };

          // Add city filter to child listings query if provided
          if (city) {
            childListingsQuery['address.city'] = city;
          }

          const childListings = await this.listingModel
            .find(childListingsQuery)
            .select('externalListingId')
            .lean()
            .exec();

          // Add child listing IDs to our expanded list
          const childIds = childListings.map(
            (child) => child.externalListingId,
          );
          expandedMultiunitIds = [
            ...new Set([
              ...expandedMultiunitIds.filter((x) => !mtlParentIds.includes(x)),
              ...childIds,
            ]),
          ];
        }
      }

      // Create a flexible OR query to match IDs in different fields/formats
      const orConditions = [
        { propertyId: { $in: expandedMultiunitIds } }, // Exact match
        { linkedVacantPropertyId: { $in: expandedMultiunitIds } },
      ];

      // Add the OR conditions to our filter
      filter.$or = orConditions;

      // Get results using standard find approach
      results = await this.reservationMeltedModel
        .find(filter)
        .populate('reservation')
        .sort({ propertyId: 1, date: 1 })
        .lean()
        .exec();

      const processedResults = this.aggregateResultsByParent(listings, results);

      return processedResults;
    } catch (error) {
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
        .select(
          'externalListingId name nickname address parentExternalId typeOfUnit',
        )
        .lean()
        .exec();

      if (userListings.length === 0) {
        return [];
      }
      const mtl = userListings.filter((x) => x.typeOfUnit === 'MTL');

      const externalListingIds = [
        ...new Set(userListings.map((l) => l.externalListingId)),
      ];

      // Query reservationMelted
      const reservationData = await this.reservationMeltedModel
        .aggregate([
          {
            $match: {
              $or: [{ linkedVacantPropertyId: { $in: externalListingIds } }],
            },
          },
          {
            $group: {
              _id: null,
              linkedPropertyIds: { $addToSet: '$linkedVacantPropertyId' },
            },
          },
        ])
        .exec();

      let resultIds: string[] = [];
      if (reservationData.length > 0) {
        const linkedPropertyIds = (
          reservationData[0].linkedPropertyIds as unknown[]
        ).filter(Boolean) as string[];
        resultIds = [...new Set(linkedPropertyIds)];
      }

      // Map listings
      const listingMap = Object.fromEntries(
        userListings.map((l) => [l.externalListingId, l]),
      );

      // Filter only parent listings
      const filteredResultIds = resultIds.filter((id) => {
        const listing = listingMap[id];
        return (
          listing && listing.externalListingId === listing.parentExternalId
        );
      });

      // Map to response
      const mappedResults = filteredResultIds.map((id) => {
        const listing = listingMap[id] || {
          name: 'Unknown',
          nickname: '',
          address: { city: '', state: '' },
          typeOfUnit: 'Unknown',
        };

        return {
          id,
          name: listing.name || 'Unknown',
          nickname: listing.nickname || '',
          location: listing.address
            ? `${listing.address.city || ''}, ${listing.address.state || ''}`
            : '',
          propertyId: id,
          typeOfUnit: listing.typeOfUnit || 'Unknown',
        };
      });

      // Add MTL listings
      const mtlResults = mtl.map((listing) => ({
        id: listing.externalListingId,
        name: listing.name || 'Unknown',
        nickname: listing.nickname || '',
        location: listing.address
          ? `${listing.address.city || ''}, ${listing.address.state || ''}`
          : '',
        propertyId: listing.externalListingId,
        typeOfUnit: 'MTL',
      }));

      // Combine and deduplicate
      const combinedResults = [...mappedResults];
      mtlResults.forEach((mtlListing) => {
        if (!combinedResults.some((r) => r.id === mtlListing.id)) {
          combinedResults.push(mtlListing);
        }
      });

      return combinedResults;
    } catch (error) {
      console.error('Error in getUniqueMultiunitIds:', error);
      throw error;
    }
  }

  async getReservationDetails(
    multiunitIds?: string[],
    startDate?: string,
    endDate?: string,
    limit: number = 20,
    skip: number = 0,
  ) {
    try {
      // Build the initial match stage for the pipeline
      const initialMatch: any = {};

      // Add multiunitId filter if provided
      if (multiunitIds && multiunitIds.length > 0) {
        initialMatch.$or = [
          { propertyId: { $in: multiunitIds } },
          { linkedVacantPropertyId: { $in: multiunitIds } },
        ];
      }

      // Start building the pipeline
      const pipeline = [] as any[];

      // Add initial match stage if we have filters
      if (Object.keys(initialMatch).length > 0) {
        pipeline.push({ $match: initialMatch });
      }

      // Lookup reservation details
      pipeline.push({
        $lookup: {
          from: 'reservations',
          localField: 'reservation',
          foreignField: '_id',
          as: 'reservationDetails',
        },
      });

      // Unwind reservation details
      pipeline.push({
        $unwind: {
          path: '$reservationDetails',
          preserveNullAndEmptyArrays: false,
        },
      });

      // Date range filter: Find all reservations that overlap with the date range
      // checkin <= date_range_end AND checkout >= date_range_start
      if (startDate || endDate) {
        const dateConditions = [];

        if (startDate) {
          dateConditions.push({
            'reservationDetails.checkOutDate': { $gte: new Date(startDate) },
          });
        }

        if (endDate) {
          dateConditions.push({
            'reservationDetails.checkInDate': { $lte: new Date(endDate) },
          });
        }

        // Add date filter with explicit $and operator
        if (dateConditions.length > 0) {
          pipeline.push({
            $match: {
              $and: dateConditions,
            },
          });
        }
      }

      // Group by reservation ID to get unique reservations with all required fields
      pipeline.push({
        $group: {
          _id: '$reservationDetails.reservationId',
          propertyId: { $first: '$propertyId' },
          linkedVacantPropertyId: { $first: '$linkedVacantPropertyId' },
          checkInDate: { $first: '$reservationDetails.checkInDate' },
          checkOutDate: { $first: '$reservationDetails.checkOutDate' },
          afterFeesNightly: { $first: '$reservationDetails.afterFeesNightly' },
          afterFees: { $first: '$reservationDetails.afterFees' },
          lengthOfStay: { $first: '$reservationDetails.lengthOfStay' },
          reservationCreatedAt: {
            $first: '$reservationDetails.reservationCreatedAt',
          },
          channel: { $first: '$reservationDetails.channel' },
          channelReservationId: {
            $first: '$reservationDetails.channelReservationId',
          },
        },
      });

      // Add field for lookup
      pipeline.push({
        $addFields: {
          propertyIdForLookup: {
            $ifNull: ['$propertyId', '$linkedVacantPropertyId'],
          },
        },
      });

      // Lookup property details from listings collection
      pipeline.push({
        $lookup: {
          from: 'listings',
          let: { propertyId: '$propertyIdForLookup' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: ['$externalListingId', '$$propertyId'],
                },
              },
            },
            {
              $project: {
                _id: 0,
                name: 1,
                nickname: 1,
                'address.city': 1,
                'address.state': 1,
              },
            },
          ],
          as: 'propertyDetails',
        },
      });

      // Extract first property detail or use default
      pipeline.push({
        $addFields: {
          propertyDetails: {
            $ifNull: [
              { $arrayElemAt: ['$propertyDetails', 0] },
              {
                name: 'Unknown',
                nickname: '',
                address: { city: '', state: '' },
              },
            ],
          },
        },
      });

      // Sort by afterFeesNightly in descending order
      pipeline.push({ $sort: { afterFeesNightly: -1 } });

      // Add pagination
      pipeline.push({ $skip: skip });
      pipeline.push({ $limit: limit });

      // Project final fields for the response
      pipeline.push({
        $project: {
          _id: 0,
          reservation_id: '$_id',
          property_id: '$propertyIdForLookup',
          property_name: '$propertyDetails.name',
          property_nickname: '$propertyDetails.nickname',
          property_location: {
            $concat: [
              { $ifNull: ['$propertyDetails.address.city', 'Unknown'] },
              {
                $cond: [
                  {
                    $and: [
                      { $ne: ['$propertyDetails.address.city', ''] },
                      { $ne: ['$propertyDetails.address.state', ''] },
                    ],
                  },
                  ', ',
                  '',
                ],
              },
              { $ifNull: ['$propertyDetails.address.state', ''] },
            ],
          },
          check_in_date: '$checkInDate',
          check_out_date: '$checkOutDate',
          after_fees_nightly: { $ifNull: ['$afterFeesNightly', 0] },
          after_fees: { $ifNull: ['$afterFees', 0] },
          length_of_stay: { $ifNull: ['$lengthOfStay', 0] },
          lead_time: {
            $ifNull: [
              {
                $divide: [
                  { $subtract: ['$checkInDate', '$reservationCreatedAt'] },
                  1000 * 60 * 60 * 24, // Convert milliseconds to days
                ],
              },
              0,
            ],
          },
          channel: { $ifNull: ['$channel', ''] },
          channel_reservation_id: { $ifNull: ['$channelReservationId', ''] },
        },
      });

      // Execute the pipeline
      const reservations =
        await this.reservationMeltedModel.aggregate(pipeline);

      // Count total for pagination
      const countPipeline = [...pipeline];
      countPipeline.splice(countPipeline.length - 3, 3); // Remove skip, limit, project
      countPipeline.push({ $count: 'total' } as any);

      const totalResults =
        await this.reservationMeltedModel.aggregate(countPipeline);
      const total = totalResults.length > 0 ? totalResults[0].total : 0;

      return {
        data: reservations,
        pagination: {
          total,
          limit,
          skip,
          pages: Math.ceil(total / limit),
        },
      };
    } catch (error) {
      throw error;
    }
  }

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

      // Use aggregation to get unique cities from the listings collection
      const cities = await this.listingModel
        .aggregate([
          {
            $match: {
              'address.city': {
                $exists: true,
                $ne: null,
                $not: { $eq: '' },
              },
            },
          },
          {
            $group: {
              _id: '$address.city',
            },
          },
          {
            $sort: { _id: 1 },
          },
        ])
        .exec();

      // Return a simple array of city names, filtering out any remaining empty strings
      const cityList = cities
        .map((item) => item._id)
        .filter((city) => city && city.trim() !== '');

      // Update the cache
      this.citiesCache = cityList;
      this.citiesCacheTimestamp = now;

      return cityList;
    } catch (error) {
      console.error('Error in getUniqueCities:', error);
      // If error, return cached value if available, otherwise throw
      if (this.citiesCache) {
        return this.citiesCache;
      }
      throw error;
    }
  }

  private aggregateResultsByParent(
    listings: any[],
    results: ReservationResult[],
  ): ProcessedResult[] {
    // Step 1: Add parent_id to each result
    const resultsWithParent = results.map((result) => {
      const propertyId = result.propertyId || result.linkedVacantPropertyId;
      const parentListing = listings.find(
        (x) => x.externalListingId === propertyId,
      );
      return {
        ...result,
        parent_id: parentListing?.parentListingId || propertyId,
      };
    });

    // Step 2: Group by parent_id
    const groupedByParent = resultsWithParent.reduce<
      Record<string, (ReservationResult & { parent_id: string })[]>
    >((acc, result) => {
      const parentId = result.parent_id;
      if (!acc[parentId]) {
        acc[parentId] = [];
      }
      acc[parentId].push(result);
      return acc;
    }, {});

    // Step 3 & 4: Process each group and calculate averages
    const processedResults: ProcessedResult[] = [];

    Object.entries(groupedByParent).forEach(([parentId, groupResults]) => {
      // Calculate channel frequencies for this parent's children
      const channelFrequencies = this.calculateChannelFrequencies(groupResults);

      // Group by date first
      const groupedByDate = groupResults.reduce<Record<string, DateGroup>>(
        (acc, result) => {
          const date = result.date
            ? new Date(result.date).toISOString().split('T')[0]
            : null;
          if (!acc[date]) {
            acc[date] = {
              date,
              nightly_rate: 0,
              client_price: 0,
              reservation_status: result.status || 'reserved',
              channel: result.reservation?.channel || '',
              length_of_stay: 0,
              after_fees_nightly: 0,
              child_count: 0,
              total_nightly_rate: 0,
              total_client_price: 0,
              total_after_fees_nightly: 0,
              count: 0,
            };
          }

          // Sum up the values
          acc[date].total_nightly_rate += result.reservation?.nightlyRate || 0;
          acc[date].total_client_price += result.reservation?.priceClient || 0;
          acc[date].total_after_fees_nightly +=
            result.reservation?.afterFeesNightly || 0;
          acc[date].length_of_stay += result.reservation?.lengthOfStay || 0;
          acc[date].count++;

          return acc;
        },
        {},
      );

      // Calculate averages for each date and add to processed results
      Object.values(groupedByDate).forEach((dateGroup) => {
        processedResults.push({
          multiunit_id: parentId,
          property_id: parentId,
          date: dateGroup.date,
          nightly_rate:
            dateGroup.count > 0
              ? dateGroup.total_nightly_rate / dateGroup.count
              : 0,
          client_price:
            dateGroup.count > 0
              ? dateGroup.total_client_price / dateGroup.count
              : 0,
          reservation_status: dateGroup.reservation_status,
          channel: dateGroup.channel,
          length_of_stay:
            dateGroup.count > 0
              ? dateGroup.length_of_stay / dateGroup.count
              : 0,
          after_fees_nightly:
            dateGroup.count > 0
              ? dateGroup.total_after_fees_nightly / dateGroup.count
              : 0,
          city: 'Unknown', // This will be populated from propertyDetails in the main function
          child_count: dateGroup.count,
          total_nightly_rate: dateGroup.total_nightly_rate,
          total_client_price: dateGroup.total_client_price,
          total_after_fees_nightly: dateGroup.total_after_fees_nightly,
          channel_frequencies: channelFrequencies, // Add channel frequencies to each result
        });
      });
    });

    return processedResults;
  }

  /**
   * Calculates the frequency of channels from a group of reservation results
   * @param results Array of reservation results to analyze
   * @returns Object with channel names as keys and their frequencies as values
   */
  private calculateChannelFrequencies(
    results: ReservationResult[],
  ): ChannelFrequency {
    const channelCounts: ChannelFrequency = {};

    // Count occurrences of each channel
    results.forEach((result) => {
      const channel = result.reservation?.channel || 'Unknown';
      channelCounts[channel] = (channelCounts[channel] || 0) + 1;
    });

    return channelCounts;
  }
}
