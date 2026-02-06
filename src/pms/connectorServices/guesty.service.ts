import { Injectable, BadRequestException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom, lastValueFrom } from 'rxjs';
import { InjectModel } from '@nestjs/mongoose';
import { Listing, ListingDocument } from '../schemas/listing.schema';
import mongoose, { Model } from 'mongoose';
import { ApiKey, ApiKeyNames } from 'src/apikey/schemas/apikey.schema';
import { User } from 'src/users/schemas/user.schema';
import {
  Reservation,
  ReservationDocument,
  ReservationTypeNames,
} from '../schemas/reservation.schema';
import {
  MultiUnitPricing,
  MultiUnitPricingDocument,
} from 'src/market/schemas/multiunit-pricing.schema';
// import { convertToKebabCase } from 'src/helpers/converters';
import { City, CityDocument } from '../schemas/city.schema';
import * as crypto from 'crypto';
import { keys } from '../../configs/keys';
import { ReservationMelted } from '../schemas/reservation-melted.schema';
import {
  countDays,
  formatDateToYYYYMMDD,
  generateDates,
  generateTwoYearsFromNow,
} from 'src/utils/generateDates';

const guestyConfirmStatuses = ['confirmed'];

@Injectable()
export class GuestyService {
  private static readonly encryptionKey: string = keys.guestyTokenEncryptionKey;
  private readonly encryptionKey: string;

  constructor(
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<ListingDocument>,
    @InjectModel(Reservation.name, 'listings')
    private reservationModel: Model<ReservationDocument>,
    @InjectModel(MultiUnitPricing.name, 'listings')
    private multiUnitPricingModel: Model<MultiUnitPricingDocument>,
    @InjectModel(City.name, 'listings')
    private cityModel: Model<CityDocument>,
    @InjectModel(ApiKey.name, 'listings')
    private apikeyModel: Model<ApiKey>,
    @InjectModel(ReservationMelted.name, 'listings')
    private reservationMeltedModel: Model<ReservationMelted>,
    private httpService: HttpService,
  ) {
    this.encryptionKey = GuestyService.encryptionKey;
  }

  /**
   * Retrieves listings from Guesty API with optional time filtering
   * @param accessToken
   * @param skip Pagination offset
   * @param minutesAgo Optional - only filters if provided
   */
  async getListings(
    accessToken: string,
    skip: number = 0,
    minutesAgo?: number,
  ): Promise<any> {
    const url = new URL('https://open-api.guesty.com/v1/listings');
    url.searchParams.append('limit', '100');
    url.searchParams.append('skip', skip.toString());

    // Add time filter only if minutesAgo is provided
    if (minutesAgo !== undefined) {
      const updatedSince = new Date(
        Date.now() - minutesAgo * 60000,
      ).toISOString();
      url.searchParams.append(
        'filters',
        JSON.stringify([
          {
            field: 'updatedAt',
            operator: '$gt',
            value: updatedSince,
          },
        ]),
      );
    }

    const headers = {
      accept: 'application/json',
      authorization: `Bearer ${accessToken}`,
      'Cache-control': 'no-cache',
    };

    return this.fetchWithRetry(url.toString(), headers, 5, 5000, false);
  }

  /**
   * Synchronize listings from Guesty into our MongoDB.
   * If listing exists, update it. If not, create a new one.
   * @param accessToken The Guesty access token
   * @param owner The owner (User document or ObjectId)
   * @param apiKey The apiKey (ApiKey document or ObjectId)
   * @returns {Promise<void>}
   */
  async syncListingsFromGuesty({
    accessToken,
    owner,
    apiKey,
    minutesAgo, // Optional parameter
  }: {
    accessToken: string;
    owner: User | mongoose.Types.ObjectId;
    apiKey: ApiKey | mongoose.Types.ObjectId;
    minutesAgo?: number;
  }): Promise<void> {
    console.log('Syncing listings from Guesty...');
    const limit = 100;
    let skip = 0;
    let totalFetched = 0;
    let totalCount = 0;
    const allListings = [];

    do {
      const data = await this.getListings(accessToken, skip, minutesAgo);
      console.log('Fetched data:', allListings.length);
      if (!totalCount) {
        totalCount = data.count;
      }

      if (!Array.isArray(data.results)) {
        throw new BadRequestException('Invalid guesty response for listings.');
      }

      allListings.push(...data.results);
      totalFetched += data.results.length;
      skip += limit;
    } while (totalFetched < totalCount);

    // Get clusers
    const clusterIds = await this.assignClusterIdsToListings({
      listings: allListings.map((listing) => ({
        lat: listing.address?.lat,
        lng: listing.address?.lng,
        _id: listing._id,
      })),
      maxDiameter: 1,
      owner: owner,
    });

    // Prepare bulk operations for listings
    const listingBulkOps = allListings.map((listing) => {
      const clusterId = clusterIds.get(listing._id);
      console.log('Cluster ID:', clusterId);
      const filter = {
        pms: ApiKeyNames.Guesty,
        externalListingId: listing._id,
        owner: owner,
      };

      const updateData: Partial<Listing> = {
        owner: owner as User,
        apiKey: apiKey as ApiKey,
        pms: ApiKeyNames.Guesty,
        externalListingId: listing._id,
        name: listing.title,
        description: listing.publicDescription?.['en'] || '',
        propertyType: listing.propertyType,
        address: {
          street: listing.address?.street,
          city: listing.address?.city,
          state: listing.address?.state,
          zipcode: listing.address?.zipcode,
          country: listing.address?.country,
          countryCode: listing.address?.countryCode,
        },
        latitude: listing.address?.lat,
        longitude: listing.address?.lng,
        pricePerNight: listing.prices?.basePrice,
        currency: listing.prices?.currency,
        monthlyPriceFactor: listing.prices?.monthlyPriceFactor,
        weeklyPriceFactor: listing.prices?.weeklyPriceFactor,
        maxGuests: listing.accommodates,
        bedrooms: listing.bedrooms,
        beds: listing.beds,
        bathrooms: listing.bathrooms,
        images: (listing.pictures || [])
          .map((pic) => pic.original)
          .filter(Boolean),
        amenities: listing.amenities || [],
        cancellationPolicy: listing.terms?.cancellation,
        houseRules: listing.houseRules?.['en'] || '',
        checkInTime: parseInt(listing.defaultCheckInTime?.split(':')[0]) || 15,
        checkOutTime:
          parseInt(listing.defaultCheckOutTime?.split(':')[0]) || 11,
        minimumNights: listing.terms?.minNights,
        maximumNights: listing.terms?.maxNights,
        ...(listing.type == 'MTL_CHILD'
          ? {
              parentListingId: listing?.mtl?.p,
            }
          : {}),
        typeOfUnit: listing.type,
        createdAt: listing?.createdAt,
        instantBookable: listing.pms?.automation?.autoList?.active || false,
        starRating: listing.starRating,
        externalListingUrls: listing.integrations?.map((e) => {
          return {
            source: e.externalUrl?.startsWith('https://www.airbnb.com/')
              ? 'airbnb'
              : e.externalUrl?.startsWith('https://www.vrbo.com/')
                ? 'vrbo'
                : e.platform,
            url: e.externalUrl,
          };
        }),
        accountId: listing.accountId,
        isVirtual: listing.isVirtual,
        nickname: listing.nickname,
        isListed: listing.isListed,
        roomType: listing.roomType,
        bedType: listing.bedType,
        areaSquareFeet: listing.areaSquareFeet,
        timezone: listing.timezone,
        netIncomeFormula: listing.netIncomeFormula,
        commissionFormula: listing.commissionFormula,
        commissionTaxPrecentage: listing.commissionTaxPrecentage,
        active: listing.active,

        // New fields
        listedCleaningCost: listing.prices?.cleaningFee,
        ...(clusterId !== undefined ? { clusterId: `${clusterId}` } : {}),
      };

      // Only set `parentExternalId` if it is null or does not exist
      const updateQuery = {
        $set: updateData,
        $setOnInsert: {
          parentExternalId: listing._id,
        },
      };

      return {
        updateOne: {
          filter,
          update: updateQuery,
          upsert: true,
        },
      };
    });

    // Execute bulk operations
    if (listingBulkOps.length > 0) {
      await this.listingModel.bulkWrite(listingBulkOps);
    }
  }
  async assignClusterIdsToListings({
    listings,
    maxDiameter = 1,
    owner,
  }: {
    listings: { lat?: number; lng?: number; _id }[];
    maxDiameter?: number;
    owner: User | mongoose.Types.ObjectId;
  }): Promise<Map<string, number>> {
    const listingsWithCoords = listings.filter(
      (l) => l?.lat !== undefined && l?.lng !== undefined,
    );

    const coordinates = listingsWithCoords.map((l) => [l!.lng, l!.lat]);

    const guestyIdToClusterId = new Map<string, number>();

    if (coordinates.length === 0) return guestyIdToClusterId;

    try {
      const existingClusters = await this.listingModel
        .find({
          owner,
          'clusterId.0': { $exists: true },
        })
        .select('longitude latitude clusterId')
        .exec();

      const preAssignedClusters = existingClusters
        .map((l) => {
          if (!l.clusterId?.length) return null;
          return [l.longitude, l.latitude, parseInt(l.clusterId[0], 10)];
        })
        .filter(Boolean);

      const response = await lastValueFrom(
        this.httpService.post(`${keys.pricingAppBaseUrl}/api/geo-clustering`, {
          coordinates,
          pre_assigned_clusters: preAssignedClusters,
          max_diameter: maxDiameter,
        }),
      );

      const clusterData = response.data;

      const indexToClusterMap = new Map<number, number>();
      clusterData.clusters.forEach((cluster) => {
        cluster.listings.forEach((item) => {
          indexToClusterMap.set(item.id, cluster.cluster_id);
        });
      });

      listingsWithCoords.forEach((l, idx) => {
        const clusterId = indexToClusterMap.get(idx);
        if (clusterId !== undefined) {
          guestyIdToClusterId.set(l._id, clusterId);
        }
      });
    } catch (err) {
      console.error('Geo clustering failed:', err);
    }

    return guestyIdToClusterId;
  }

