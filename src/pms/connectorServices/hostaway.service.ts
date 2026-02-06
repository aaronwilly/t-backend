import {
  Injectable,
  BadRequestException,
  forwardRef,
  Inject,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { InjectModel } from '@nestjs/mongoose';
import { Listing, ListingDocument } from '../schemas/listing.schema';
import mongoose, { Model } from 'mongoose';
import {
  ApiKey,
  ApiKeyDocument,
  ApiKeyNames,
} from 'src/apikey/schemas/apikey.schema';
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
import { generateShortPid } from 'src/utils/random';
import { getStatusType, GuestyService } from './guesty.service';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
// import { RentalsUnitedService } from './rentalsUnited.service';
import {
  countDays,
  formatDateToYYYYMMDD,
  generateTwoYearsFromNow,
} from 'src/utils/generateDates';
import { VirtualBrowserActionsHostawayService } from '../virtualBrowserActions/hostawayActions.service';
import {
  DirectPmsAccess,
  DirectPmsAccessDocument,
} from '../schemas/direct-pms-access.schema';
import { Log, LogDocument, LogStatus, LogTypes } from '../schemas/logs.schema';
import { NotificationsService } from 'src/notifications/notifications.service';
import { HyatusService } from './hyatus.service';

const hostawayConfirmStatuses = ['new', 'modified', 'ownerStay'];

@Injectable()
export class HostawayService {
  constructor(
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<ListingDocument>,
    @InjectModel(Reservation.name, 'listings')
    private reservationModel: Model<ReservationDocument>,
    @InjectModel(MultiUnitPricing.name, 'listings')
    private multiUnitPricingModel: Model<MultiUnitPricingDocument>,
    @InjectModel(DirectPmsAccess.name, 'listings')
    private directPmsAccessModel: Model<DirectPmsAccessDocument>,
    @InjectModel(Log.name, 'listings')
    private logModel: Model<LogDocument>,
    private httpService: HttpService,
    private hyatusService: HyatusService,
    private guestyService: GuestyService,
    @Inject(forwardRef(() => NotificationsService))
    private notificationsService: NotificationsService,
    @InjectDataSource() private dataSource: DataSource,
    // private rentalsUnitedService: RentalsUnitedService,
    private virtualBrowserActionsHostawayService: VirtualBrowserActionsHostawayService,
  ) {}

  private readonly hostawayAirbnbChannelId = 2018;
  private readonly hostawayProviderId = 'gptpricing_0065820FA9';
  /**
   * Generates an access token using Hostaway API.
   * @param clientId
   * @param clientSecret
   */
  async generateAccessToken(
    clientId: number,
    clientSecret: string,
  ): Promise<string> {
    const url = `https://api.hostaway.com/v1/accessTokens?provider=${this.hostawayProviderId}`;
    const data = new URLSearchParams();
    data.append('grant_type', 'client_credentials');
    data.append('client_id', clientId.toString());
    data.append('client_secret', clientSecret);
    data.append('scope', 'general');

    const headers = {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cache-control': 'no-cache',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, data.toString(), { headers }),
      );
      return response.data.access_token;
    } catch (error) {
      throw new BadRequestException(
        'Failed to generate access token from Hostaway.',
      );
    }
  }

  /**
   * Retrieves listings from Hostaway API with optional time filtering
   * @param accessToken
   * @param minutesAgo Optional - only filters if provided
   */
  async getListings(accessToken: string, minutesAgo?: number): Promise<any> {
    const url = new URL('https://api.hostaway.com/v1/listings');
    url.searchParams.append('limit', '9999');
    url.searchParams.append('provider', this.hostawayProviderId);

    // Add time filter only if minutesAgo is provided
    if (minutesAgo !== undefined) {
      const now = new Date();
      const startDate = new Date(now.getTime() - minutesAgo * 60000);

      url.searchParams.append('latestActivityStart', startDate.toISOString());
      url.searchParams.append('latestActivityEnd', now.toISOString());
      url.searchParams.append('sortOrder', 'latestActivityDesc');
    }

    const headers = {
      Authorization: `Bearer ${accessToken}`,
      'Cache-control': 'no-cache',
    };

    return this.guestyService.fetchWithRetry(
      url.toString(),
      headers,
      5, // retries
      5000, // delay
      false, // throw errors
    );
  }

  /**
   * Unified sync method for listings (handles both full and incremental syncs)
   */
  async syncListingsFromHostaway({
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
    console.log('Syncing listings from Hostaway...');
    const data = await this.getListings(accessToken, minutesAgo);

    if (!data || data.status !== 'success' || !Array.isArray(data.result)) {
    } else {
      const listings = data.result;
      console.log('Fetched data:', listings.length);
      // Get clusers
      const clusterIds = await this.guestyService.assignClusterIdsToListings({
        listings: listings.map((listing) => ({
          lat: listing?.lat,
          lng: listing?.lng,
          _id: listing.id.toString(),
        })),
        maxDiameter: 1,
        owner: owner,
      });

      for (const listing of listings) {
        const clusterId = clusterIds.get(listing.id.toString());
        console.log('Cluster ID:', clusterId);
        const filter = {
          pms: ApiKeyNames.Hostaway,
          externalListingId: listing.id.toString(),
          owner: owner,
        };

        // Map Hostaway fields to your generic Listing schema fields
        const updateData: Partial<Listing> =
          // Verified Core Mappings
          {
            // Identical in both systems
            owner: owner as User, // (Your system's mapping)
            apiKey: apiKey as ApiKey, // (Your system's mapping)
            pms: ApiKeyNames.Hostaway, // Confirmed PMS source
            externalListingId: listing.id.toString(), // Verified: "40160" from example
            name: listing.name || listing.internalListingName, // "Beautiful..."/"Property #3"
            description: listing.description, // Direct match from example
            propertyType: listing.roomType, // "entire_home" in example

            // Address - Direct field matches
            address: {
              street: listing.street, // "Schulstraße 7"
              city: listing.city, // "Bremerhaven"
              state: listing.state, // "Bremen"
              zipcode: listing.zipcode, // "27570"
              country: listing.country, // "Germany"
              countryCode: listing.countryCode, // "DE"
            },
            latitude: listing.lat, // 53.5403 (number type)
            longitude: listing.lng, // 8.58936 (number type)

            // Pricing - Verified numeric fields
            pricePerNight: listing.price, // 211.62 (number)
            currency: listing.currencyCode, // "USD" in example
            weeklyPriceFactor: listing.weeklyDiscount, // 0.71 = 71% of weekly rate
            monthlyPriceFactor: listing.monthlyDiscount, // 0.82 = 82% of monthly rate

            // Capacity - Direct numeric matches
            maxGuests: listing.personCapacity, // 6 in example
            bedrooms: listing.bedroomsNumber, // 1
            beds: listing.bedsNumber, // 1
            bathrooms: listing.bathroomsNumber, // 1

            // Media - Verified URL structure
            images:
              listing.listingImages // Array with URL strings
                ?.map((img) => img.url) // "https://s3-us-west-2..."
                .filter(Boolean) || [],

            // Amenities - Requires ID mapping
            amenities: (listing.listingAmenities || []).map(
              (am) => am.amenityName,
            ), // amenityId 2→"Wifi" etc

            // Policies - Direct text matches
            cancellationPolicy: listing.cancellationPolicy, // "strict"
            houseRules: listing.houseRules, // "Additional rules"

            // Scheduling - Numeric validations
            checkInTime: listing.checkInTimeStart ?? 15, // 12 in example
            checkOutTime: listing.checkOutTime ?? 11, // 11 in example
            minimumNights: listing.minNights, // 1
            maximumNights: listing.maxNights, // 1125

            typeOfUnit: 'SINGLE',

            // Business Rules - Boolean conversion
            instantBookable: listing.instantBookable === 1, // 0 → false in example

            // Ratings - Direct numeric match
            starRating: listing.starRating, // 2.5 (not averageReviewRating 9.2)

            // External Links - Verified URL patterns
            externalListingUrls: [
              ...(listing.airbnbListingUrl // "https://www.airbnb.com/rooms/123..."
                ? [{ source: 'airbnb', url: listing.airbnbListingUrl }]
                : []),
              ...(listing.vrboListingUrl // "https://www.vrbo.com/123..."
                ? [{ source: 'vrbo', url: listing.vrboListingUrl }]
                : []),
              ...(listing.googleVrListingUrl // Google URL
                ? [{ source: 'google', url: listing.googleVrListingUrl }]
                : []),
            ],

            // Additional Validated Fields
            listedCleaningCost: listing.cleaningFee, // 40.32 in example
            nickname: listing.internalListingName, // "Property #3"
            bedType: listing.bedType, // "real_bed"
            roomType: listing.roomType, // "entire_home" in example
            areaSquareFeet: listing.squareMeters // 10m² → 107.639ft²
              ? Math.round(listing.squareMeters * 10.7639)
              : null,
            timezone: listing.timeZoneName, // "Europe/Berlin"
            isListed: listing.isListed ?? true, // Default true if missing
            active: listing.active ?? true, // Default true if missing
            ...(clusterId !== undefined ? { clusterId: `${clusterId}` } : {}),
          };

        await this.listingModel.findOneAndUpdate(
          filter,
          {
            $set: updateData,
            $setOnInsert: {
              parentExternalId: listing.id.toString(),
            },
          },
          {
            upsert: true,
            new: true,
          },
        );
      }
    }
  }

  /**
   * Deletes a listing from our database by its externalListingId and pms.
   * @param externalListingId
   * @param pms
   */
  async deleteListing(
    externalListingId: string,
    pms: string,
    owner: User | mongoose.Types.ObjectId,
  ): Promise<void> {
    await this.listingModel.findOneAndDelete({
      externalListingId,
      pms,
      owner,
    });
  }

  /**
   * Retrieves reservations from Hostaway API with pagination and time filters
   * @param accessToken
   * @param limit
   * @param offset
   * @param latestActivityStart Optional ISO datetime string
   * @param latestActivityEnd Optional ISO datetime string
   */
  async getReservations(
    accessToken: string,
    limit: number,
    offset: number,
    latestActivityStart?: string,
    latestActivityEnd?: string,
  ): Promise<any> {
    const url = new URL('https://api.hostaway.com/v1/reservations');
    url.searchParams.append('limit', limit.toString());
    url.searchParams.append('offset', offset.toString());
    url.searchParams.append('provider', this.hostawayProviderId);
    url.searchParams.append('sortOrder', 'latestActivityDesc');
    url.searchParams.append('includeResources', '1');

    if (latestActivityStart) {
      url.searchParams.append('latestActivityStart', latestActivityStart);
    }
    if (latestActivityEnd) {
      url.searchParams.append('latestActivityEnd', latestActivityEnd);
    }

    const headers = {
      Authorization: `Bearer ${accessToken}`,
      'Cache-control': 'no-cache',
    };

    return this.guestyService.fetchWithRetry(
      url.toString(),
      headers,
      5, // retries
      5000, // delay
      false, // throw errors
    );
  }

  /**
   * Synchronize reservations from Hostaway with optional time filtering
   */
  async syncReservationsFromHostaway({
    accessToken,
    owner,
    apiKey,
    minutesAgo, // New optional parameter for incremental sync
  }: {
    accessToken: string;
    owner: User | mongoose.Types.ObjectId;
    apiKey: ApiKey | mongoose.Types.ObjectId;
    minutesAgo?: number; // Optional time filter
  }): Promise<void> {
    const limit = 100;
    let offset = 0;
    let totalFetched = 0;
    let totalCount = 0;

    // Calculate time filters if minutesAgo is provided
    let latestActivityStart: string | undefined;
    let latestActivityEnd: string | undefined;

    if (minutesAgo) {
      const now = new Date();
      latestActivityEnd = now.toISOString();
      latestActivityStart = new Date(
        now.getTime() - minutesAgo * 60 * 1000,
      ).toISOString();
    }

    do {
      const data = await this.getReservations(
        accessToken,
        limit,
        offset,
        latestActivityStart,
        latestActivityEnd,
      );

      if (!data || !Array.isArray(data.result)) {
        // console.log(data);
      } else {
        // Initialize total count on first request
        if (!totalCount) {
          totalCount = data.count;
        }

        const reservations = data.result;
        totalFetched += reservations.length;

        // Prepare bulk operations for current batch
        const bulkOps = [];

        for (const reservation of reservations) {
          // Get listing data first then update reservation info
          const listing = await this.listingModel.findOne({
            externalListingId: reservation.listingMapId || '',
          });

          const filter = {
            pms: ApiKeyNames.Hostaway,
            id: reservation.reservationId,
            owner: owner,
          };

          const updateData: Partial<Reservation> = {
            owner: owner as User,
            apiKey: apiKey as ApiKey,
            pms: ApiKeyNames.Hostaway,
            id: reservation.reservationId,
            ...hostawayDataMapping(reservation),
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

        // Execute batch operations
        if (bulkOps.length > 0) {
          await this.reservationModel.bulkWrite(bulkOps);
          console.log(`Processed ${totalFetched}/${totalCount} reservations`);
        }
      }

      // Move to next page
      offset += limit;
    } while (totalFetched < totalCount);

    // Guesty property_launch_date update
    await this.guestyService.propertyLaunchDateUpdate({
      owner: owner,
      apiKey,
    });

    // Create vacant reservations
    await this.guestyService.createVacantReservationMelted({
      owner: owner as User,
      apiKey: apiKey as ApiKey,
      pms: ApiKeyNames.Hostaway,
    });

    // Update all the reservations
    await this.guestyService.updateMeltedReservation({
      owner: owner as User,
      apiKey: apiKey as ApiKey,
      pms: ApiKeyNames.Hostaway,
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
    await this.guestyService.updateMeltedBlockReservation({
      owner: owner as User,
      apiKey: apiKey as ApiKey,
      pms: ApiKeyNames.Hostaway,
    });

    // Alert for multi unit not assisnted to sub unit
    await this.guestyService.alertUnassignedMultiUnit({
      owner: owner as User,
      apiKey: apiKey as ApiKey,
    });

    // Update calendar data
    const listings = await this.listingModel.find({
      owner: owner,
      apiKey: apiKey,
      typeOfUnit: { $in: ['MTL', 'SINGLE'] },
    });
    for (const listing of listings) {
      try {
        await this.hyatusService.updateCalendarData({
          listingId: listing.externalListingId,
        });
      } catch (error) {
        console.error(
          `Failed to update calendar data for listing ${listing.externalListingId}:`,
          error,
        );
      }
    }

    console.log('All Hostaway reservations processed successfully');
  }

  /**
   * Updates pricing for a listing in Hostaway.
   * @param accessToken The Hostaway access token
   * @param listingId The Hostaway listing ID
   * @param startDate The start date for pricing update (YYYY-MM-DD)
   * @param endDate The end date for pricing update (YYYY-MM-DD)
   * @param price The nightly price
   * @param minimumStay The minimum nights required
   * @param maximumStay The maximum nights allowed
   */
  async updatePricing(
    accessToken: string,
    listingId: string,
    startDate: string,
    endDate: string,
    price: number,
    minimumStay: number,
    maximumStay: number,
    isAvailable: number,
    isProcessed: number,
    closedOnArrival: number | null,
    closedOnDeparture: number | null,
  ): Promise<void> {
    const url = `https://api.hostaway.com/v1/listings/${listingId}/calendar?provider=${this.hostawayProviderId}`;

    const headers = {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache',
    };

    const body = {
      startDate,
      endDate,
      isAvailable,
      isProcessed,
      price: price < 10 ? 10 : price, // Minimum is 10
      minimumStay,
      maximumStay,
      closedOnArrival,
      closedOnDeparture,
      note: '',
    };

    try {
      await firstValueFrom(this.httpService.put(url, body, { headers }));
    } catch (error) {
      throw new BadRequestException('Failed to update pricing in Hostaway.');
    }
  }

  /**
   * Creates a unified webhook in Hostaway.
   * @param accessToken The Hostaway access token
   * @param webhookData Configuration for the webhook
   */
  async createUnifiedWebhook(
    accessToken: string,
    webhookData: {
      isEnabled: number;
      url: string;
      login?: string | null;
      password?: string | null;
      alertingEmailAddress?: string | null;
    },
  ): Promise<any> {
    const url = `https://api.hostaway.com/v1/webhooks/unifiedWebhooks?provider=${this.hostawayProviderId}`;
    const headers = {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'Cache-control': 'no-cache',
    };

    const body = {
      isEnabled: webhookData.isEnabled,
      url: webhookData.url,
      login: webhookData.login ?? null,
      password: webhookData.password ?? null,
      alertingEmailAddress: webhookData.alertingEmailAddress ?? null,
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, body, { headers }),
      );
      return response.data;
    } catch (error) {
      throw new BadRequestException(
        'Failed to create unified webhook in Hostaway.',
      );
    }
  }

  async syncPrice(
    {
      // accessToken,
      // owner,
      // apiKey,
    }: {
      // accessToken: string;
      // owner: User | mongoose.Types.ObjectId;
      // apiKey: ApiKey | mongoose.Types.ObjectId;
    },
  ): Promise<void> {
    // const listings = await this.listingModel.find({
    //   owner: owner,
    //   apiKey: apiKey,
    //   enablePriceSync: true,
    // });
    // const today = new Date();
    // const startDate = new Date(today);
    // startDate.setDate(today.getDate() + 1); // Today + 1 day
    // const endDate = new Date(today);
    // endDate.setDate(today.getDate() + 2); // Today + 2 days
    // for (const listing of listings) {
    //   const newPrice = getRandomPrice(listing.pricePerNight);
    //   await this.updatePricing(
    //     accessToken,
    //     listing.externalListingId,
    //     startDate.toISOString().split('T')[0],
    //     endDate.toISOString().split('T')[0],
    //     newPrice,
    //   );
    // }
  }

  async getCalendarData(
    accessToken: string,
    listingId: string,
    startDate: string,
    endDate: string,
  ): Promise<any[]> {
    const url = `https://api.hostaway.com/v1/listings/${listingId}/calendar?startDate=${startDate}&endDate=${endDate}`;
    const headers = {
      Authorization: `Bearer ${accessToken}`,
      'Cache-Control': 'no-cache',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.get(url, { headers }),
      );
      return response.data?.result;
    } catch (error) {
      throw new Error('Failed to fetch calendar data from Hostaway.');
    }
  }

  /**
   * Creates LOS (Length of Stay) records based on PMS type (Hostaway, Guesty, Rentals-United)
   * @param accessToken The API access token (if needed)
   * @param listingId The listing ID
   * @param startDate Optional start date to filter records (YYYY-MM-DD)
   * @param endDate Optional end date to filter records (YYYY-MM-DD)
   */
  async createLosRecords(
    accessToken: string,
    listingId: string,
    startDate?: string,
    endDate?: string,
  ): Promise<any> {
    try {
      // Find the listing to determine the PMS type
      const listing = await this.listingModel.findOne({
        externalListingId: listingId,
      });

      if (!listing) {
        return {
          status: 'error',
          message: `Listing with ID ${listingId} not found`,
        };
      }

      // Check the PMS type and call the appropriate function
      switch (listing.pms) {
        case 'hostaway':
          return this.createHostawayLosRecords(
            accessToken,
            listingId,
            startDate,
            endDate,
          );

        case 'guesty':
          return {
            status: 'error',
            message: 'LOS pricing is not supported for Guesty PMS yet',
            statusCode: 400,
          };

        case 'rentals-united':
        // return this.rentalsUnitedService.createLosRecords(
        //   listingId,
        //   startDate,
        //   endDate,
        // );

        default:
          return {
            status: 'error',
            message: `Unsupported PMS type: ${listing.pms}`,
            statusCode: 400,
          };
      }
    } catch (error) {
      console.error('Error creating LOS records:', error);

      // Return a structured error response instead of throwing
      return {
        status: 'error',
        message: `Failed to create LOS records: ${error.message}`,
        details: error.response || error,
        statusCode: error.status || 500,
      };
    }
  }

  /**
   * Creates LOS (Length of Stay) records based on PMS type (Hostaway, Guesty, Rentals-United)
   * @param email The API access token (if needed)
   * @param listingId The listing ID
   * @param startDate Optional start date to filter records (YYYY-MM-DD)
   * @param endDate Optional end date to filter records (YYYY-MM-DD)
   */
  async syncHostawayLosRecords({
    email,
    listingId,
    startDate,
    endDate,
    apiKey,
    accessToken,
    parentListingId,
    weekMonthDiscount,
  }: {
    email: string;
    listingId: string;
    startDate: string;
    endDate: string;
    apiKey: ApiKeyDocument;
    accessToken: string;
    parentListingId: string;
    weekMonthDiscount: boolean;
  }): Promise<any> {
    // Generate a unique process ID (pid)
    const pid = generateShortPid();
    const utcToday = new Date();
    const estYesterday = new Date(utcToday);
    estYesterday.setDate(estYesterday.getDate() - 1);
    const yesterdayStr = estYesterday.toISOString().split('T')[0];
    const listings = await this.listingModel.find(
      {
        apiKey: apiKey._id,
      },
      {
        externalListingId: 1,
      },
    );

    try {
      // Check if we can still update yesterday's price
      const calendarData = await this.getCalendarData(
        accessToken,
        listingId,
        yesterdayStr,
        yesterdayStr,
      );

      if (calendarData && calendarData[0]?.isAvailable === 1) {
        // Push a high default price ($5000) to prevent cheap bookings
        await this.updatePricing(
          accessToken,
          listingId,
          yesterdayStr,
          yesterdayStr,
          5000, // High default price
          calendarData[0].minimumStay,
          calendarData[0].maximumStay,
          calendarData[0].isAvailable,
          calendarData[0].isProcessed,
          calendarData[0].closedOnArrival,
          calendarData[0].closedOnDeparture,
        );

        await this.logModel.create({
          pid,
          externalListingId: listingId,
          level: 3,
          log: `Applied default high price ($5000) for yesterday (${yesterdayStr}) to prevent pricing gap`,
          type: LogTypes.PriceSync,
          email: email,
          status: LogStatus.Success,
        });
      }
    } catch (error) {
      // Log but don't fail the whole sync
      await this.logModel.create({
        pid,
        externalListingId: listingId,
        level: 3,
        log: `Could not update yesterday's price: ${error.message}`,
        type: LogTypes.PriceSync,
        email: email,
        status: LogStatus.Error,
      });
    }

    try {
      // Initialize log with pid
      await this.logModel.create({
        pid,
        externalListingId: listingId,
        level: 1,
        log: 'Starting price synchronization process',
        type: LogTypes.PriceSync,
        email: email,
        status: LogStatus.Info,
      });

      // Get PMS access keys
      const pmsAccessKeys = await this.directPmsAccessModel
        .findOne({
          pms: apiKey.name,
          apiKey: apiKey._id,
        })
        .sort({
          createdAt: -1,
        });

      // Decrypt the password
      // const decryptedPassword = this.guestyService.decryptToken(
      //   pmsAccessKeys.password,
      // );

      // 1: Login to Hostaway
      // await this.logModel.create({
      //   pid,
      //   externalListingId: listingId,
      //   level: 2,
      //   log: `Authenticating with Hostaway using email: ${pmsAccessKeys.email}`,
      //   type: LogTypes.PriceSync,
      //   email: email,
      //   status: LogStatus.Info,
      // });

      // No need to login since its takes around 3month to expire token
      // await this.virtualBrowserActionsHostawayService.login(
      //   pmsAccessKeys.email,
      //   decryptedPassword,
      // );

      // await this.logModel.create({
      //   pid,
      //   externalListingId: listingId,
      //   level: 2,
      //   log: 'Hostaway authentication successful',
      //   type: LogTypes.PriceSync,
      //   email: email,
      //   status: LogStatus.Success,
      // });

      // 2: Get existing rules
      await this.logModel.create({
        pid,
        externalListingId: listingId,
        level: 2,
        log: 'Fetching existing pricing rules from Hostaway',
        type: LogTypes.PriceSync,
        email: email,
        status: LogStatus.Info,
      });

      let existingRulesResponse =
        await this.virtualBrowserActionsHostawayService.getAllExistingRules(
          pmsAccessKeys.email,
          this.hostawayAirbnbChannelId,
        );
      let existingRules = existingRulesResponse.result || [];

      await this.logModel.create({
        pid,
        externalListingId: listingId,
        level: 2,
        log: `Found ${existingRules.length} existing pricing rules`,
        type: LogTypes.PriceSync,
        email: email,
        status: LogStatus.Success,
      });

      // 3: Query db rules (filtered by listings' multiunit IDs)
      await this.logModel.create({
        pid,
        externalListingId: listingId,
        level: 2,
        log: 'Fetching relevant rule sets from database',
        type: LogTypes.PriceSync,
        email: email,
        status: LogStatus.Info,
      });

      // Get multiunit IDs from listings
      const multiunitIds = listings
        .map((e) => e.externalListingId)
        .filter((id) => id); // Ensure valid IDs

      if (multiunitIds.length === 0) {
        await this.logModel.create({
          pid,
          externalListingId: listingId,
          level: 2,
          log: 'No valid multiunit IDs found in listings - skipping rule processing',
          type: LogTypes.PriceSync,
          email: email,
          status: LogStatus.Failed,
        });
        return; // Exit early if no IDs
      }

      // Generate IN clause with ? placeholders for each ID
      const placeholders = multiunitIds.map(() => '?').join(', ');

      // Parameterized query to get relevant rule sets
      const ruleSetQuery = `
      SELECT rs.* 
      FROM los_discount_rule_sets rs
      WHERE rs.rule_set_id IN (
        SELECT DISTINCT drp.rule_set_id 
        FROM los_discount_prices drp
        WHERE drp.multiunit_id IN (${placeholders})
      )
    `;

      const ruleSets = await this.dataSource.query(ruleSetQuery, multiunitIds);

      await this.logModel.create({
        pid,
        externalListingId: listingId,
        level: 2,
        log: `Retrieved ${ruleSets.length} rule sets from database`,
        type: LogTypes.PriceSync,
        email: email,
        status: LogStatus.Success,
      });

      // 4: Identify missing rules
      const missingRuleSets = ruleSets.filter((ruleSet) => {
        return !existingRules.some(
          (existingRule) =>
            existingRule.title === `GPTPricing_${ruleSet.rule_set_id}`,
        );
      });

      await this.logModel.create({
        pid,
        externalListingId: listingId,
        level: 2,
        log: `Identified ${missingRuleSets.length} missing rules to create`,
        type: LogTypes.PriceSync,
        email: email,
        status: LogStatus.Info,
      });

      // 5: Create missing rules
      if (missingRuleSets.length > 0) {
        await this.logModel.create({
          pid,
          externalListingId: listingId,
          level: 2,
          log: 'Creating missing pricing rules',
          type: LogTypes.PriceSync,
          email: email,
          status: LogStatus.Info,
        });

        for (const missingRule of missingRuleSets) {
          const durations = Object.keys(missingRule)
            .filter((key) => key.startsWith('discount_'))
            .map((key) => parseInt(key.replace('discount_', '')));

          const pricingRules = durations.map((duration) => ({
            ruleType: 'STAYED_AT_LEAST_X_DAYS',
            priceChange: -parseInt(missingRule[`discount_${duration}`]),
            priceChangeType: 'PERCENT',
            thresholdOne: duration,
          }));

          try {
            await this.virtualBrowserActionsHostawayService.createSeasonalRule(
              pmsAccessKeys.email,
              this.hostawayAirbnbChannelId,
              `GPTPricing_${missingRule.rule_set_id}`,
              pricingRules,
              [],
            );

            await this.logModel.create({
              pid,
              externalListingId: listingId,
              level: 3,
              log: `Created pricing rule: GPTPricing_${missingRule.rule_set_id}`,
              type: LogTypes.PriceSync,
              email: email,
              status: LogStatus.Success,
            });
          } catch (error) {
            await this.logModel.create({
              pid,
              externalListingId: listingId,
              level: 4,
              log: `Failed to create rule GPTPricing_${missingRule.rule_set_id}: ${error.message}`,
              type: LogTypes.PriceSync,
              email: email,
              status: LogStatus.Failed,
            });
          }
        }

        // Refetch rules after creation
        existingRulesResponse =
          await this.virtualBrowserActionsHostawayService.getAllExistingRules(
            pmsAccessKeys.email,
            this.hostawayAirbnbChannelId,
          );
        existingRules = existingRulesResponse.result || [];
      }

      // 6: Identify and remove obsolete rules
      const obsoleteRules = existingRules.filter((existingRule) => {
        if (!existingRule.title.startsWith('GPTPricing_')) return false;
        const ruleSetId = existingRule.title.replace('GPTPricing_', '');
        return !ruleSets.some((ruleSet) => ruleSet.rule_set_id == ruleSetId);
      });

      if (obsoleteRules.length > 0) {
        await this.logModel.create({
          pid,
          externalListingId: listingId,
          level: 2,
          log: `Removing ${obsoleteRules.length} obsolete pricing rules`,
          type: LogTypes.PriceSync,
          email: email,
          status: LogStatus.Info,
        });

        for (const obsoleteRule of obsoleteRules) {
          try {
            await this.virtualBrowserActionsHostawayService.deleteRule(
              pmsAccessKeys.email,
              obsoleteRule.id,
            );

            await this.logModel.create({
              pid,
              externalListingId: listingId,
              level: 3,
              log: `Removed obsolete pricing rule: ${obsoleteRule.title}`,
              type: LogTypes.PriceSync,
              email: email,
              status: LogStatus.Success,
            });
          } catch (error) {
            await this.logModel.create({
              pid,
              externalListingId: listingId,
              level: 4,
              log: `Failed to remove rule ${obsoleteRule.title}: ${error.message}`,
              type: LogTypes.PriceSync,
              email: email,
              status: LogStatus.Failed,
            });
          }
        }
      }

      // 7: Create rule mapping
      const ruleIdMap = {};
      existingRules.forEach((rule) => {
        const match = rule.title.match(/^GPTPricing_(\d+)$/);
        if (match) {
          ruleIdMap[match[1]] = rule.id;
        }
      });

      await this.logModel.create({
        pid,
        externalListingId: listingId,
        level: 2,
        log: `Created mapping for ${Object.keys(ruleIdMap).length} pricing rules`,
        type: LogTypes.PriceSync,
        email: email,
        status: LogStatus.Success,
      });

      // 8: Apply pricing rules
      await this.logModel.create({
        pid,
        externalListingId: listingId,
        level: 2,
        log: 'Applying pricing rules to listing',
        type: LogTypes.PriceSync,
        email: email,
        status: LogStatus.Info,
      });

      let query = `
      SELECT 
        DATE_FORMAT(date, '%Y-%m-%d') AS date,
        multiunit_id,
        price,
        rule_set_id
      FROM los_discount_prices 
      WHERE multiunit_id = ?
    `;
      const queryParams: any[] = [parentListingId];

      if (startDate && endDate) {
        query += ` AND DATE_FORMAT(date, '%Y-%m-%d') BETWEEN ? AND ?`;
        queryParams.push(startDate, endDate);
      } else if (startDate) {
        query += ` AND DATE_FORMAT(date, '%Y-%m-%d') >= ?`;
        queryParams.push(startDate);
      } else if (endDate) {
        query += ` AND DATE_FORMAT(date, '%Y-%m-%d') <= ?`;
        queryParams.push(endDate);
      }

      const pricingDatas = await this.dataSource.query(query, queryParams);

      let successCount = 0;
      let failureCount = 0;

      for (const pricingData of pricingDatas) {
        const dateStr = new Date(pricingData.date).toISOString().split('T')[0];
        const seasonalRuleId = ruleIdMap[pricingData.rule_set_id];

        if (!seasonalRuleId) {
          await this.logModel.create({
            pid,
            externalListingId: listingId,
            level: 3,
            log: `No rule mapping found for rule_set_id: ${pricingData.rule_set_id}`,
            type: LogTypes.PriceSync,
            email: email,
            status: LogStatus.Failed,
          });
          failureCount++;
          continue;
        }

        try {
          // Fetch existing calendar data for the current date
          const calendarData = await this.getCalendarData(
            accessToken,
            listingId,
            dateStr,
            dateStr,
          );

          // Find the calendar entry for the specific date
          const existingDay = calendarData.find((day) => day.date === dateStr);

          // Skip if the date isn't available or not found
          if (!existingDay || existingDay.isAvailable !== 1) {
            await this.logModel.create({
              pid,
              externalListingId: listingId,
              level: 4,
              log: `Failed to apply pricing for ${dateStr}: Date unavailable`,
              type: LogTypes.PriceSync,
              email: email,
              status: LogStatus.Failed,
            });
            failureCount++;
            continue;
          }

          // Assign the pricing rule
          await this.virtualBrowserActionsHostawayService.assignRuleToListing({
            listingId: listingId,
            seasonalRuleId: seasonalRuleId,
            channelId: this.hostawayAirbnbChannelId,
            startDate: dateStr,
            endDate: dateStr,
            email: pmsAccessKeys.email,
          });

          // Update pricing using existing calendar data values
          await this.updatePricing(
            accessToken,
            listingId,
            dateStr,
            dateStr,
            pricingData.price,
            existingDay.minimumStay, // Use existing minimumStay
            existingDay.maximumStay, // Use existing maximumStay
            existingDay.isAvailable, // Preserve existing availability
            existingDay.isProcessed, // Preserve existing processed status
            existingDay.closedOnArrival,
            existingDay.closedOnDeparture,
          );

          // Log success
          await this.logModel.create({
            pid,
            externalListingId: listingId,
            level: 3,
            log: `Applied pricing rule ${seasonalRuleId} for date ${dateStr}`,
            type: LogTypes.PriceSync,
            email: email,
            status: LogStatus.Success,
          });
          successCount++;
        } catch (error) {
          // Handle errors and log failures
          await this.logModel.create({
            pid,
            externalListingId: listingId,
            level: 4,
            log: `Failed to apply pricing for ${dateStr}: ${seasonalRuleId} ${error.message}`,
            type: LogTypes.PriceSync,
            email: email,
            status: LogStatus.Failed,
          });
          failureCount++;
        }
      }

      if (failureCount > 0) {
        await this.notificationsService.postToSlack(
          `🚨 Pricing Post Failure Alert: Property ${listingId} failed to update prices ${failureCount} time(s). Please investigate.`,
        );
      }

      if (successCount > 0) {
        await this.notificationsService.postToSlack(
          `✅ Pricing Post Success Alert: Property ${listingId} ${successCount} time(s).`,
        );
      }

      await this.logModel.create({
        pid,
        externalListingId: listingId,
        level: 1,
        log: `Price synchronization completed. Success: ${successCount}, Failed: ${failureCount}`,
        type: LogTypes.PriceSync,
        email: email,
        status: failureCount > 0 ? LogStatus.Failed : LogStatus.Success,
      });

      if (weekMonthDiscount) {
        // 7.5: Update VRBO discounts
        await this.logModel.create({
          pid,
          externalListingId: listingId,
          level: 2,
          log: 'Updating VRBO discounts for listing',
          type: LogTypes.PriceSync,
          email: email,
          status: LogStatus.Info,
        });

        try {
          // Update the listing with VRBO discounts
          await this.updateListingWithVrboDiscountsWithRetry(
            accessToken,
            listingId,
            parentListingId, // Use parentListingId as the multiunit_id
          );

          await this.logModel.create({
            pid,
            externalListingId: listingId,
            level: 2,
            log: 'Successfully updated VRBO discounts',
            type: LogTypes.PriceSync,
            email: email,
            status: LogStatus.Success,
          });
        } catch (error) {
          // Log error but don't fail the whole sync
          await this.logModel.create({
            pid,
            externalListingId: listingId,
            level: 3,
            log: `Failed to update VRBO discounts: ${error.message}`,
            type: LogTypes.PriceSync,
            email: email,
            status: LogStatus.Error,
          });
        }
      }

      // Update price sync time
      await this.listingModel.findOneAndUpdate(
        {
          externalListingId: listingId,
        },
        {
          $set: {
            priceSyncedAt: new Date(),
          },
        },
      );

      return {
        status: 'success',
        pid, // Include pid in the response
        created: missingRuleSets.length,
        deleted: obsoleteRules.length,
        assigned: successCount,
        failed: failureCount,
      };
    } catch (error) {
      await this.logModel.create({
        pid,
        externalListingId: listingId,
        level: 4,
        log: `Price synchronization failed: ${error.message}`,
        type: LogTypes.PriceSync,
        email: email,
        status: LogStatus.Failed,
      });

      await this.notificationsService.postToSlack(
        `🚨 Pricing Post Failure Alert: Property ${listingId} failed to update prices. Please investigate.`,
      );

      return {
        status: 'error',
        pid, // Include pid in the error response
        message: `Failed to sync pricing: ${error.message}`,
        details: error.response || error,
        statusCode: error.status || 500,
      };
    }
  }

  /**
   * Creates LOS (Length of Stay) records in Hostaway from fspPricingMelted data
   * @param accessToken The Hostaway access token
   * @param listingId The Hostaway listing ID / property ID in fspPricingMelted
   * @param startDate Optional start date to filter records (YYYY-MM-DD)
   * @param endDate Optional end date to filter records (YYYY-MM-DD)
   */
  async createHostawayLosRecords(
    accessToken: string,
    listingId: string,
    startDate?: string,
    endDate?: string,
  ): Promise<any> {
    try {
      // Build query to get data from fspPricingMelted table
      let query = `
        SELECT start_date, los, price
        FROM fspPricingMelted
        WHERE property_id = ?
        AND los IS NOT NULL
        AND price IS NOT NULL 
      `;

      // Add date range filtering if provided
      const queryParams = [listingId];

      if (startDate && endDate) {
        query += ` AND start_date BETWEEN ? AND ?`;
        queryParams.push(startDate, endDate);
      } else if (startDate) {
        query += ` AND start_date >= ?`;
        queryParams.push(startDate);
      } else if (endDate) {
        query += ` AND start_date <= ?`;
        queryParams.push(endDate);
      }

      // Order the results to help with grouping
      query += ` ORDER BY start_date, los`;

      // Execute the query
      const pricingData = await this.dataSource.query(query, queryParams);

      if (!pricingData || pricingData.length === 0) {
        return { status: 'error', message: 'No pricing data found' };
      }

      // Group the pricing data by start_date
      const groupedByDate: Record<
        string,
        Array<{ los: number; price: number }>
      > = {};
      pricingData.forEach((item) => {
        const date = new Date(item.start_date).toISOString().split('T')[0];
        if (!groupedByDate[date]) {
          groupedByDate[date] = [];
        }
        groupedByDate[date].push({
          los: item.los,
          price: parseFloat(item.price),
        });
      });

      // Create LOS records
      const losRecords = [];

      // For each date, create a LOS record
      for (const [checkin, prices] of Object.entries(groupedByDate)) {
        // Sort by length of stay
        prices.sort((a, b) => a.los - b.los);

        // Create prices string in format "los,price,los,price,..."
        let pricesStr = '';
        const maxItems = Math.min(46, prices.length); // Max 46 items for first 46 pairs

        for (let i = 0; i < maxItems; i++) {
          // Only add entries with valid los and price
          if (prices[i].los !== null && prices[i].price !== null) {
            // Append comma if not the first entry
            if (pricesStr) pricesStr += ',';
            pricesStr += `${prices[i].los},${prices[i].price.toFixed(2)}`;
          }
        }

        // If we have more than 46 items, add the max as the 47th
        if (prices.length > 46) {
          const maxLosItem = prices.reduce(
            (max, current) => (current.los > max.los ? current : max),
            prices[0],
          );
          if (pricesStr) pricesStr += ',';
          pricesStr += `${maxLosItem.los},${maxLosItem.price.toFixed(2)}`;
        }

        // Only create record if we have prices
        if (pricesStr) {
          losRecords.push({
            checkin,
            occupancy: 1, // Default occupancy
            prices: pricesStr,
          });
        }
      }

      // Send LOS records to Hostaway
      if (losRecords.length === 0) {
        return { status: 'error', message: 'No valid LOS records created' };
      }

      const url = `https://api.hostaway.com/v1/los/${listingId}`;
      const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
      };

      const response = await firstValueFrom(
        this.httpService.post(url, losRecords, { headers }),
      );

      return {
        status: 'success',
        message: `Created ${losRecords.length} LOS records`,
        records: losRecords,
        response: response.data,
      };
    } catch (error) {
      console.error('Error creating Hostaway LOS records:', error);
      throw new BadRequestException(
        `Failed to create Hostaway LOS records: ${error.message}`,
      );
    }
  }

  /**
   * Creates LOS (Length of Stay) records in Hostaway using CSV format
   * @param accessToken The Hostaway access token
   * @param listingId The Hostaway listing ID / property ID in fspPricingMelted
   * @param startDate Optional start date to filter records (YYYY-MM-DD)
   * @param endDate Optional end date to filter records (YYYY-MM-DD)
   */
  async createLosCsvRecords(
    accessToken: string,
    listingId: string,
    startDate?: string,
    endDate?: string,
  ): Promise<any> {
    try {
      // Get the data using the same query as createHostawayLosRecords
      let query = `
        SELECT start_date, los, price
        FROM fspPricingMelted
        WHERE property_id = ?
        AND los IS NOT NULL
        AND price IS NOT NULL 
      `;

      const queryParams = [listingId];

      if (startDate && endDate) {
        query += ` AND start_date BETWEEN ? AND ?`;
        queryParams.push(startDate, endDate);
      } else if (startDate) {
        query += ` AND start_date >= ?`;
        queryParams.push(startDate);
      } else if (endDate) {
        query += ` AND start_date <= ?`;
        queryParams.push(endDate);
      }

      query += ` ORDER BY start_date, los`;

      const pricingData = await this.dataSource.query(query, queryParams);

      if (!pricingData || pricingData.length === 0) {
        return { status: 'error', message: 'No pricing data found' };
      }

      // Group the pricing data by start_date
      const groupedByDate: Record<
        string,
        Array<{ los: number; price: number }>
      > = {};
      pricingData.forEach((item) => {
        const date = new Date(item.start_date).toISOString().split('T')[0];
        if (!groupedByDate[date]) {
          groupedByDate[date] = [];
        }
        groupedByDate[date].push({
          los: item.los,
          price: parseFloat(item.price),
        });
      });

      // Create CSV format lines
      const csvLines = [];

      for (const [checkin, prices] of Object.entries(groupedByDate)) {
        // Sort by length of stay
        prices.sort((a, b) => a.los - b.los);

        // Start CSV line with checkin date and occupancy
        let csvLine = `${checkin},1`;

        // Add prices in format: ",los,price,los,price,..."
        const maxItems = Math.min(46, prices.length);

        for (let i = 0; i < maxItems; i++) {
          if (prices[i].los !== null && prices[i].price !== null) {
            csvLine += `,${prices[i].los},${prices[i].price.toFixed(2)}`;
          }
        }

        // If we have more than 46 items, add the max as the 47th
        if (prices.length > 46) {
          const maxLosItem = prices.reduce(
            (max, current) => (current.los > max.los ? current : max),
            prices[0],
          );
          csvLine += `,${maxLosItem.los},${maxLosItem.price.toFixed(2)}`;
        }

        csvLines.push(csvLine);
      }

      // Join CSV lines and URL encode
      const csvData = csvLines.join('\n');
      const encodedCsvData = encodeURIComponent(csvData);

      if (csvLines.length === 0) {
        return { status: 'error', message: 'No valid CSV lines created' };
      }

      // Post CSV data to Hostaway
      const url = `https://api.hostaway.com/v1/los/csv/${listingId}`;
      const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cache-Control': 'no-cache',
      };

      const response = await firstValueFrom(
        this.httpService.post(url, `CSV=${encodedCsvData}`, { headers }),
      );

      return {
        status: 'success',
        message: `Created ${csvLines.length} LOS records via CSV`,
        csvLines: csvLines,
        response: response.data,
      };
    } catch (error) {
      console.error('Error creating LOS CSV records:', error);
      throw new BadRequestException(
        `Failed to create LOS CSV records: ${error.message}`,
      );
    }
  }

  /**
   * Retrieves calendar data for a specific listing from Hostaway API.
   * @param params An object containing the required parameters:
   *   - accessToken: The Hostaway access token
   *   - listingId: The ID of the listing
   *   - startDate: The start date in YYYY-MM-DD format
   *   - endDate: The end date in YYYY-MM-DD format
   * @returns {Promise<any>}
   */
  async getHostawayAvailability(params: {
    accessToken: string;
    listingId: string;
    startDate: Date;
    endDate: string;
  }): Promise<any> {
    const { accessToken, listingId, startDate, endDate } = params;

    const validatedStartDate = this.getValidStartDate(startDate);

    const url = `https://api.hostaway.com/v1/listings/${listingId}/calendar?startDate=${formatDateToYYYYMMDD(validatedStartDate)}&endDate=${endDate}&includeResources=1`;
    const headers = {
      accept: 'application/json',
      authorization: `Bearer ${accessToken}`,
      'Cache-control': 'no-cache',
    };

    try {
      const response = await this.guestyService.fetchWithRetry(
        url,
        headers,
        5,
        5000,
        false,
      );
      return response.result; // Hostaway returns data in 'result' array
    } catch (error) {
      throw new BadRequestException(
        'Failed to retrieve calendar data from Hostaway.',
      );
    }
  }

  /**
   * Groups consecutive blocked days into blocks based on date and note.
   * @param days Array of blocked day objects
   * @returns Array of grouped blocks
   */
  private groupConsecutiveDays(days: any[]): any[] {
    if (days.length === 0) return [];

    const sortedDays = [...days].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
    );

    const blocks: any[] = [];
    let currentBlock = {
      startDate: sortedDays[0].date,
      endDate: sortedDays[0].date,
      daysInBlock: [sortedDays[0]],
      note: sortedDays[0].note,
      price: sortedDays[0].price,
    };

    for (let i = 1; i < sortedDays.length; i++) {
      const currentDay = sortedDays[i];
      const currentDate = new Date(currentDay.date);
      const prevDate = new Date(currentBlock.endDate);
      const dayDiff =
        (currentDate.getTime() - prevDate.getTime()) / (1000 * 3600 * 24);

      if (dayDiff === 1 && currentDay.note === currentBlock.note) {
        currentBlock.endDate = currentDay.date;
        currentBlock.daysInBlock.push(currentDay);
      } else {
        blocks.push(currentBlock);
        currentBlock = {
          startDate: currentDay.date,
          endDate: currentDay.date,
          daysInBlock: [currentDay],
          note: currentDay.note,
          price: currentDay.price,
        };
      }
    }

    blocks.push(currentBlock);
    return blocks;
  }

  /**
   * Updates multi-calendar blocks for Hostaway listings
   */
  async updateMultiCalendarBlocks({
    owner,
    apiKey,
    accessToken,
  }: {
    owner: User | mongoose.Types.ObjectId;
    apiKey: ApiKey | mongoose.Types.ObjectId;
    accessToken: string;
  }) {
    // Get Hostaway listings with launch dates
    const listings = await this.listingModel.find(
      {
        owner,
        apiKey,
        pms: ApiKeyNames.Hostaway,
        propertyLaunchDate: { $exists: true, $ne: null },
      },
      { externalListingId: 1, propertyLaunchDate: 1 },
    );

    for (const listing of listings) {
      try {
        const calendarData = await this.getHostawayAvailability({
          accessToken,
          listingId: listing.externalListingId,
          startDate: listing.propertyLaunchDate,
          endDate: generateTwoYearsFromNow(),
        });

        if (!calendarData?.length) continue;

        // Process blocked days
        const blockedDays = calendarData.filter(
          (day) => day.status === 'blocked',
        );
        const blockedBlocks = this.groupConsecutiveDays(blockedDays);

        // Map to reservations
        const manualBlockReservations = blockedBlocks.map((block) => {
          const dayCount = countDays(block.startDate, block.endDate) || 1;
          const totalPrice = block.daysInBlock.reduce(
            (sum, day) => sum + day.price,
            0,
          );

          return {
            checkInDate: block.startDate,
            checkOutDate: block.endDate,
            channel: 'manual',
            guestFirstName: block.note || 'Blocked',
            afterFees: totalPrice,
            afterFeesNightly: totalPrice / dayCount,
            propertyId: listing.externalListingId,
            reservationId: block.daysInBlock[0].id,
            id: block.daysInBlock[0].id,
            attributeType: ReservationTypeNames.block,
            owner,
            apiKey,
            pms: ApiKeyNames.Hostaway,
            reservationStatus: 'confirmed',
            numberOfGuests: 1,
            lengthOfStay: dayCount,
          };
        });

        // Bulk upsert operations
        const upsertOps = manualBlockReservations.map((reservation) => ({
          updateOne: {
            filter: {
              pms: ApiKeyNames.Hostaway,
              id: reservation.id,
              apiKey,
              owner,
            },
            update: {
              $set: {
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
                pms: ApiKeyNames.Hostaway,
              },
              $setOnInsert: {
                afterFees: reservation.afterFees,
                afterFeesNightly: reservation.afterFeesNightly,
              },
            },
            upsert: true,
          },
        }));
        await this.reservationModel.bulkWrite(upsertOps);
      } catch (error) {
        console.error(
          `Error processing listing ${listing.externalListingId}:`,
          error,
        );
      }
    }
  }

  // Function to ensure startDate is not older than 2 years
  getValidStartDate(requestedStartDate) {
    const twoYearsAgo = new Date();
    twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);

    // If requested date is before 2 years ago, use 2 years ago instead
    return requestedStartDate < twoYearsAgo ? twoYearsAgo : requestedStartDate;
  }

  // Updates listing with VRBO discounts from los_discount_vrbo table
  async updateListingWithVrboDiscountsWithRetry(
    accessToken: string,
    listingId: string,
    multiunitId: string,
  ): Promise<any> {
    try {
      // Query VRBO discounts from database
      const vrboDiscountQuery = `
      SELECT 
        \`7_day_discount\` as weeklyDiscount,
        \`28_day_discount\` as monthlyDiscount
      FROM los_discount_vrbo
      WHERE multiunit_id = ?
    `;

      const vrboDiscounts = await this.dataSource.query(vrboDiscountQuery, [
        multiunitId,
      ]);

      if (!vrboDiscounts || vrboDiscounts.length === 0) {
        console.log(`No VRBO discounts found for multiunit_id: ${multiunitId}`);
        return null;
      }

      const discount = vrboDiscounts[0];

      // Convert percentage to decimal (e.g., 10% becomes 0.10)
      const weeklyDiscountFactor =
        1 - parseFloat(discount.weeklyDiscount) / 100;
      const monthlyDiscountFactor =
        1 - parseFloat(discount.monthlyDiscount) / 100;

      // Update listing with discounts
      const url = `https://api.hostaway.com/v1/listings/${listingId}`;

      const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Cache-control': 'no-cache',
        'Content-type': 'application/json',
      };

      const updateData = {
        weeklyDiscount: weeklyDiscountFactor,
        monthlyDiscount: monthlyDiscountFactor,
      };

      // Use the existing fetchWithRetry method for PUT request
      const response = await this.guestyService.fetchWithRetry(
        url,
        headers, // Just pass headers directly, not as part of options object
        5, // retries
        5000, // delay
        false, // throw errors
        'PUT', // method
        updateData, // data (don't stringify here - the method handles it)
      );

      console.log(
        `Successfully updated VRBO discounts for listing ${listingId}: Weekly ${discount.weeklyDiscount}%, Monthly ${discount.monthlyDiscount}% Res:${response}`,
      );

      return response;
    } catch (error) {
      console.error(
        `Error updating VRBO discounts for listing ${listingId}:`,
        error,
      );
    }
  }
}