  async fetchWithRetry(
    url: string,
    headers: any,
    retries: number = 5,
    delay: number = 5000,
    throwErrors: boolean = true,
    method: string = 'GET', // Default to GET for backward compatibility
    data?: any, // Optional payload for non-GET requests
    validateResponse?: (data: any) => boolean, // New validation function
    timeout: number = 30000,
  ): Promise<any> {
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        let response;
        switch (method.toUpperCase()) {
          case 'GET':
            response = await firstValueFrom(
              this.httpService.get(url, {
                headers,
                timeout: timeout,
              }),
            );
            break;
          case 'PUT':
            response = await firstValueFrom(
              this.httpService.put(url, data, {
                headers,
                timeout: timeout,
              }),
            );
            break;
          case 'POST':
            response = await firstValueFrom(
              this.httpService.post(url, data, {
                headers,
                timeout: timeout,
              }),
            );
            break;
          case 'DELETE':
            response = await firstValueFrom(
              this.httpService.delete(url, {
                headers,
                timeout: timeout,
                data: data, // Some APIs accept body in DELETE requests
              }),
            );
            break;
          case 'PATCH':
            response = await firstValueFrom(
              this.httpService.patch(url, data, {
                headers,
                timeout: timeout,
              }),
            );
            break;
          default:
            throw new Error(`Unsupported HTTP method: ${method}`);
        }

        const responseData = response.data;

        // Check if the response data is invalid
        if (validateResponse && !validateResponse(responseData)) {
          throw new Error(`Invalid response: ${responseData}`);
        }

        return responseData;
      } catch (error) {
        console.error(
          `Attempt ${attempt} failed:`,
          error?.response?.data || error.message,
        );

        if (attempt === retries) {
          if (throwErrors) {
            console.error(`Failed after ${retries} attempts:`, error.message);
            throw error; // Throw the error if configured to do so
          }
          return null;
        }

        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  /**
   * Retrieves reservations from Guesty API with optional time filtering
   * @param accessToken
   * @param skip
   * @param minutesAgo Optional - only filters if provided
   */
  async getReservations(
    accessToken: string,
    skip: number = 0,
    minutesAgo?: number, // Truly optional parameter
  ): Promise<any> {
    // Base date range (2 years in future)
    const futureDate = new Date();
    futureDate.setFullYear(futureDate.getFullYear() + 2);
    const formattedDate = futureDate.toISOString();

    // Base filter - always applied
    const filters: any[] = [
      {
        field: 'checkIn',
        operator: '$lt',
        value: formattedDate,
      },
    ];

    // Conditional time filter - ONLY added when minutesAgo exists
    if (minutesAgo !== undefined) {
      const updatedSince = new Date(
        Date.now() - minutesAgo * 60000,
      ).toISOString();
      filters.push({
        field: 'updatedAt',
        operator: '$gt',
        value: updatedSince,
      });
    }

    const url = `https://open-api.guesty.com/v1/reservations?limit=100&skip=${skip}&fields=${encodeURIComponent(fields)}&filters=${encodeURIComponent(JSON.stringify(filters))}`;

    const headers = {
      accept: 'application/json',
      authorization: `Bearer ${accessToken}`,
      'Cache-control': 'no-cache',
    };

    return this.fetchWithRetry(url, headers, 5, 5000, false);
  }

  /**
   * Retrieves the Guesty account ID using the access token
   * @param accessToken
   * @returns {Promise<string>}
   * @throws {BadRequestException}
   **/
  async getGuestyAccountId(accessToken: string): Promise<string> {
    const url = 'https://open-api.guesty.com/v1/accounts/me';
    const headers = {
      accept: 'application/json',
      authorization: `Bearer ${accessToken}`,
      'Cache-control': 'no-cache',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.get(url, { headers }),
      );
      return response.data?._id;
    } catch (error) {
      throw new BadRequestException('Failed to retrieve Guesty account ID.');
    }
  }

  /**
   * Unified sync method that handles both full and incremental syncs
   */
  async syncReservationsFromGuesty({
    accessToken,
    owner,
    apiKey,
    minutesAgo, // Optional parameter
  }: {
    accessToken: string;
    owner: User | mongoose.Types.ObjectId;
    apiKey: ApiKey | mongoose.Types.ObjectId;
    minutesAgo?: number; // Not required
  }): Promise<void> {
    const limit = 100;
    let skip = 0;
    let totalFetched = 0;
    let totalCount = 0;

    do {
      const data = await this.getReservations(
        accessToken,
        skip,
        minutesAgo, // Pass through (will be undefined if not provided)
      );

      if (!totalCount && data?.count) {
        totalCount = data.count;
      }

      if (!Array.isArray(data?.results)) {
        // console.log(data);
        console.log('DATA');
      } else {
        const reservations = data.results;
        totalFetched += reservations.length;

        // Prepare bulk operations for the current batch
        const bulkOps = [];

        for (const reservation of reservations) {
          // Get listing data first then update reservation info
          const listing = await this.listingModel.findOne({
            externalListingId: reservation.listingId || '',
          });

          const filter = {
            pms: ApiKeyNames.Guesty,
            id: reservation._id,
            owner: owner,
          };

          const mappedData = guestyDataMapping(reservation);
          const updateData: Partial<Reservation> = {
            ...mappedData,
            owner: owner as User,
            apiKey: apiKey as ApiKey,
            pms: ApiKeyNames.Guesty,
          };

          bulkOps.push({
            updateOne: {
              filter,
              update: {
                $set: updateData,
                $setOnInsert: {
                  priceSyncOn: listing?.enablePriceSync || false,
                },
              },
              upsert: true,
            },
          });
        }

        // Save the current batch to MongoDB
        if (bulkOps.length > 0) {
          await this.reservationModel.bulkWrite(bulkOps);
          console.log(
            `Processed ${totalFetched} out of ${totalCount} reservations in this batch.`,
          );
        }
      }

      // Move to the next batch
      skip += limit;
    } while (totalFetched < totalCount);

    // Guesty property_launch_date update
    await this.propertyLaunchDateUpdate({
      owner: owner,
      apiKey,
    });

    // Create vacant reservations
    await this.createVacantReservationMelted({
      owner: owner as User,
      apiKey: apiKey as ApiKey,
      pms: ApiKeyNames.Guesty,
    });

    // Update all the reservations
    await this.updateMeltedReservation({
      owner: owner as User,
      apiKey: apiKey as ApiKey,
      pms: ApiKeyNames.Guesty,
      reservationStatus: {
        $in: ['active', 'confirmed'],
      },
    });

    // Update all the block reservations
    await this.updateMultiCalendarBlocks({
      owner: owner as User,
      apiKey: apiKey as ApiKey,
      accessToken: accessToken,
    });

    // Update all the block reservations
    await this.updateMeltedBlockReservation({
      owner: owner as User,
      apiKey: apiKey as ApiKey,
    });

    // Alert for multi unit not assisnted to sub unit
    await this.alertUnassignedMultiUnit({
      owner: owner as User,
      apiKey: apiKey as ApiKey,
    });
    console.log('All reservations have been processed.');
  }

  // return duplicate properties
  async getDuplicateProperties({
    owner,
    // apiKey,
  }: {
    owner: User | mongoose.Types.ObjectId;
    // apiKey?: ApiKey | mongoose.Types.ObjectId;
  }) {
    const duplicateProperties = await this.listingModel.find(
      {
        $expr: { $ne: ['$externalListingId', '$parentExternalId'] },
        owner,
        // ...(apiKey
        //   ? {
        //       apiKey: apiKey,
        //     }
        //   : {}),
      },
      {
        externalListingId: 1,
        parentExternalId: 1,
        _id: 0,
      },
    );
    return duplicateProperties;
  }

  // Guesty multiunit update
  async subUnitCountUpdate({
    owner,
    apiKey,
  }: {
    owner: User | mongoose.Types.ObjectId;
    apiKey: ApiKey | mongoose.Types.ObjectId;
  }) {
    // Get all listings with parentListingId
    const childUnits = await this.listingModel.find({
      typeOfUnit: 'MTL_CHILD',
      apiKey: apiKey,
      owner: owner,
    });

    const parentCount = {};

    // Only process if there are child units
    if (childUnits.length > 0) {
      childUnits.forEach((listing) => {
        if (listing.typeOfUnit === 'MTL_CHILD') {
          const parentId = listing.parentListingId;
          if (parentId) {
            parentCount[parentId] = (parentCount[parentId] || 0) + 1;
          }
        }
      });

      // Update parent listings if we found any relationships
      if (Object.keys(parentCount).length > 0) {
        Object.entries(parentCount).forEach(async ([key, data]) => {
          await this.listingModel.updateOne(
            { externalListingId: key, owner: owner, apiKey: apiKey },
            { $set: { numberOfUnits: data } },
          );
        });
      }
    }

    await this.listingModel.updateMany(
      {
        typeOfUnit: 'MTL_CHILD',
        owner: owner,
        apiKey: apiKey,
      },
      {
        numberOfUnits: 0,
      },
    );
    await this.listingModel.updateMany(
      {
        typeOfUnit: 'SINGLE',
        owner: owner,
        apiKey: apiKey,
      },
      {
        numberOfUnits: 1,
      },
    );
  }
  // Guesty property_launch_date update
  async propertyLaunchDateUpdate({
    owner,
    apiKey,
  }: {
    owner: User | mongoose.Types.ObjectId;
    apiKey: ApiKey | mongoose.Types.ObjectId;
  }) {
    try {
      const duplicateListing = await this.getDuplicateProperties({
        owner: owner,
      });
      // Aggregate earliest checkInDate per propertyId
      const earliestDates = await this.listingModel.aggregate([
        {
          $match: {
            owner: owner, // Filter listings by owner
          },
        },
        {
          $lookup: {
            from: 'reservations', // The collection to join with
            localField: 'externalListingId', // Field from the listings collection
            foreignField: 'propertyId', // Field from the reservations collection
            as: 'reservations', // The array field to add to the listing documents
          },
        },
        {
          $unwind: {
            path: '$reservations',
            preserveNullAndEmptyArrays: true, // Ensure listings without reservations are included
          },
        },
        {
          $group: {
            _id: '$externalListingId', // Group by externalListingId
            earliestCheckIn: { $min: '$reservations.checkInDate' }, // Get the earliest check-in date from reservations
            propertyLaunchDate: { $first: '$propertyLaunchDate' }, // Retain the propertyLaunchDate from the listing
          },
        },
        {
          $project: {
            _id: { $toString: '$_id' }, // Convert ObjectId to string
            earliestCheckIn: {
              $cond: {
                // Determine the effective earliest date
                if: {
                  $and: [
                    { $ne: ['$propertyLaunchDate', null] }, // Check if propertyLaunchDate exists
                    {
                      $or: [
                        { $lt: ['$propertyLaunchDate', '$earliestCheckIn'] }, // If propertyLaunchDate is earlier
                        { $eq: ['$earliestCheckIn', null] }, // Or if there's no reservation
                      ],
                    },
                  ],
                },
                then: '$propertyLaunchDate', // Use propertyLaunchDate if condition is met
                else: '$earliestCheckIn', // Otherwise, use earliestCheckIn
              },
            },
          },
        },
      ]);

      function findEarliestCheckIn(propertyId, data, parentData) {
        // Find all parentExternalIds that match the given propertyId
        const matchingParentIds = parentData
          .filter((parent) => parent.parentExternalId === propertyId)
          .map((parent) => parent.externalListingId);

        // If no matches found, return null or handle accordingly
        if (matchingParentIds.length === 0) {
          return null;
        }

        // Find all earliestCheckIn dates for the matching parentIds
        const earliestCheckIns = data
          .filter(
            (item) =>
              matchingParentIds.includes(item._id) || item._id === propertyId,
          )
          .map((item) => {
            return {
              date: new Date(item.earliestCheckIn),
              propertyId: item._id,
            };
          });
        // If no earliestCheckIns found, return null or handle accordingly
        if (
          earliestCheckIns.length === 0 ||
          earliestCheckIns.filter((e) => e.date.getTime() != 0).length === 0
        ) {
          return null;
        }

        // Find the earliest date among the retrieved dates
        const earliestDate = new Date(
          Math.min(
            ...earliestCheckIns
              .filter((e) => e.date.getTime() != 0)
              .map((e) => e.date.getTime()),
          ),
        );

        return earliestDate.toISOString(); // Return the earliest date in ISO format
      }

      // Update each listing with the earliest date
      for (const { _id: propertyId, earliestCheckIn } of earliestDates) {
        // Will return the earliest check-in date for the given propertyId
        const parentLaunchDate = findEarliestCheckIn(
          propertyId,
          earliestDates,
          duplicateListing,
        );
        if (parentLaunchDate || earliestCheckIn) {
          await this.listingModel.updateMany(
            {
              externalListingId: propertyId,
              owner: owner,
              apiKey: apiKey,
              propertyLaunchDate: { $in: [null, undefined] }, // Matches null OR non-existent fields
            },
            {
              $set: { propertyLaunchDate: parentLaunchDate || earliestCheckIn },
            },
          );
        }
      }

      console.log('Successfully updated propertyLaunchDate for all listings.');
    } catch (error) {
      console.error('Error updating listings:', error);
    }
  }