/**
 * Maps Hostaway reservation data to our internal Reservation schema
 */
export const hostawayDataMapping = (reservation: {
  reservationId: string;
  listingMapId: string;
  updatedOn: Date;
  arrivalDate: Date;
  departureDate: Date;
  numberOfGuests: number;
  totalPrice: number;
  chargeablePrice: number;
  None: number;
  guestFirstName: string;
  guestLastName: string;
  guestEmail: string;
  phone: string;
  guestAddress: string;
  guestZipCode: string;
  guestCountry: string;
  comment: string;
  channelName: string;
  cleaningFee: number;
  nights: number;
  nightlyRate: number;
  status: string;
  channelReservationId: string;
  taxAmount: number;
  channelCommissionAmount: number;
  cancellationFee: number;
  financeField: {
    total: number;
  }[];
  hostawayCommissionAmount: number;
  reservationDate: string;
}): Partial<Reservation> => {
  // Extract important nested objects
  const financeFields = reservation.financeField || [];

  // Calculate values from reservation data
  const totalPrice = reservation.totalPrice || 0;
  const nights = reservation.nights || 0;
  const channelCommission = reservation.channelCommissionAmount || 0;
  const hostawayCommission = reservation.hostawayCommissionAmount || 0;

  // Calculate derived values
  const nightlyRate = nights > 0 ? totalPrice / nights : 0;
  const afterFees = totalPrice - channelCommission - hostawayCommission;
  const afterFeesNightly = nights > 0 ? afterFees / nights : 0;

  // Find additional fees in finance fields
  const cleaningFeeFromFinance =
    financeFields.find((f: any) => f.name?.toLowerCase() === 'cleaningfee')
      ?.total || 0;

  return {
    reservationId: reservation.reservationId,
    propertyId: reservation.listingMapId || '',
    lastModified: reservation.updatedOn
      ? new Date(reservation.updatedOn)
      : null,
    checkInDate: reservation.arrivalDate
      ? new Date(reservation.arrivalDate)
      : null,
    checkOutDate: reservation.departureDate
      ? new Date(reservation.departureDate)
      : null,
    numberOfGuests: reservation.numberOfGuests || 0,
    priceClient: totalPrice,
    chargeablePrice: totalPrice,
    afterFees: afterFees,
    guestFirstName: reservation.guestFirstName || '',
    guestLastName: reservation.guestLastName || '',
    guestEmail: reservation.guestEmail || '',
    guestPhone: reservation.phone || '',
    guestAddress: reservation.guestAddress || '',
    guestZipCode: reservation.guestZipCode || '',
    guestCountry: reservation.guestCountry || '',
    comments: reservation.comment || '',
    channel: reservation.channelName || 'hostaway',
    cleaningFeePublic: reservation.cleaningFee || cleaningFeeFromFinance,
    cleaningFeeInternal: 0, // Not directly available
    lengthOfStay: nights,
    nightlyRate: nightlyRate,
    reservationStatus: getStatusType(
      reservation.status,
      hostawayConfirmStatuses,
    ),
    pmsReservationStatus: reservation.status || 'new',
    channelReservationId: reservation.channelReservationId || '',
    localTax: reservation.taxAmount || 0,
    channelFee: channelCommission,
    cancellationFee: reservation.cancellationFee || 0,
    afterFeesNightly: afterFeesNightly,
    ownerPayout: afterFees,
    reservationCreatedAt: reservation.reservationDate
      ? new Date(reservation.reservationDate)
      : new Date(), // Fallback to current date if missing
  };
};