  // Create vacant reservation melted
  async createVacantReservationMelted({
    owner,
    apiKey,
    pms,
  }: {
    owner: User | mongoose.Types.ObjectId;
    apiKey: ApiKey | mongoose.Types.ObjectId;
    pms: ApiKeyNames;
  }) {
    // delete all listings
    await this.reservationMeltedModel.deleteMany({
      owner,
      apiKey,
      pms,
    });

    console.log('Insert vacant reservations started:');

    // Process listings in batches to avoid memory issues
    const LISTING_BATCH_SIZE = 100; // Process 100 listings at a time
    let skip = 0;
    let totalProcessed = 0;
    let hasMore = true;

    while (hasMore) {
      const listingBatch = await this.listingModel
        .find(
          {
            owner,
            apiKey,
            pms,
            typeOfUnit: { $ne: 'MTL' },
            $expr: { $eq: ['$externalListingId', '$parentExternalId'] },
          },
          {
            externalListingId: 1,
            propertyLaunchDate: 1,
            aptEndDate: 1,
          },
        )
        .skip(skip)
        .limit(LISTING_BATCH_SIZE)
        .lean(); // Use lean() for better memory performance

      if (!listingBatch || listingBatch.length === 0) {
        break;
      }

      const vacantReservations = [];
      for (const element of listingBatch) {
        if (element.propertyLaunchDate) {
          const allDates = generateDates(
            element.propertyLaunchDate.toString(),
            element?.aptEndDate?.toString() || generateTwoYearsFromNow(),
          );
          for (const date of allDates) {
            vacantReservations.push({
              owner,
              apiKey,
              pms,
              status: 'vacant',
              date: date,
              linkedVacantPropertyId: element.externalListingId,
            });
          }
        }
      }

      // Insert this batch
      try {
        if (vacantReservations.length > 0) {
          await this.reservationMeltedModel.insertMany(vacantReservations, {
            ordered: false,
          });
          console.log(
            `Inserted ${vacantReservations.length} vacant reservations for ${listingBatch.length} listings`,
          );
        }
      } catch (error) {
        if (error.code === 11000) {
          console.log('Duplicate keys found in batch, skipping them.');
        } else {
          console.error('Error inserting batch:', error);
        }
      }

      totalProcessed += listingBatch.length;
      skip += LISTING_BATCH_SIZE;
      hasMore = listingBatch.length === LISTING_BATCH_SIZE;
    }

    console.log(
      `Insert vacant reservations finished! Total listings processed: ${totalProcessed}`,
    );
    return 'Vacant reservations created successfully';
  }

  async getMultiUnitListings({
    owner,
  }: {
    owner?: User | mongoose.Types.ObjectId;
  }) {
    return await this.listingModel.aggregate([
      {
        $match: {
          ...(owner
            ? {
                owner,
              }
            : {}),
          typeOfUnit: 'MTL',
        },
      },
      {
        $project: {
          externalListingId: 1,
        },
      },
      {
        $lookup: {
          from: 'listings', // Ensure this matches your MongoDB collection name
          localField: 'externalListingId',
          foreignField: 'parentListingId',
          as: 'childListings',
          pipeline: [
            {
              $project: {
                externalListingId: 1,
              },
            },
          ],
        },
      },
    ]);
  }

  findDuplicateProperty = (
    propertyId: string,
    duplicateProperties: Listing[],
  ) => {
    const parentListingId = duplicateProperties.find(
      (property) => property.externalListingId === propertyId,
    )?.parentExternalId;
    return parentListingId ? parentListingId : propertyId;
  };
  findLinkedProperty(
    propertyId: string,
    duplicateProperties: Listing[],
    multiUnits,
    dataKey = 'linkedVacantPropertyId',
  ): any {
    const linkedUnit = multiUnits.find(
      (unit) => unit.externalListingId === propertyId,
    );

    if (linkedUnit) {
      // If linkedUnit is found, create an $or query with linkedUnit and its childListings
      const linkedProperties = [
        this.findDuplicateProperty(
          linkedUnit.externalListingId,
          duplicateProperties,
        ),
        ...linkedUnit.childListings.map((child) =>
          this.findDuplicateProperty(
            child.externalListingId,
            duplicateProperties,
          ),
        ),
      ];

      return {
        $or: linkedProperties.map((id) => ({ [dataKey]: id })),
      };
    }

    return {
      [dataKey]: this.findDuplicateProperty(propertyId, duplicateProperties),
    };
  }
  // Create vacant reservation melted
  async updateMeltedReservation({
    owner,
    apiKey,
    pms,
    reservationStatus = 'confirmed',
    customReservations = null,
  }: {
    owner: User | mongoose.Types.ObjectId;
    apiKey: ApiKey | mongoose.Types.ObjectId;
    pms: ApiKeyNames;
    reservationStatus?: any;
    customReservations?: ReservationDocument[] | null;
  }) {
    const duplicateProperties = await this.getDuplicateProperties({
      owner,
    });
    const multiUnits = await this.getMultiUnitListings({
      owner,
    });

    // Filter out overbooked reservations from both customReservations and database query
    const filteredCustomReservations = customReservations
      ? customReservations.filter(
          (reservation: Reservation) =>
            !reservation.isOverbooked &&
            reservation.reservationStatus === 'active',
        )
      : null;

    // If using custom reservations, process them all at once (they're already in memory)
    if (filteredCustomReservations) {
      await this.processMeltedReservationBatch(
        filteredCustomReservations,
        owner,
        apiKey,
        pms,
        duplicateProperties,
        multiUnits,
      );
      return 'Melted reservations updated successfully';
    }

    // Process reservations from DB in batches to avoid memory issues
    const RESERVATION_BATCH_SIZE = 500; // Process 500 reservations at a time
    let skip = 0;
    let totalProcessed = 0;
    let hasMore = true;

    while (hasMore) {
      // Load reservations in batches using lean() for better memory performance
      const reservationBatch = await this.reservationModel
        .find(
          {
            owner,
            reservationStatus,
            attributeType: ReservationTypeNames.reservation,
            isOverbooked: { $ne: true },
          },
          {
            checkInDate: 1,
            checkOutDate: 1,
            _id: 1,
            propertyId: 1,
            reservationId: 1,
          },
        )
        .skip(skip)
        .limit(RESERVATION_BATCH_SIZE)
        .lean(); // Use lean() to get plain objects and reduce memory

      if (!reservationBatch || reservationBatch.length === 0) {
        break;
      }

      await this.processMeltedReservationBatch(
        reservationBatch,
        owner,
        apiKey,
        pms,
        duplicateProperties,
        multiUnits,
      );

      totalProcessed += reservationBatch.length;
      console.log(`Processed ${totalProcessed} reservations so far...`);

      skip += RESERVATION_BATCH_SIZE;
      hasMore = reservationBatch.length === RESERVATION_BATCH_SIZE;
    }

    console.log(
      `Total melted reservations processing completed: ${totalProcessed} reservations`,
    );
    return 'Melted reservations updated successfully';
  }

  // Helper method to process a batch of reservations
  private async processMeltedReservationBatch(
    reservations: any[],
    owner: User | mongoose.Types.ObjectId,
    apiKey: ApiKey | mongoose.Types.ObjectId,
    pms: ApiKeyNames,
    duplicateProperties: any[],
    multiUnits: any[],
  ) {
    const meltedReservations = [];

    for (const element of reservations) {
      // Get checkin date
      const startDateOfCheckin = new Date(
        this.adjustDate(element.checkInDate, 20),
      );
      // Get checkout date - 1 day
      const endDateOfCheckin = new Date(
        this.adjustDate(element.checkOutDate, 14),
      );

      const allDates = generateDates(
        startDateOfCheckin.toString(),
        endDateOfCheckin.toString(),
      );

      for (const date of allDates) {
        meltedReservations.push({
          meltedReservationId: `${element.propertyId}-${date}`,
          reservationId: element.reservationId,
          _id: element._id || element,
          propertyId: element.propertyId,
          date: date,
        });
      }
    }

    console.log(
      `Melted Reservations in this batch: ${meltedReservations.length}`,
    );

    // Process bulk writes in smaller chunks
    const BULK_WRITE_BATCH_SIZE = 1000;
    for (let i = 0; i < meltedReservations.length; i += BULK_WRITE_BATCH_SIZE) {
      const chunk = meltedReservations.slice(i, i + BULK_WRITE_BATCH_SIZE);
      const bulkUpdateOperations = chunk.map((meltedReservation) => ({
        updateOne: {
          filter: {
            owner,
            apiKey,
            pms,
            status: 'vacant',
            date: meltedReservation.date,
            ...this.findLinkedProperty(
              meltedReservation.propertyId,
              duplicateProperties,
              multiUnits,
            ),
          },
          update: {
            $set: {
              reservation: meltedReservation._id,
              reservationId: meltedReservation.reservationId,
              status: 'reserved',
              propertyId: meltedReservation.propertyId,
            },
          },
        },
      }));

      try {
        await this.reservationMeltedModel.bulkWrite(bulkUpdateOperations, {
          ordered: false,
        });
        console.log(
          `Bulk write successful to update reservations owner: ${owner} for batch:`,
          i,
        );
      } catch (error) {
        console.error('Error during bulk write:', error);
        throw new BadRequestException('Failed to update melted reservations.');
      }
    }
  }

  // Create vacant reservation melted
  async updateMeltedBlockReservation({
    owner,
    apiKey,
    pms = ApiKeyNames.Guesty,
    reservationStatus = 'confirmed',
    customReservations = null,
  }: {
    owner: User | mongoose.Types.ObjectId;
    apiKey: ApiKey | mongoose.Types.ObjectId;
    pms?: ApiKeyNames;
    reservationStatus?: any;
    customReservations?: ReservationDocument[] | null;
  }) {
    const duplicateProperties = await this.getDuplicateProperties({
      owner,
    });
    const multiUnits = await this.getMultiUnitListings({
      owner,
    });

    // Filter out overbooked reservations from both customReservations and database query
    const filteredCustomReservations = customReservations
      ? customReservations.filter(
          (reservation: Reservation) => !reservation.isOverbooked,
        )
      : null;

    // If using custom reservations, process them all at once (they're already in memory)
    if (filteredCustomReservations) {
      await this.processMeltedBlockReservationBatch(
        filteredCustomReservations,
        owner,
        apiKey,
        pms,
        duplicateProperties,
        multiUnits,
      );
      return 'Melted block reservations updated successfully';
    }

    // Process reservations from DB in batches to avoid memory issues
    const RESERVATION_BATCH_SIZE = 500; // Process 500 reservations at a time
    let skip = 0;
    let totalProcessed = 0;
    let hasMore = true;

    while (hasMore) {
      // Load reservations in batches using lean() for better memory performance
      const reservationBatch = await this.reservationModel
        .find(
          {
            owner,
            reservationStatus,
            attributeType: ReservationTypeNames.block,
            isOverbooked: { $ne: true },
          },
          {
            checkInDate: 1,
            checkOutDate: 1,
            _id: 1,
            propertyId: 1,
            reservationId: 1,
          },
        )
        .skip(skip)
        .limit(RESERVATION_BATCH_SIZE)
        .lean(); // Use lean() to get plain objects and reduce memory

      if (!reservationBatch || reservationBatch.length === 0) {
        break;
      }

      await this.processMeltedBlockReservationBatch(
        reservationBatch,
        owner,
        apiKey,
        pms,
        duplicateProperties,
        multiUnits,
      );

      totalProcessed += reservationBatch.length;
      console.log(`Processed ${totalProcessed} block reservations so far...`);

      skip += RESERVATION_BATCH_SIZE;
      hasMore = reservationBatch.length === RESERVATION_BATCH_SIZE;
    }

    console.log(
      `Total melted block reservations processing completed: ${totalProcessed} reservations`,
    );
    return 'Melted block reservations updated successfully';
  }

  // Helper method to process a batch of block reservations
  private async processMeltedBlockReservationBatch(
    reservations: any[],
    owner: User | mongoose.Types.ObjectId,
    apiKey: ApiKey | mongoose.Types.ObjectId,
    pms: ApiKeyNames,
    duplicateProperties: any[],
    multiUnits: any[],
  ) {
    const meltedReservations = [];

    for (const element of reservations) {
      // Use adjusted dates like regular reservations
      const startDateOfCheckin = new Date(
        this.adjustDate(element.checkInDate, 20), // Set to 20:00 UTC
      );
      const endDateOfCheckin = new Date(
        this.adjustDate(element.checkOutDate, 14), // Set to 14:00 UTC
      );

      const allDates = generateDates(
        startDateOfCheckin.toString(),
        endDateOfCheckin.toString(),
      );

      for (const date of allDates) {
        meltedReservations.push({
          meltedReservationId: `${element.propertyId}-${date}`,
          reservationId: element.reservationId,
          _id: element._id || element,
          propertyId: element.propertyId,
          date: date,
        });
      }
    }

    console.log(
      `Melted Block Reservations in this batch: ${meltedReservations.length}`,
    );

    // Process bulk writes in smaller chunks
    const BULK_WRITE_BATCH_SIZE = 1000;
    for (let i = 0; i < meltedReservations.length; i += BULK_WRITE_BATCH_SIZE) {
      const chunk = meltedReservations.slice(i, i + BULK_WRITE_BATCH_SIZE);
      const bulkUpdateOperations = chunk.map((meltedReservation) => ({
        updateOne: {
          filter: {
            owner,
            apiKey,
            pms: pms,
            status: 'vacant',
            date: meltedReservation.date,
            ...this.findLinkedProperty(
              meltedReservation.propertyId,
              duplicateProperties,
              multiUnits,
            ),
            manualBlockReservation: { $exists: false },
          },
          update: {
            $set: {
              manualBlockReservation: meltedReservation._id,
              reservationId: meltedReservation.reservationId,
              status: 'reserved',
              propertyId: meltedReservation.propertyId,
            },
          },
        },
      }));

      try {
        await this.reservationMeltedModel.bulkWrite(bulkUpdateOperations, {
          ordered: false,
        });
        console.log(
          `Bulk write successful to block reservations owner: ${owner} for batch:`,
          i,
        );
      } catch (error) {
        console.error('Error during bulk write:', error);
        throw new BadRequestException(
          'Failed to update melted block reservations.',
        );
      }
    }
  }

  // Update city and country
  async updateCityAndCountry({
    owner,
    apiKey,
  }: {
    owner: User | mongoose.Types.ObjectId;
    apiKey: ApiKey | mongoose.Types.ObjectId;
  }) {
    // Get distinct external listing IDs
    const listingExternalIds = await this.listingModel.distinct(
      'externalListingId',
      {
        owner: owner,
        apiKey: apiKey,
      },
    );

    // Aggregate to fetch city and country from listings
    const result = await this.listingModel.aggregate([
      {
        $match: {
          externalListingId: { $in: listingExternalIds },
        },
      },
      {
        $group: {
          _id: '$address.city',
          city: { $first: '$address.city' },
          country: { $first: '$address.country' },
        },
      },
    ]);

    if (!result.length) {
      return;
    }

    // Upsert city and country for each result
    for (const { city, country } of result) {
      await this.cityModel.findOneAndUpdate(
        {
          owner,
          apiKey,
          city,
        },
        {
          owner,
          apiKey,
          city,
          country,
        },
        {
          upsert: true,
          new: true,
          setDefaultsOnInsert: true,
        },
      );
    }
  }

  // Post to cloudwatch alarm
  async makePostRequest(reservation) {
    const url =
      'https://x5hkbcoi49.execute-api.us-east-1.amazonaws.com/dev/alarm'; // Replace with your API endpoint
    const headers = {
      'Content-Type': 'application/json',
    };
    const body = JSON.stringify({
      ...reservation,
      alertCode: '67af8cb23r25dr8e000fb7456456',
    });

    const response = await fetch(url, {
      method: 'POST',
      headers: headers,
      body: body,
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    return response.json();
  }

  // Alert for multi unit not assisnted to sub unit within 24 hours
  async alertUnassignedMultiUnit({
    owner,
    apiKey,
  }: {
    owner: User | mongoose.Types.ObjectId;
    apiKey: ApiKey | mongoose.Types.ObjectId;
  }) {
    const multiUnitListings = await this.listingModel.find({
      typeOfUnit: 'MTL',
      owner: owner,
      apiKey: apiKey,
    });

    // If there are multi unit listings
    if (multiUnitListings.length >= 1) {
      // get all reservations where propertyId = multiunit id and checkin within 1 day
      const reservations = await this.reservationModel.find({
        propertyId: {
          $in: multiUnitListings.map((listing) => listing.externalListingId),
        },
      });

      // Get the current time
      const now = new Date();

      // Filter reservations where check-in is within 24 hours
      const upcomingReservations = reservations.filter((reservation) => {
        // Ensure checkInDate is a valid Date object
        const checkInDate = new Date(reservation.checkInDate);

        // Check if checkInDate is valid
        if (isNaN(checkInDate.getTime())) {
          console.error(
            `Invalid checkInDate for reservation ID: ${reservation.reservationId}`,
          );
          return false;
        }

        // Calculate the time difference in milliseconds
        const timeDifference = checkInDate.getTime() - now.getTime();

        // Convert to hours
        const hoursDifference = timeDifference / (1000 * 60 * 60);

        // Log how many hours are left until check-in
        console.log(
          `Check-in in ${hoursDifference.toFixed(2)} hours for reservation ID: ${reservation.reservationId}`,
        );

        // Return true if check-in is within 24 hours
        return hoursDifference <= 24 && hoursDifference >= 0;
      });

      // If there are upcoming reservations within 24 hours, make a POST request
      if (upcomingReservations.length > 0) {
        for (const reservation of upcomingReservations) {
          try {
            const response = await this.makePostRequest(reservation);
            console.log(
              `POST request successful for reservation ID: ${reservation.reservationId}`,
              response,
            );
          } catch (error) {
            console.error(
              `POST request failed for reservation ID: ${reservation.reservationId}`,
              error,
            );
          }
        }
      }

      return upcomingReservations;
    }
  }

  async refreshTokenForApiKey(name: string): Promise<void> {
    const apiKey = await this.apikeyModel.findOne({ name, active: true });
    if (!apiKey) throw new Error(`No active API key found for ${name}`);
    try {
      if (name === 'guesty') {
        const newToken = await this.getNewGuestyToken(apiKey);
        if (newToken) {
          const encryptedToken = GuestyService.encryptToken(newToken);
          await this.apikeyModel.findByIdAndUpdate(apiKey._id, {
            guestyApiToken: encryptedToken,
            guestyTokenUpdatedAt: new Date(),
          });
        }
      } else {
        throw new Error(`Unsupported service: ${name}`);
      }
    } catch (error) {
      console.log(error);
      // throw new Error(`Failed to refresh token: ${error.message}`);
    }
  }

  async getNewGuestyToken(apiKey: ApiKey): Promise<string> {
    if (!apiKey) throw new Error(`No active API key found for ${apiKey.name}`);

    const lastUpdate = apiKey.guestyTokenUpdatedAt;
    const oneDayAgo = new Date(Date.now() - 23 * 60 * 60 * 1000);
    if (!lastUpdate || lastUpdate < oneDayAgo) {
      const response = await firstValueFrom(
        this.httpService.post(
          'https://open-api.guesty.com/oauth2/token',
          {
            grant_type: 'client_credentials',
            scope: 'open-api',
            client_id: keys.guesty.clientId,
            client_secret: keys.guesty.clientSecret,
          },
          {
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/x-www-form-urlencoded',
            },
          },
        ),
      );
      return response.data.access_token;
    }
    return null;
  }

  static encryptToken(token: string): string {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(
      'aes-256-cbc',
      Buffer.from(GuestyService.encryptionKey),
      iv,
    );
    let encrypted = cipher.update(token, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return `${iv.toString('hex')}:${encrypted}`;
  }

  static decryptToken(encryptedToken: string): string {
    if (!encryptedToken) {
      throw new Error('No encrypted token provided');
    }
    if (!encryptedToken.includes(':')) {
      return encryptedToken;
    }
    const tokenParts = encryptedToken.trim().split(':');
    if (tokenParts.length !== 2) {
      throw new Error('Invalid token format. Expected format IV:encrypted');
    }
    const [ivHex, encrypted] = tokenParts;
    const iv = Buffer.from(ivHex, 'hex');
    if (iv.length !== 16) {
      throw new Error(`Invalid IV length. Expected 16 bytes, got ${iv.length}`);
    }
    const decipher = crypto.createDecipheriv(
      'aes-256-cbc',
      Buffer.from(GuestyService.encryptionKey),
      iv,
    );
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }

  encryptToken(token: string): string {
    return GuestyService.encryptToken(token);
  }

  decryptToken(encryptedToken: string): string {
    return GuestyService.decryptToken(encryptedToken);
  }

  // Need to refector this code decrypt token shouldn't be here
  // It should take owner and apikey and return decrypted token
  async getDecryptedToken(name: string, token?: string): Promise<string> {
    if (name === ApiKeyNames.Hostaway || name === ApiKeyNames.RentalsUnited) {
      return this.decryptToken(token);
    }
    const apiKey = await this.apikeyModel.findOne({ name, active: true });
    if (!apiKey) throw new Error(`No active API key found for ${name}`);
    if (name === 'guesty') {
      if (!apiKey.guestyApiToken)
        throw new Error('No token found for this API key');
      return this.decryptToken(apiKey.guestyApiToken);
    }
    throw new Error(`Unsupported service: ${name}`);
  }

  /**
   * Retrieves availability and pricing data for a specific listing from Guesty API.
   * @param params An object containing the required parameters:
   *   - accessToken: The Guesty access token
   *   - listingId: The ID of the listing
   *   - startDate: The start date in YYYY-MM-DD format
   *   - endDate: The end date in YYYY-MM-DD format
   * @returns {Promise<any>}
   */
  async getGuestyAvailabilityPricing(params: {
    accessToken: string;
    listingId: string;
    startDate: Date;
    endDate: string;
  }): Promise<any> {
    const { accessToken, listingId, startDate, endDate } = params;

    const url = `https://open-api.guesty.com/v1/availability-pricing/api/calendar/listings/${listingId}?startDate=${formatDateToYYYYMMDD(startDate)}&endDate=${endDate}`;
    const headers = {
      accept: 'application/json',
      authorization: `Bearer ${accessToken}`,
      'Cache-control': 'no-cache',
    };

    try {
      // Use fetchWithRetry instead of firstValueFrom
      return await this.fetchWithRetry(url, headers, 5, 5000, false);
    } catch (error) {
      throw new BadRequestException(
        'Failed to retrieve availability and pricing data from Guesty.',
      );
    }
  }

  // Update multi calendar
  async updateMultiCalendarBlocks({
    owner,
    apiKey,
    accessToken,
  }: {
    owner: User | mongoose.Types.ObjectId;
    apiKey: ApiKey | mongoose.Types.ObjectId;
    accessToken: string;
  }) {
    // Get all multiunit listings
    const listings = await this.listingModel.find(
      {
        owner,
        apiKey,
        pms: ApiKeyNames.Guesty,
        propertyLaunchDate: {
          $exists: true,
          $ne: null,
        },
      },
      {
        externalListingId: 1,
        propertyLaunchDate: 1,
      },
    );

    let index = 0;

    do {
      const listing = listings[index];

      // Date range from property launch date to 2 years (generateTwoYearsFromNow())
      // Then fetch those data range availability pricing api for calendar info
      const getCalendarBlocks = await this.getGuestyAvailabilityPricing({
        accessToken,
        listingId: listing.externalListingId,
        startDate: listing.propertyLaunchDate,
        endDate: generateTwoYearsFromNow(),
      });

      if (getCalendarBlocks && getCalendarBlocks?.data?.days?.length > 0) {
        // Filter all the days where block m: true
        // Now use loop through the days and pass this propertyId to find (multiunit + parentListingId) final id with query
        const typeMBlocks = getCalendarBlocks?.data?.days
          ?.filter((listing) => listing.blocks?.m)
          .map((blockMListing) => ({
            blockRefs: blockMListing.blockRefs
              .filter((e) => e.type === 'm')
              .map((block) => ({
                startDate: block?.startDate,
                endDate: block?.endDate,
                note: block?.note,
                id: block?._id,
              })),
            price: blockMListing.price,
            listingId: blockMListing.listingId,
            date: blockMListing.date,
          }));

        const groupedData = this.groupByBlockRefsId(typeMBlocks);

        // Map this as reservation
        const manualBlockReservations = groupedData?.map((block) => {
          // At least 1 day
          const dayCount =
            countDays(block.startDate, block.endDate) == 0
              ? 1
              : countDays(block.startDate, block.endDate);

          return {
            checkInDate: block.startDate,
            checkOutDate: block.endDate,
            channel: 'manual',
            guestFirstName: block.note,
            afterFees: block.price * dayCount,
            afterFeesNightly: block.price,
            propertyId: block.listingId,
            reservationId: block.id,
            id: block.id,
            attributeType: ReservationTypeNames.block,
            owner,
            apiKey,
            pms: ApiKeyNames.Guesty,
            reservationStatus: 'confirmed',
            numberOfGuests: 1,
            lengthOfStay: dayCount,
          };
        });

        // Prepare upsert operations for manual block reservations
        const upsertOperations = manualBlockReservations.map((reservation) => ({
          updateOne: {
            filter: {
              pms: ApiKeyNames.Guesty,
              id: reservation.id,
              apiKey,
              owner,
            },
            update: {
              $set: {
                // Update all fields except afterFees and afterFeesNightly
                checkInDate: reservation.checkInDate,
                checkOutDate: reservation.checkOutDate,
                channel: reservation.channel,
                guestFirstName: reservation.guestFirstName,
                propertyId: reservation.propertyId,
                reservationId: reservation.reservationId,
                attributeType: reservation.attributeType,
                reservationStatus: reservation.reservationStatus,
                numberOfGuests: reservation.numberOfGuests,
                lengthOfStay: reservation.lengthOfStay,
              },
              $setOnInsert: {
                // Set afterFees and afterFeesNightly only during insert
                afterFees: reservation.afterFees,
                afterFeesNightly: reservation.afterFeesNightly,
              },
            },
            upsert: true, // Perform upsert
          },
        }));

        // Use bulkWrite for efficient upsert operations
        await this.reservationModel.bulkWrite(upsertOperations);
      }

      index++;
    } while (index < listings.length);
  }

  groupByBlockRefsId(data: DataItem[]): GroupedItem[] {
    const groupedMap: { [key: string]: GroupedItem } = {};

    data.forEach((item) => {
      item.blockRefs.forEach((blockRef) => {
        const key = blockRef.id;
        if (!groupedMap[key]) {
          groupedMap[key] = {
            startDate: blockRef.startDate,
            endDate: blockRef.endDate,
            note: blockRef.note,
            id: blockRef.id,
            price: item.price,
            listingId: item.listingId,
          };
        }
      });
    });

    return Object.values(groupedMap);
  }
  adjustDate(inputDate: Date, adjustHours: number): Date {
    // Check if the time is exactly 00:00:00.000 UTC
    if (
      inputDate.getUTCHours() === 0 &&
      inputDate.getUTCMinutes() === 0 &&
      inputDate.getUTCSeconds() === 0 &&
      inputDate.getUTCMilliseconds() === 0
    ) {
      // Create a new date with the same date but time set to 16:00:00.000 UTC
      const adjustedDate = new Date(inputDate);
      adjustedDate.setUTCHours(adjustHours, 0, 0, 0);
      return adjustedDate;
    }
    // Return the original date if it's not midnight UTC
    return inputDate;
  }
}

// Mapping function outside class
export const guestyDataMapping = (
  reservation: any,
  // duplicateProperties: any[],
): Partial<Reservation> => {
  const money = reservation.money || {};
  const guest = reservation.guest || {};

  // Safely calculate nightlyRate and afterFeesNightly
  const fareAccommodationAdjusted = money.fareAccommodationAdjusted || 0;
  const nightsCount = reservation.nightsCount || 0;

  // Ensure money.hostPayout is a valid number
  const hostPayout =
    typeof money.hostPayout === 'number' ? money.hostPayout : 0;

  // Calculate nightlyRate and afterFeesNightly safely
  const nightlyRate =
    nightsCount > 0 ? fareAccommodationAdjusted / nightsCount : 0;
  const afterFeesNightly = nightsCount > 0 ? hostPayout / nightsCount : 0;

  return {
    reservationId: reservation._id,
    propertyId: reservation.listingId,
    lastModified: reservation.lastUpdatedAt
      ? new Date(reservation.lastUpdatedAt)
      : null,
    checkInDate: reservation.checkIn ? new Date(reservation.checkIn) : null,
    checkOutDate: reservation.checkOut ? new Date(reservation.checkOut) : null,
    numberOfGuests: reservation.guestsCount || 0,
    priceClient: fareAccommodationAdjusted,
    chargeablePrice: money.subTotalPrice || 0,
    afterFees: money.hostPayout || 0,
    guestFirstName: guest.firstName || '',
    guestLastName: guest.lastName || '',
    guestEmail: guest.email || '',
    guestPhone: guest.phone || '',
    guestAddress: '', // Not available in the response
    guestZipCode: '', // Not available in the response
    guestCountry: '', // Not available in the response
    comments: '', // Not available in the response
    channel: reservation.source || 'guesty',
    cleaningFeePublic: money.fareCleaning || 0,
    cleaningFeeInternal: 0, // Not available in the response
    lengthOfStay: nightsCount,
    afterFeesNightly,
    nightlyRate, // Safely calculated
    reservationStatus: getStatusType(reservation.status, guestyConfirmStatuses),
    pmsReservationStatus: reservation.status || 'new',
    channelReservationId: reservation.confirmationCode || '',
    ownerPayout: money.hostPayout || 0,
    localTax: money.totalTaxes || 0,
    channelFee: 0, // Not available in the response
    cancellationFee: 0, // Not available in the response

    reservationCreatedAt: new Date(reservation.createdAt),
  };
};

/**
 * Determines if a status should be considered active or inactive based on allowed active statuses
 * @param currentStatus The current status to check
 * @param activeStatuses Array of statuses that should be considered active
 * @returns "active" if currentStatus is in activeStatuses, otherwise "inactive"
 */
export function getStatusType(
  currentStatus: string,
  activeStatuses: string[],
): 'active' | 'inactive' {
  return activeStatuses.includes(currentStatus) ? 'active' : 'inactive';
}

const fields = [
  '_id',
  'listingId',
  'lastUpdatedAt',
  'checkIn',
  'checkOut',
  'guestsCount',
  'money.fareAccommodationAdjusted',
  'money.subTotalPrice',
  'money.hostPayout',
  'money.fareCleaning',
  'money.totalTaxes',
  'guest.firstName',
  'guest.lastName',
  'guest.email',
  'guest.phone',
  'source',
  'nightsCount',
  'status',
  'confirmationCode',

  'accountId', // New field
  'createdAt', // New field
  'nickname', // New field
  'isListed', // New field
  'title', // New field
  'propertyType', // New field
  'roomType', // New field
  'accommodates', // New field
  'bedrooms', // New field
  'areaSquareFeet', // New field
  'timezone', // New field
  'defaultCheckInTime', // New field
  'defaultCheckOutTime', // New field
  'netIncomeFormula', // New field
  'commissionFormula', // New field
  'active', // New field
  'isVirtual', // New field
  'bedType', // New field
  'commissionTaxPrecentage', // New field
].join(' ');

interface BlockRef {
  startDate: string;
  endDate: string;
  note: string;
  id: string;
}

interface DataItem {
  blockRefs: BlockRef[];
  price: number;
  listingId: string;
  date: string;
}

interface GroupedItem {
  startDate: string;
  endDate: string;
  note: string;
  id: string;
  price: number;
  listingId: string;
}
