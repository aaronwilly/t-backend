import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApikeyService } from 'src/apikey/apikey.service';
import { Listing, ListingDocument } from './schemas/listing.schema';
import { Model } from 'mongoose';
import { FindListingsDto, UpdateListingDto } from './dto/find-listings.dto';
import {
  Reservation,
  ReservationDocument,
  ReservationTypeNames,
} from './schemas/reservation.schema';
import { hostawayDataMapping } from './connectorServices/hostaway.service';
import {
  ApiKey,
  ApiKeyDocument,
  ApiKeyNames,
} from 'src/apikey/schemas/apikey.schema';
import { User, UserDocument } from 'src/users/schemas/user.schema';
import {
  FindReservationsDto,
  UpdateReservationDto,
} from './dto/find-reservations.dto';
import {
  guestyDataMapping,
  GuestyService,
} from './connectorServices/guesty.service';
import { capitalizeWords } from 'src/helpers/converters';
import {
  CompetitorListing,
  CompetitorListingDocument,
} from './schemas/competitor-listing.schema';
import {
  hyatusDataMapping,
  HyatusService,
} from './connectorServices/hyatus.service';
import { HostawayService } from './connectorServices/hostaway.service';
import { CreateLosRecordsDto } from './dto/los-records.dto';
import {
  RankHistory,
  RankHistoryDocument,
} from './schemas/rank-history.schema';
import { RentalsUnitedService } from './connectorServices/rentalsUnited.service';
import { Log, LogDocument, LogStatus, LogTypes } from './schemas/logs.schema';
import { GetLogsDto } from './dto/get-logs.dto';
import { FetchListingAvailabilityService } from './fetchAvailability.service';
import { UsersService } from 'src/users/users.service';
import { Role } from 'src/auth/enums/role.enum';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { ReservationMelted } from './schemas/reservation-melted.schema';
import { VirtualBrowserActionsHostawayService } from './virtualBrowserActions/hostawayActions.service';
import {
  DirectPmsAccess,
  DirectPmsAccessDocument,
} from './schemas/direct-pms-access.schema';
import * as NodeCache from 'node-cache';
import { NotificationsService } from 'src/notifications/notifications.service';
import { MarketService } from 'src/market/market.service';
import { ZendeskContactsService } from 'src/zendesk-contacts/zendesk-contacts.service';

@Injectable()
export class PmsService {
  // Initialize NodeCache with TTL of 30 minutes and check period of 10 minutes
  private processingCache: NodeCache;

  constructor(
    private apikeyService: ApikeyService,
    private guestyService: GuestyService,
    private hyatusService: HyatusService,
    @InjectDataSource() private dataSource: DataSource,
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<ListingDocument>,
    @InjectModel(Reservation.name, 'listings')
    private reservationModel: Model<ReservationDocument>,
    @InjectModel(ApiKey.name, 'listings')
    private apiKeyModel: Model<ApiKeyDocument>,
    @InjectModel(DirectPmsAccess.name, 'listings')
    private directPmsAccessModel: Model<DirectPmsAccessDocument>,
    @InjectModel(User.name, 'listings')
    private userModel: Model<UserDocument>,
    @InjectModel(CompetitorListing.name, 'listings')
    private competitorListingModel: Model<CompetitorListingDocument>,
    private hostawayService: HostawayService,
    private virtualBrowserActionsHostawayService: VirtualBrowserActionsHostawayService,
    @InjectModel(RankHistory.name, 'listings')
    private rankHistoryModel: Model<RankHistoryDocument>,
    private rentalsUnitedService: RentalsUnitedService,
    private notificationsService: NotificationsService,
    private marketService: MarketService,
    private fetchListingAvailabilityService: FetchListingAvailabilityService,
    private userService: UsersService,
    @InjectModel(Log.name, 'listings')
    private logModel: Model<LogDocument>,
    @InjectModel(ReservationMelted.name, 'listings')
    private reservationMeltedModel: Model<ReservationMelted>,
    private zendeskContactsService: ZendeskContactsService,
  ) {
    // Initialize cache with options
    this.processingCache = new NodeCache({
      stdTTL: 1800, // 30 minutes default TTL
      checkperiod: 600, // Check for expired keys every 10 minutes
      deleteOnExpire: true, // Delete expired keys automatically
      useClones: false, // Don't clone data for better performance
    });

    // Optional: Listen to cache events
    this.processingCache.on('expired', (key, value) => {
      console.log(`Processing cache expired for listing: ${key}: ${value}`);
      // You could add cleanup logic or notifications here
    });

    this.processingCache.on('del', (key, value) => {
      console.log(`Processing cache deleted for listing: ${key}: ${value}`);
    });
  }

  async findListings(email: string, query: FindListingsDto) {
    const user = await this.userService.findUserByEmail({
      email,
    });
    const isAdmin = user.role == Role.Admin;
    const activePms = await this.apikeyService.activePms(email);

    if (!activePms) {
      throw new NotFoundException('Please add or activate a PMS first');
    }

    const {
      title,
      bedrooms,
      bathrooms,
      priceMin,
      priceMax,
      search,
      page = 1,
      limit = 10,
      filters,
      fields,
    } = query;

    const filter: any = {
      ...(!isAdmin
        ? {
            apiKey: activePms,
          }
        : {}),
    };

    const dynamicFilters: any = {};

    let filtersData = null;

    if (filters) {
      filtersData = JSON.parse(filters);
    }

    const hideDuplicate = filtersData?.find(
      (e) => e.id === 'hideDuplicate',
    )?.value;
    const filterWithoutExternalFilters = filtersData?.filter(
      (e) => e.id != 'hideDuplicate',
    );

    // Exact match filters
    if (filters) {
      const andConditions = []; // To hold $and conditions

      filterWithoutExternalFilters.forEach(
        (el: { id: string; value: string[] | number[] }) => {
          const orConditions = []; // To hold $or conditions for each filter

          el.value.forEach((element: string | number) => {
            orConditions.push({ [el.id]: element }); // Add each value as an $or condition
          });

          // Add the $or conditions for this filter to the $and array
          andConditions.push({ $or: orConditions });
        },
      );

      // Combine all $and conditions
      dynamicFilters.$and = andConditions;
    }

    if (query.removeDuplicates == 1 || hideDuplicate) {
      filter.$expr = { $eq: ['$externalListingId', '$parentExternalId'] };
    }

    if (title) {
      filter.name = { $regex: title, $options: 'i' };
    }

    if (bedrooms !== undefined) {
      filter.bedrooms = bedrooms;
    }

    if (bathrooms !== undefined) {
      filter.bathrooms = bathrooms;
    }

    if (priceMin !== undefined || priceMax !== undefined) {
      filter.pricePerNight = {};
      if (priceMin !== undefined) {
        filter.pricePerNight.$gte = priceMin;
      }
      if (priceMax !== undefined) {
        filter.pricePerNight.$lte = priceMax;
      }
    }

    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { nickname: { $regex: search, $options: 'i' } },
        { externalListingId: { $regex: search, $options: 'i' } },
        { ['address.street']: { $regex: search, $options: 'i' } },
        { ['address.city']: { $regex: search, $options: 'i' } },
        { ['address.state']: { $regex: search, $options: 'i' } },
        { ['address.zipcode']: { $regex: search, $options: 'i' } },
        { ['address.country']: { $regex: search, $options: 'i' } },
        { ['address.countryCode']: { $regex: search, $options: 'i' } },
        ...(!isNaN(Number(search))
          ? [{ bathrooms: { $eq: search } }, { pricePerNight: { $eq: search } }]
          : []),
      ];
    }

    const skip = (page - 1) * limit;

    const combinedFilter = { ...dynamicFilters, ...filter };

    // Execute both queries in parallel
    const [listings, total, uniqueClusterIds] = await Promise.all([
      this.listingModel
        .find(combinedFilter, fields || '')
        .skip(skip)
        .limit(limit)
        .populate('parentListing') // Populate the virtual field
        .exec(),
      this.listingModel.countDocuments(combinedFilter).exec(),
      this.listingModel
        .distinct('clusterId', {
          ...(!isAdmin
            ? {
                owner: activePms[0].owner,
              }
            : {}),
        })
        .exec(),
    ]);

    const totalPages = Math.ceil(total / limit);

    let usersFilters = [];

    if (isAdmin) {
      usersFilters = await this.userModel.find();
    }

    const queryFilters = [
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
      {
        key: 'hideDuplicate',
        title: 'Hide Duplicates',
        type: 'select',
        options: [
          { label: 'Yes', value: true },
          { label: 'No', value: false },
        ],
      },
      {
        key: 'enablePriceSync',
        title: 'Price Sync',
        type: 'multiselect',
        options: [
          { label: 'Yes', value: true },
          { label: 'No', value: false },
        ],
      },
      {
        key: 'typeOfUnit',
        title: 'Type of Unit',
        type: 'multiselect',
        options: [
          { label: 'Multi-Unit', value: 'MTL' },
          { label: 'Multi-Unit Child', value: 'MTL_CHILD' },
          { label: 'Single Unit', value: 'SINGLE' },
        ],
      },
      {
        key: 'clusterId',
        title: 'Clusters',
        type: 'multiselect',
        options: [
          ...uniqueClusterIds
            .filter((e) => e != null) // Exclude null/undefined
            .sort((a, b) => Number(a) - Number(b)) // Sort alphabetically
            .map((e) => {
              return {
                label: e,
                value: e,
              };
            }),
        ],
      },
      {
        key: 'pms',
        title: 'PMS',
        type: 'multiselect',
        options: [
          { label: 'Guesty', value: ApiKeyNames.Guesty },
          { label: 'Hostaway', value: ApiKeyNames.Hostaway },
          { label: 'Rentals United', value: ApiKeyNames.RentalsUnited },
        ],
      },
      ...(isAdmin
        ? [
            {
              key: 'owner',
              title: 'Users',
              type: 'multiselect',
              options: [
                ...usersFilters.map((e: UserDocument) => {
                  return {
                    label: `${e.username} (${e.email})`,
                    value: e._id,
                  };
                }),
              ],
            },
          ]
        : [{}]),
    ];

    return {
      data: listings,
      total,
      page,
      limit,
      totalPages,
      filters: queryFilters,
    };
  }

  async findAllListings(
    email: string,
    query: Omit<FindListingsDto, 'page' | 'limit'>,
    isAdmin: boolean = false,
  ) {
    const isUser = !isAdmin;
    const activePms = isUser && (await this.apikeyService.activePms(email));

    if (!activePms && isUser) {
      throw new NotFoundException('Please add or activate a PMS first');
    }

    const { title, bedrooms, bathrooms, priceMin, priceMax, search, filters } =
      query;

    const filter: any = {
      ...(isUser
        ? {
            apiKey: activePms,
          }
        : {}),
    };

    const dynamicFilters: any = {};

    let filtersData = null;

    if (filters) {
      filtersData = JSON.parse(filters);
    }

    const hideDuplicate = filtersData?.find(
      (e) => e.id === 'hideDuplicate',
    )?.value;
    const filterWithoutExternalFilters = filtersData?.filter(
      (e) => e.id != 'hideDuplicate',
    );

    // Exact match filters
    if (filters) {
      const andConditions = [];

      filterWithoutExternalFilters.forEach(
        (el: { id: string; value: string[] | number[] }) => {
          const orConditions = [];

          el.value.forEach((element: string | number) => {
            orConditions.push({ [el.id]: element });
          });

          andConditions.push({ $or: orConditions });
        },
      );

      dynamicFilters.$and = andConditions;
    }

    if (query.removeDuplicates == 1 || hideDuplicate) {
      filter.$expr = { $eq: ['$externalListingId', '$parentExternalId'] };
    }

    if (title) {
      filter.name = { $regex: title, $options: 'i' };
    }

    if (bedrooms !== undefined) {
      filter.bedrooms = bedrooms;
    }

    if (bathrooms !== undefined) {
      filter.bathrooms = bathrooms;
    }

    if (priceMin !== undefined || priceMax !== undefined) {
      filter.pricePerNight = {};
      if (priceMin !== undefined) {
        filter.pricePerNight.$gte = priceMin;
      }
      if (priceMax !== undefined) {
        filter.pricePerNight.$lte = priceMax;
      }
    }

    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { nickname: { $regex: search, $options: 'i' } },
        { externalListingId: { $regex: search, $options: 'i' } },
        { ['address.street']: { $regex: search, $options: 'i' } },
        { ['address.city']: { $regex: search, $options: 'i' } },
        { ['address.state']: { $regex: search, $options: 'i' } },
        { ['address.zipcode']: { $regex: search, $options: 'i' } },
        { ['address.country']: { $regex: search, $options: 'i' } },
        { ['address.countryCode']: { $regex: search, $options: 'i' } },
        ...(!isNaN(Number(search))
          ? [{ bathrooms: { $eq: search } }, { pricePerNight: { $eq: search } }]
          : []),
      ];
    }

    const combinedFilter = { ...dynamicFilters, ...filter };

    // Get all listings without pagination
    const listings = await this.listingModel
      .find(combinedFilter)
      .populate('parentListing')
      .exec();

    return {
      data: listings,
      total: listings.length,
    };
  }

  async updateListing(
    email: string,
    listingId: string,
    data: UpdateListingDto,
  ) {
    const activePms = await this.apikeyService.activePms(email);

    if (!activePms) {
      throw new NotFoundException('Please add or activate a PMS first');
    }

    const listing = await this.listingModel.findOne({
      apiKey: activePms,
      externalListingId: listingId,
    });

    if (!listing) {
      throw new NotFoundException('Listing not found');
    }
    if (
      data?.parentListingId &&
      data?.parentListingId != listing.parentExternalId
    ) {
      listing.parentExternalId = data.parentListingId;
      // this.updateMeltedReservations(activePms);
      // Find all reservations with duplicatePropertyId = listingId and replace the propertyId with parentListingId
      // await this.reservationModel.updateMany(
      //   {
      //     apiKey: activePms,
      //     duplicatePropertyId: listingId,
      //   },
      //   {
      //     $set: { propertyId: data.parentListingId },
      //   },
      // );
    }

    if (data?.neighborhoodClass) {
      listing.neighborhoodClass =
        data.neighborhoodClass === 'neighborhood_'
          ? ''
          : data.neighborhoodClass;
    }

    if (data?.cityWeight !== undefined && data?.cityWeight !== null) {
      listing.cityWeight = data.cityWeight;
    }
    await listing.save();

    return listing;
  }

  async findSingleReservation(email: string, reservationId: string) {
    const user = await this.userService.findUserByEmail({
      email,
    });
    const isAdmin = user.role == Role.Admin;
    const activePms = await this.apikeyService.activePms(email);

    if (!activePms) {
      throw new NotFoundException('Please add or activate a PMS first');
    }

    const reservation = await this.reservationModel.findOne({
      ...(isAdmin
        ? {}
        : {
            apiKey: activePms,
          }),
      _id: reservationId,
    });

    if (!reservation) {
      throw new NotFoundException('Reservation not found');
    }

    return reservation;
  }

  async findSingleListing(email: string, listingId: string) {
    const user = await this.userService.findUserByEmail({
      email,
    });
    const isAdmin = user.role == Role.Admin;
    const activePms = await this.apikeyService.activePms(email);

    if (!activePms) {
      throw new NotFoundException('Please add or activate a PMS first');
    }

    const listing = await this.listingModel.findOne({
      ...(isAdmin
        ? {}
        : {
            apiKey: activePms,
          }),
      externalListingId: listingId,
    });
    // .populate({
    //   path: 'rankHistory',
    //   options: {
    //     sort: { createdAt: -1 }, // Sort by createdAt in descending order
    //     limit: 30
    //   }
    // });

    if (!listing) {
      throw new NotFoundException('Listing not found');
    }

    // Find top 15 competitive listings for this listing - airbnb
    const competitiveListings = await this.competitorListingModel
      .find({
        targetListingUrl: listing.externalListingUrls.find(
          (x) => x.source === 'airbnb',
        )?.url,
      })
      .sort({ score: -1 })
      .limit(15)
      .lean()
      .exec();

    const rankHistory = await this.rankHistoryModel
      .find({ externalListingId: listing.externalListingId })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    const rankStats = rankHistory.reduce(
      (acc, curr) => {
        acc.totalRank += curr.rank;
        acc.totalPrice += curr.price;
        acc.count++;
        return acc;
      },
      { totalRank: 0, totalPrice: 0, count: 0 },
    );

    const listingObject = listing.toObject();
    listingObject['rankHistory'] = rankHistory.map((record) => ({
      rank: record.rank,
      price: record.price,
      page: record.page,
      url: record.url,
      createdAt: record.createdAt, // Include createdAt in the response
      priceString: record.priceString,
    }));

    return {
      ...listingObject,
      competitiveListings,
      rankStats: {
        averageRank:
          rankStats.count > 0
            ? Math.round((rankStats.totalRank / rankStats.count) * 100) / 100
            : null,
        averagePrice:
          rankStats.count > 0
            ? Math.round((rankStats.totalPrice / rankStats.count) * 100) / 100
            : null,
        lastRank: rankHistory[0]?.rank || null,
      },
    };
  }

  async togglePriceSync(email: string, listingId: string) {
    const activePms = await this.apikeyService.activePms(email);

    if (!activePms) {
      throw new NotFoundException('Please add or activate a PMS first');
    }

    const listing = await this.listingModel.findOne({
      apiKey: activePms,
      _id: listingId,
    });

    if (!listing) {
      throw new NotFoundException('Listing not found');
    }

    listing.enablePriceSync = !listing.enablePriceSync;
    await listing.save();

    return listing;
  }

  async toggleScrapeEnable(email: string, listingId: string) {
    const activePms = await this.apikeyService.activePms(email);

    if (!activePms) {
      throw new NotFoundException('Please add or activate a PMS first');
    }

    const listing = await this.listingModel.findOne({
      apiKey: activePms,
      externalListingId: listingId,
    });

    if (!listing) {
      throw new NotFoundException('Listing not found');
    }

    listing.isScrapeEnable = !listing.isScrapeEnable;
    await listing.save();

    return listing;
  }

  // activePms: ApiKeyDocument[]
  async updateMeltedReservations() {
    // Update melted reservations
    // await this.guestyService.createVacantReservationMelted({
    //   apiKey: activePms[0]._id,
    //   owner: activePms[0].owner,
    // });
    // await this.guestyService.updateMeltedReservation({
    //   apiKey: activePms[0]._id,
    //   owner: activePms[0].owner,
    // });
    // await this.guestyService.propertyLaunchDateUpdate({
    //   owner: activePms[0].owner,
    //   apiKey: activePms[0]._id,
    // });
  }

  async hostawayReservationWebhook(body: any) {
    try {
      const { event, data, accountId } = body;
      await this.logWebhookEvent({
        pms: ApiKeyNames.Hostaway,
        eventType: event,
        accountId: accountId.toString(),
        reservationId: data?.reservationId?.toString(),
        message: `Webhook received: ${event} for account ${accountId}`,
        level: 1,
        status: LogStatus.Info,
      });
      // Find api key
      const apiKeys = await this.apiKeyModel.find({
        hostawayAccountId: accountId.toString(),
      });
      if (!apiKeys.length) {
        throw new NotFoundException('Api key not found');
      }
      if (['reservation.created', 'reservation.updated'].includes(event)) {
        apiKeys.forEach(async (apiKey) => {
          try {
            // Get listing data first
            const listing = await this.listingModel.findOne({
              externalListingId: data.listingMapId || '',
            });

            // Capture the updated/upserted reservation
            const updatedReservation =
              await this.reservationModel.findOneAndUpdate(
                {
                  id: data.reservationId,
                  apiKey: apiKey as ApiKey,
                },
                {
                  $set: hostawayDataMapping(data),
                  $setOnInsert: {
                    owner: apiKey.owner as User,
                    pms: 'hostaway',
                    priceSyncOn: listing?.enablePriceSync || false,
                  },
                },
                {
                  upsert: true,
                  new: true, // Returns the updated document
                },
              );
            // Pass the updated reservation to `customReservations`
            await this.guestyService.updateMeltedReservation({
              owner: apiKey?.owner as User,
              apiKey: apiKey?._id,
              pms: ApiKeyNames.Hostaway,
              reservationStatus: {
                $in: ['new', 'modified'],
              },
              customReservations: [updatedReservation], // Pass the updated data
            });
          } catch (error) {
            console.error(
              `Error processing Hostaway reservation for apiKey ${apiKey._id}:`,
              error,
            );
            // Continue with next apiKey
          }
        });
      }
      return body;
    } catch (error) {
      console.error('Error in hostawayReservationWebhook:', error);
      // Return the body to acknowledge receipt even if processing failed
      return body;
    }
  }

  async guestyReservationWebhook(body: any) {
    try {
      const { event, reservation } = body;
      const accountId = reservation?.accountId?.toString();

      await this.logWebhookEvent({
        pms: ApiKeyNames.Guesty,
        eventType: event,
        accountId,
        reservationId: reservation?._id?.toString(),
        message: `Webhook received: ${event} for account ${accountId}`,
        level: 1,
        status: LogStatus.Info,
      });

      // Find api key
      const apiKeys = await this.apiKeyModel.find({
        guestyAccountId: reservation?.accountId?.toString(),
      });
      if (!apiKeys.length) {
        throw new NotFoundException('Api key not found');
      }

      if (['reservation.new'].includes(event)) {
        apiKeys.forEach(async (apiKey) => {
          try {
            // Get listing data first
            const listing = await this.listingModel.findOne({
              externalListingId: reservation.listingId || '',
            });

            const priceSyncEnabled = listing?.enablePriceSync || false;

            // Capture the newly created reservation
            const newReservation = await this.reservationModel.create({
              owner: apiKey.owner as User,
              apiKey: apiKey as ApiKey,
              pms: 'guesty',
              id: reservation._id.toString(),
              priceSyncOn: priceSyncEnabled,
              ...guestyDataMapping(reservation),
            });

            // Send Slack notification if priceSync is enabled for new reservation
            if (priceSyncEnabled) {
              await this.notificationsService.sendMessageToChannel(
                `New KFE reservation created for listing: ${listing?.name} (${listing?.externalListingId})`,
                'slack-notification-test',
              );
            }

            // Pass the new reservation to `customReservations`
            await this.guestyService.updateMeltedReservation({
              owner: apiKey?.owner as User,
              apiKey: apiKey?._id,
              pms: ApiKeyNames.Guesty,
              customReservations: [newReservation], // Pass the newly created data
            });
          } catch (error) {
            console.error(
              `Error processing Guesty new reservation for apiKey ${apiKey._id}:`,
              error,
            );
            // Continue with next apiKey
          }
        });
      }
      if (['reservation.updated'].includes(event)) {
        // Find the reservation is updated or not
        apiKeys.forEach(async (apiKey) => {
          try {
            await this.reservationModel.findOneAndUpdate(
              {
                id: reservation._id.toString(),
                apiKey: apiKey as ApiKey,
              }, // Find the reservation
              { $set: guestyDataMapping(reservation) }, // Update multiple fields
              { new: true }, // Return the updated document
            );
          } catch (error) {
            console.error(
              `Error updating Guesty reservation for apiKey ${apiKey._id}:`,
              error,
            );
            // Continue with next apiKey
          }
        });
      }
      return body;
    } catch (error) {
      console.error('Error in guestyReservationWebhook:', error);
      // Return the body to acknowledge receipt even if processing failed
      return body;
    }
  }

  async hyatusReservationWebhook(body: any) {
    try {
      const { event, reservation } = body;
      const hyatusUserEmail = 'michaelort@ortpropertygroup.com';

      await this.logWebhookEvent({
        pms: ApiKeyNames.RentalsUnited,
        eventType: event,
        accountId: body.hyatusUserEmail,
        reservationId: reservation?.reservation_id?.toString(),
        message: `Webhook received: ${event} for user ${body.hyatusUserEmail}: ${JSON.stringify(body)}`,
        level: 1,
        status: LogStatus.Info,
      });

      // Find api key
      const apiKeys = await this.apiKeyModel.find({
        rentalsUnitedUsername: hyatusUserEmail,
      });
      if (!apiKeys.length) {
        throw new NotFoundException('Api key not found');
      }

      if (['reservation.new'].includes(event)) {
        // Check if the event is created then resync the reservation
        apiKeys.forEach(async (apiKey) => {
          try {
            // Get listing data first
            const listing = await this.listingModel.findOne({
              externalListingId: reservation.property_id || '',
            });

            // Get user data for friends & family detection
            const userData = await this.hyatusService.getUserDataForReservation(
              reservation.reservation_id.toString(),
            );

            // Combine reservation and user data for mapping
            const reservationWithUserData = {
              ...reservation,
              ...userData,
            };

            // Capture the newly created reservation
            const newReservation = await this.reservationModel.create({
              owner: apiKey.owner as User,
              apiKey: apiKey as ApiKey,
              pms: ApiKeyNames.RentalsUnited,
              id: reservation.reservation_id.toString(),
              priceSyncOn: listing?.enablePriceSync || false,
              ...hyatusDataMapping(reservationWithUserData),
            });

            // Sync melted data
            if (
              newReservation?.attributeType === ReservationTypeNames.reservation
            ) {
              // Sync melted reservation
              await this.guestyService.updateMeltedReservation({
                owner: apiKey.owner as User,
                apiKey: apiKey._id,
                pms: ApiKeyNames.RentalsUnited,
                reservationStatus: { $in: ['active'] },
                customReservations: [newReservation],
              });
            } else {
              // Sync melted block
              await this.guestyService.updateMeltedBlockReservation({
                owner: apiKey.owner as User,
                apiKey: apiKey._id,
                pms: ApiKeyNames.RentalsUnited,
                reservationStatus: { $in: ['active'] },
                customReservations: [newReservation],
              });
            }

            await this.hyatusService.updateCalendarData({
              listingId: listing.externalListingId,
            });

            // Process reservation contacts
            try {
              await this.zendeskContactsService.processReservationContacts(
                reservation.reservation_id.toString(),
              );
            } catch (error) {
              console.error(
                `Error processing contacts for reservation ${reservation.reservation_id}:`,
                error,
              );
            }
          } catch (error) {
            console.error(
              `Error processing Hyatus new reservation for apiKey ${apiKey._id}:`,
              error,
            );
            // Add logs
            await this.logWebhookEvent({
              pms: ApiKeyNames.RentalsUnited,
              eventType: event,
              accountId: hyatusUserEmail,
              reservationId: reservation.reservation_id.toString(),
              message: `Error processing Hyatus new reservation for apiKey ${apiKey._id}:`,
              level: 1,
              status: LogStatus.Error,
            });
            // Continue with next apiKey
          }
        });
      }
      if (['reservation.updated'].includes(event)) {
        // Find the reservation is updated or not
        apiKeys.forEach(async (apiKey) => {
          try {
            // First, find the existing reservation to check if propertyId or dates changed
            const existingReservation = await this.reservationModel.findOne({
              id: reservation.reservation_id.toString(),
              apiKey: apiKey as ApiKey,
            });

            // If dates changed, make the old date range vacant first
            if (existingReservation) {
              // Find all melted records for the old date range
              const oldDateMeltedRecords =
                await this.reservationMeltedModel.find({
                  $or: [
                    { reservation: existingReservation._id },
                    { manualBlockReservation: existingReservation._id },
                  ],
                });

              // Make all old date melted records vacant
              for (const melted of oldDateMeltedRecords) {
                await this.reservationMeltedModel.updateOne(
                  { _id: melted._id },
                  {
                    $set: {
                      linkedVacantPropertyId: melted.propertyId,
                      status: 'vacant',
                    },
                    $unset: {
                      reservationId: '',
                      reservation: '',
                      propertyId: '',
                      manualBlockReservation: '',
                    },
                  },
                );
              }
            }

            // Get user data for friends & family detection
            const userData = await this.hyatusService.getUserDataForReservation(
              reservation.reservation_id.toString(),
            );

            // Combine reservation and user data for mapping
            const reservationWithUserData = {
              ...reservation,
              ...userData,
            };

            // Update the reservation with new data
            const updatedData = await this.reservationModel.findOneAndUpdate(
              {
                id: reservation.reservation_id.toString(),
                apiKey: apiKey as ApiKey,
              },
              { $set: hyatusDataMapping(reservationWithUserData) },
              { new: true },
            );

            // Check if propertyId, checkInDate, or checkOutDate has changed
            const propertyIdChanged =
              existingReservation &&
              existingReservation.propertyId !== updatedData.propertyId;

            const checkInDateChanged =
              existingReservation &&
              existingReservation.checkInDate?.getTime() !==
                updatedData.checkInDate?.getTime();

            const checkOutDateChanged =
              existingReservation &&
              existingReservation.checkOutDate?.getTime() !==
                updatedData.checkOutDate?.getTime();

            const needsRemelt =
              propertyIdChanged || checkInDateChanged || checkOutDateChanged;

            if (updatedData.reservationStatus != 'active') {
              const meltedData = await this.reservationMeltedModel.find({
                $or: [
                  { reservation: updatedData },
                  { manualBlockReservation: updatedData },
                ],
              });
              // Process each melted document
              for (const melted of meltedData) {
                // Update to remove fields and replace linkedVacantPropertyId
                await this.reservationMeltedModel.updateOne(
                  { _id: melted._id },
                  {
                    $set: {
                      linkedVacantPropertyId: melted.propertyId, // Replace with propertyId
                      status: 'vacant', // Make this melted day vacant again
                    },
                    $unset: {
                      reservationId: '', // Remove reservationId
                      reservation: '', // Remove reservation
                      propertyId: '', // Remove propertyId after copying
                      manualBlockReservation: '',
                    },
                  },
                );
              }
            } else {
              // Reservation is still active
              if (needsRemelt) {
                // Step 1: Make old property's melted records vacant (single query)
                await this.reservationMeltedModel.updateMany(
                  {
                    propertyId: existingReservation.propertyId,
                  },
                  {
                    $set: {
                      linkedVacantPropertyId: existingReservation.propertyId,
                      status: 'vacant',
                    },
                    $unset: {
                      reservationId: '',
                      reservation: '',
                      propertyId: '',
                      manualBlockReservation: '',
                    },
                  },
                );

                // Step 2: Sync melted data
                const allReservations = await this.reservationModel.find({
                  owner: apiKey.owner as User,
                  apiKey: apiKey as ApiKey,
                  pms: ApiKeyNames.RentalsUnited,
                  propertyId: existingReservation.propertyId,
                  reservationStatus: { $in: ['active'] },
                });
                await this.guestyService.updateMeltedReservation({
                  owner: apiKey.owner as User,
                  apiKey: apiKey._id,
                  pms: ApiKeyNames.RentalsUnited,
                  reservationStatus: { $in: ['active'] },
                  customReservations: allReservations,
                });
                await this.guestyService.updateMeltedReservation({
                  owner: apiKey.owner as User,
                  apiKey: apiKey._id,
                  pms: ApiKeyNames.RentalsUnited,
                  reservationStatus: { $in: ['active'] },
                  customReservations: [updatedData],
                });
              } else {
                // Single reservation/block needs to be updated
                if (
                  updatedData?.attributeType ===
                  ReservationTypeNames.reservation
                ) {
                  // Step: Sync melted reservation
                  await this.guestyService.updateMeltedReservation({
                    owner: apiKey.owner as User,
                    apiKey: apiKey._id,
                    pms: ApiKeyNames.RentalsUnited,
                    reservationStatus: { $in: ['active'] },
                    customReservations: [updatedData],
                  });
                  {
                    // Step: Sync melted block
                    await this.guestyService.updateMeltedBlockReservation({
                      owner: apiKey.owner as User,
                      apiKey: apiKey._id,
                      pms: ApiKeyNames.RentalsUnited,
                      reservationStatus: { $in: ['active'] },
                      customReservations: [updatedData],
                    });
                  }
                }
              }
            }
            await this.hyatusService.updateCalendarData({
              listingId: existingReservation.propertyId,
            });

            // Process reservation contacts
            try {
              await this.zendeskContactsService.processReservationContacts(
                reservation.reservation_id.toString(),
              );
            } catch (error) {
              console.error(
                `Error processing contacts for reservation ${reservation.reservation_id}:`,
                error,
              );
            }
          } catch (error) {
            console.error(
              `Error updating Hyatus reservation for apiKey ${apiKey._id}:`,
              error,
            );
            // Add logs
            await this.logWebhookEvent({
              pms: ApiKeyNames.RentalsUnited,
              eventType: event,
              accountId: hyatusUserEmail,
              reservationId: reservation.reservation_id.toString(),
              message: `Error updating Hyatus reservation for apiKey ${apiKey._id}:`,
              level: 1,
              status: LogStatus.Error,
            });
            // Continue with next apiKey
          }
        });
      }

      // Add 3 second delay before returning
      await new Promise((resolve) => setTimeout(resolve, 10000));

      return body;
    } catch (error) {
      console.error('Error in hyatusReservationWebhook:', error);
      // Return the body to acknowledge receipt even if processing failed
      return body;
    }
  }

  async findReservations(email: string, query: FindReservationsDto) {
    const user = await this.userService.findUserByEmail({
      email,
    });
    const isAdmin = user.role == Role.Admin;
    const activePms = await this.apikeyService.activePms(email);

    if (!activePms) {
      throw new NotFoundException('Please add or activate a PMS first');
    }

    const {
      filters,
      guestFirstName,
      guestLastName,
      guestEmail,
      checkOutDateStart,
      checkOutDateEnd,
      priceClientMin,
      priceClientMax,
      numberOfGuests,
      propertyId,
      search,
      page = 1,
      limit = 10,
      isOverbooked = false,
    } = query;

    const filtersData = JSON.parse(filters);

    const dateRange = filtersData?.find((e) => e.id === 'dateRange')?.value;

    let filter: any = {
      ...(!isAdmin
        ? {
            apiKey: activePms,
          }
        : {}),
    };
    const dynamicFilters: any = {};

    // Exact match filters
    if (filters) {
      const andConditions = []; // To hold $and conditions

      filtersData
        // Filter dateRange out of the filters
        .filter((e) => e.id !== 'dateRange')
        .forEach((el: { id: string; value: string[] | number[] }) => {
          const orConditions = []; // To hold $or conditions for each filter

          el.value.forEach((element: string | number) => {
            orConditions.push({ [el.id]: element }); // Add each value as an $or condition
          });

          // Add the $or conditions for this filter to the $and array
          andConditions.push({ $or: orConditions });
        });

      // Combine all $and conditions
      dynamicFilters.$and = andConditions;
    }

    // Exact match propertyId
    if (propertyId) {
      // For single property page we will add duplicate properties with parent one
      const duplicateProperties =
        await this.guestyService.getDuplicateProperties({
          owner: activePms[0].owner,
        });
      const multiUnits = await this.guestyService.getMultiUnitListings({});
      const linkedProperties = await this.guestyService.findLinkedProperty(
        propertyId,
        duplicateProperties,
        multiUnits,
        'propertyId',
      );

      filter = {
        ...filter,
        ...linkedProperties,
      };
    }

    // Partial match filters
    if (guestFirstName) {
      filter.guestFirstName = { $regex: guestFirstName, $options: 'i' };
    }

    if (guestLastName) {
      filter.guestLastName = { $regex: guestLastName, $options: 'i' };
    }

    if (guestEmail) {
      filter.guestEmail = { $regex: guestEmail, $options: 'i' };
    }

    // Date range filters
    if (dateRange?.from || dateRange?.to) {
      filter.$and = filter.$and || []; // Ensure $and is initialized

      if (dateRange?.from) {
        filter.$and.push({
          checkOutDate: { $gt: new Date(dateRange.from) },
        });
      }

      if (dateRange?.to) {
        filter.$and.push({
          checkInDate: { $lte: new Date(dateRange.to) },
        });
      }
    }

    if (checkOutDateStart || checkOutDateEnd) {
      filter.checkOutDate = {};
      if (checkOutDateStart)
        filter.checkOutDate.$gte = new Date(checkOutDateStart);
      if (checkOutDateEnd) filter.checkOutDate.$lte = new Date(checkOutDateEnd);
    }

    // Numeric range filter
    if (priceClientMin !== undefined || priceClientMax !== undefined) {
      filter.priceClient = {};
      if (priceClientMin !== undefined)
        filter.priceClient.$gte = priceClientMin;
      if (priceClientMax !== undefined)
        filter.priceClient.$lte = priceClientMax;
    }

    // Exact numeric match
    if (numberOfGuests !== undefined) {
      filter.numberOfGuests = numberOfGuests;
    }

    // Search across multiple fields
    if (search) {
      const numericSearch = !isNaN(Number(search));
      const searchConditions: unknown[] = [
        { id: { $regex: search, $options: 'i' } },
        { propertyId: { $regex: search, $options: 'i' } },
        { reservationId: { $regex: search, $options: 'i' } },
        { channelReservationId: { $regex: search, $options: 'i' } },
        { guestFirstName: { $regex: search, $options: 'i' } },
        { guestLastName: { $regex: search, $options: 'i' } },
        { guestEmail: { $regex: search, $options: 'i' } },
        { guestPhone: { $regex: search, $options: 'i' } },
        { pmsReservationStatus: { $regex: search, $options: 'i' } },
        { reservationStatus: { $regex: search, $options: 'i' } },
        { channel: { $regex: search, $options: 'i' } },
        { comments: { $regex: search, $options: 'i' } },
      ];

      if (numericSearch) {
        const numericValue = Number(search);
        const numericConditions = [
          { numberOfGuests: numericValue },
          { priceClient: numericValue },
          { chargeablePrice: numericValue },
          { afterFees: numericValue },
          { cleaningFeePublic: numericValue },
          { cleaningFeeInternal: numericValue },
          { lengthOfStay: numericValue },
          { nightlyRate: numericValue },
          { afterFeesNightly: numericValue },
          { ownerPayout: numericValue },
          { localTax: numericValue },
          { channelFee: numericValue },
          { cancellationFee: numericValue },
        ];
        searchConditions.push(...numericConditions);
      }

      filter.$or = searchConditions;
    }

    // Filter out past check-out dates for overbooked reservations
    if (isOverbooked) {
      const today = new Date();
      today.setHours(0, 0, 0, 0); // Set to start of today

      if (!filter.$and) {
        filter.$and = [];
      }
      filter.$and.push({
        checkOutDate: { $gte: today },
      });
    }

    const skip = (page - 1) * limit;

    // Combine all filters
    const combinedFilter = {
      ...dynamicFilters,
      ...filter,
      $and: [...(dynamicFilters.$and || []), ...(filter.$and || [])],
    };

    if (combinedFilter.$and && combinedFilter.$and.length === 0) {
      delete combinedFilter.$and;
    }

    // Fetch reservations and total count in parallel
    const [reservations, total, reservationStatusValues, channelNameValues] =
      await Promise.all([
        this.reservationModel
          .find(combinedFilter)
          .skip(skip)
          .limit(limit)
          .sort({ reservationCreatedAt: -1 })
          .exec(),
        this.reservationModel.countDocuments(combinedFilter).exec(),
        this.reservationModel.distinct('reservationStatus', filter).exec(),
        this.reservationModel.distinct('channel', filter).exec(),
      ]);

    // Extract propertyIds from reservations
    const propertyIds = reservations.map(
      (reservation) => reservation.propertyId,
    );

    // Fetch corresponding listings with name and images
    const listings = await this.listingModel
      .find({ externalListingId: { $in: propertyIds } })
      .select('externalListingId name images') // Include name and images
      .exec();

    // Create a map of propertyId to listing details
    const listingMap = listings.reduce((map, listing) => {
      map[listing.externalListingId] = {
        name: listing.name,
        images: listing.images,
      };
      return map;
    }, {});

    // Map listing details to reservations
    const reservationsWithDetails = reservations.map((reservation) => ({
      ...reservation.toObject(),
      name: listingMap[reservation.propertyId]?.name || null,
      images: listingMap[reservation.propertyId]?.images || [],
    }));

    const totalPages = Math.ceil(total / limit);

    // Process values into filter options format
    const processOptions = (values: any[]) =>
      values
        .filter((value) => value != null) // Exclude null/undefined
        .map((value) => ({ label: capitalizeWords(value), value }))
        // Filter out duplicates
        .filter(
          (value, index, self) =>
            self.findIndex((t) => t.value === value.value) === index,
        );

    const queryFilters = [
      {
        key: 'dateRange',
        title: 'Select Date Range',
        type: 'date',
        defaultValue: {},
      },
      {
        key: 'reservationStatus',
        title: 'Status',
        type: 'multiselect',
        options: processOptions(reservationStatusValues),
      },
      {
        key: 'channel',
        title: 'Channel',
        type: 'multiselect',
        options: processOptions(channelNameValues),
      },
      {
        key: 'priceSyncOn',
        title: 'GPT Pricing Active',
        type: 'multiselect',
        options: [
          { label: 'Yes', value: true },
          { label: 'No', value: false },
        ],
      },
    ];

    return {
      data: reservationsWithDetails,
      total,
      page,
      limit,
      totalPages,
      filters: queryFilters,
    };
  }

  /**
   * Fetches calendar data for multiple listings
   * @param email User email
   * @param listingIds Array of external listing IDs
   * @param months Number of months to fetch calendar data for (default: 3)
   * @returns Object mapping listing IDs to their calendar data
   */
  async getListingsCalendar(
    email: string,
    listingIds: string[],
    months: number = 3,
  ) {
    // Handle when listingIds is not an array or is empty
    if (!Array.isArray(listingIds) || listingIds.length === 0) {
      return { calendars: {} };
    }

    const result = { calendars: {} };

    // Process each listing ID and fetch its availability
    for (const listingId of listingIds) {
      try {
        // Use a type assertion to satisfy TypeScript
        const availabilityMap =
          await this.fetchListingAvailabilityService.fetchListingAvailability(
            listingId,
            months, // Use the months parameter instead of hardcoding 3
          );

        // Convert Map to a plain object for JSON serialization
        const availabilityObj = {};
        availabilityMap.forEach((value, key) => {
          availabilityObj[key] = value;
        });

        result.calendars[listingId] = availabilityObj;
      } catch (error) {
        // If there's an error fetching a specific listing, just log it and continue
        console.error(
          `Error fetching calendar for listing ${listingId}:`,
          error.message,
        );
        result.calendars[listingId] = { error: error.message };
      }
    }

    return result;
  }

  async updateReservation(
    email: string,
    reservationId: string,
    data: UpdateReservationDto,
  ) {
    const activePms = await this.apikeyService.activePms(email);

    if (!activePms) {
      throw new NotFoundException('Please add or activate a PMS first');
    }

    const reservation = await this.reservationModel.findOne({
      apiKey: activePms,
      id: reservationId,
    });

    if (!reservation) {
      throw new NotFoundException('Reservation not found');
    }

    if (data?.afterFeesNightly) {
      reservation.afterFeesNightly = data.afterFeesNightly;
      reservation.afterFees = data.afterFeesNightly * reservation.lengthOfStay;
    }

    await reservation.save();

    return reservation;
  }

  /**
   * Creates Length of Stay pricing records based on PMS type
   * @param email User email
   * @param createLosRecordsDto DTO with listing ID, date range, and CSV format option
   * @returns API response based on PMS type
   */
  async createLosRecords({
    email,
    createLosRecordsDto,
  }: {
    email: string;
    createLosRecordsDto: CreateLosRecordsDto;
  }) {
    const listingId = createLosRecordsDto.listingId;
    const cacheKey = `los_processing_${listingId}`;

    // Check if this listing is already being processed
    const existingProcess =
      this.processingCache.get<ProcessingCacheData>(cacheKey);

    if (existingProcess) {
      const processingTime = Date.now() - existingProcess.startTime.getTime();
      const processingMinutes = Math.floor(processingTime / 60000);

      console.log(
        `Listing ${listingId} is already being processed by ${existingProcess.email} for ${processingMinutes} minutes`,
      );

      return {
        status: 'success',
        message: `Listing ${listingId} is already being processed. Started ${processingMinutes} minutes ago.`,
        isProcessing: true,
        processingDetails: {
          startedBy: existingProcess.email,
          processingMinutes,
          status: existingProcess.status,
        },
      };
    }

    // Mark this listing as being processed with metadata
    const processData: ProcessingCacheData = {
      email,
      startTime: new Date(),
      status: 'initializing',
      pid: process.pid, // Process ID for debugging
    };

    // Set with custom TTL if needed (otherwise uses default 30 minutes)
    this.processingCache.set(cacheKey, processData);

    try {
      // Update status
      this.updateProcessingStatus(cacheKey, 'validating');

      // Create log entry first
      await this.logModel.create({
        externalListingId: listingId,
        level: 1,
        log: 'Price Sync has been triggered',
        type: LogTypes.PriceSync,
        email: email,
      });

      // Get active PMS
      const activePms = await this.apikeyService.activePms(email);
      if (!activePms) {
        return {
          status: 'error',
          message: 'Please add or activate a PMS first',
        };
      }

      this.updateProcessingStatus(cacheKey, 'fetching_listing');

      const parentListing = await this.listingModel
        .findOne({
          apiKey: activePms,
          externalListingId: listingId,
        })
        .populate('apiKey');

      if (parentListing?.externalListingId != parentListing.parentExternalId) {
        throw new BadRequestException(
          'Cannot run pricing in duplicate listing',
        );
      }

      const parentListingId = listingId;
      const listings = await this.listingModel
        .find({
          apiKey: (parentListing?.apiKey as ApiKeyDocument)?._id,
          parentExternalId: parentListingId,
        })
        .populate('apiKey');

      // Extract parameters from DTO
      const { startDate, endDate } = createLosRecordsDto;

      // Handle startDate validation with UTC/local time adjustment
      let adjustedStartDate = startDate;
      if (startDate) {
        const today = new Date().toISOString().split('T')[0];
        if (startDate < today) {
          // Instead of throwing error, adjust startDate to today
          adjustedStartDate = today;
          // Log warning for monitoring
          console.warn(
            `⚠️ StartDate ${startDate} was in the past (UTC ahead of local time). Adjusted to ${today} for listing ${listingId}. Email: ${email}`,
          );

          // Also create a log entry for tracking
          await this.logModel.create({
            externalListingId: listingId,
            level: 2, // Warning level
            log: `StartDate adjusted from ${startDate} to ${today} due to UTC/local time difference`,
            type: LogTypes.PriceSync,
            email: email,
          });
        }
      }

      this.updateProcessingStatus(cacheKey, 'processing_listings');

      // Log the final date range being processed
      await this.logModel.create({
        externalListingId: listingId,
        level: 1,
        log: `Processing pricing for date range: ${adjustedStartDate} to ${endDate}`,
        type: LogTypes.PriceSync,
        email: email,
      });

      for (let i = 0; i < listings.length; i++) {
        const listing = listings[i];

        // Update cache with progress
        this.updateProcessingStatus(
          cacheKey,
          `processing_listing_${i + 1}_of_${listings.length}`,
        );

        // Refresh TTL to prevent expiration during long processing
        this.processingCache.ttl(cacheKey, 1800); // Reset to 30 minutes

        // Handle based on PMS type
        if (listing.pms === ApiKeyNames.Hostaway) {
          // If it's a Hostaway PMS, we need the access token
          const accessToken = await this.guestyService.getDecryptedToken(
            ApiKeyNames.Hostaway,
            listing.apiKey.hostawayAccessToken,
          );
          if (!accessToken) {
            return {
              status: 'error',
              message: 'Hostaway access token not found',
            };
          }
          await this.hostawayService.syncHostawayLosRecords({
            email: email,
            listingId: listing.externalListingId,
            startDate: adjustedStartDate,
            endDate: endDate,
            apiKey: listing.apiKey as ApiKeyDocument,
            accessToken: accessToken,
            parentListingId: parentListingId,
            weekMonthDiscount: createLosRecordsDto.weekMonthDiscount || false,
          });
        } else if (listing.pms === ApiKeyNames.RentalsUnited) {
          // If it's a Rentals-United PMS, call its service directly
          await this.rentalsUnitedService.createLosRecords(
            listing.externalListingId,
            adjustedStartDate,
            endDate,
            email,
            parentListingId,
          );
          await this.marketService.verifyPricing({
            listings: [
              {
                name: listing.name,
                id: listing.externalListingId,
              },
            ],
            title: 'Syncing Verification',
          });
        }
      }

      this.updateProcessingStatus(cacheKey, 'completed');

      // Log successful completion
      await this.logModel.create({
        externalListingId: listingId,
        level: 1,
        log: 'Price Sync completed successfully',
        type: LogTypes.PriceSync,
        email: email,
      });

      return {
        status: 'success',
        message: `Processed all listing pricing for date range: ${adjustedStartDate} to ${endDate}`,
        processingTime: Date.now() - processData.startTime.getTime(),
        dateAdjusted: startDate !== adjustedStartDate,
        originalStartDate: startDate,
        finalStartDate: adjustedStartDate,
      };
    } catch (error) {
      console.error('Error in PMS service while creating LOS records:', error);

      // Update status to failed
      this.updateProcessingStatus(cacheKey, `failed: ${error.message}`);

      // Log the error
      await this.logModel.create({
        externalListingId: listingId,
        level: 3, // Error level
        log: `Price Sync failed: ${error.message}`,
        type: LogTypes.PriceSync,
        email: email,
      });

      return {
        status: 'error',
        message: `Failed to create LOS records: ${error.message}`,
        details: error.response || error,
        statusCode: error.status || 500,
      };
    } finally {
      // Always remove the listing from cache when done
      this.processingCache.del(cacheKey);
    }
  }

  /**
   * Update the processing status in cache
   */
  private updateProcessingStatus(cacheKey: string, status: string): void {
    const data = this.processingCache.get(cacheKey) as any;
    if (data) {
      this.processingCache.set(cacheKey, {
        ...data,
        status,
        lastUpdate: new Date(),
      });
    }
  }

  /**
   * Check if a listing is currently being processed
   */
  isListingBeingProcessed(listingId: string): {
    isProcessing: boolean;
    details?: any;
  } {
    const cacheKey = `los_processing_${listingId}`;
    const data = this.processingCache.get(cacheKey);

    return {
      isProcessing: !!data,
      details: data,
    };
  }

  /**
   * Get all currently processing listings
   */
  getProcessingListings(): Array<{
    listingId: string;
    email: string;
    startTime: Date;
    status: string;
    processingMinutes: number;
  }> {
    const keys = this.processingCache.keys();
    const processingListings = [];

    for (const key of keys) {
      if (key.startsWith('los_processing_')) {
        const data = this.processingCache.get(key) as any;
        if (data) {
          const listingId = key.replace('los_processing_', '');
          const processingTime =
            Date.now() - new Date(data.startTime).getTime();

          processingListings.push({
            listingId,
            email: data.email,
            startTime: data.startTime,
            status: data.status,
            processingMinutes: Math.floor(processingTime / 60000),
          });
        }
      }
    }

    return processingListings;
  }

  /**
   * Force clear a stuck process
   */
  forceCleanupProcess(listingId: string): boolean {
    const cacheKey = `los_processing_${listingId}`;
    return this.processingCache.del(cacheKey) === 1;
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): {
    keys: number;
    hits: number;
    misses: number;
    processingCount: number;
  } {
    const stats = this.processingCache.getStats();
    const processingCount = this.processingCache
      .keys()
      .filter((key) => key.startsWith('los_processing_')).length;

    return {
      keys: stats.keys,
      hits: stats.hits,
      misses: stats.misses,
      processingCount,
    };
  }

  // Update service with pagination logic
  async getLogs(
    query: GetLogsDto & { page?: number; pageSize?: number; logTypes?: string },
  ) {
    try {
      const page = query.page || 1;
      const pageSize = query.pageSize || 10;
      const skip = (page - 1) * pageSize;

      const filter: any = {
        log: { $not: /app:health_check/ },
      };

      // Apply filters
      if (query.externalListingId) {
        filter.externalListingId = query.externalListingId;
      }

      if (query.reservationId) {
        filter.reservationId = query.reservationId;
      }

      if (query.type) {
        filter.type = query.type;
      }

      // Handle logTypes filter (for backward compatibility)
      if (query.logTypes) {
        filter.type = query.logTypes;
      }

      const [logs, total] = await Promise.all([
        this.logModel
          .find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(pageSize)
          .exec(),
        this.logModel.countDocuments(filter).exec(),
      ]);

      return {
        data: {
          logs,
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
        },
      };
    } catch (error) {
      console.error('Error fetching logs:', error);
      throw new InternalServerErrorException('Failed to fetch logs');
    }
  }

  /**
   * Get unique filter values for logs
   */
  async getLogFilters() {
    try {
      const [uniqueListingIds, uniqueReservationIds, uniqueTypes] =
        await Promise.all([
          this.logModel.distinct('externalListingId').exec(),
          this.logModel.distinct('reservationId').exec(),
          this.logModel.distinct('type').exec(),
        ]);

      return {
        data: {
          listingIds: uniqueListingIds.filter((id) => id != null && id !== ''),
          reservationIds: uniqueReservationIds.filter(
            (id) => id != null && id !== '',
          ),
          types: uniqueTypes.filter((type) => type != null && type !== ''),
        },
      };
    } catch (error) {
      console.error('Error fetching log filters:', error);
      throw new InternalServerErrorException('Failed to fetch log filters');
    }
  }

  /**
   * Fetches pricing data from both database and Rentals United API
   * @param listingId The property ID
   * @param startDate Start date for the price range
   * @param endDate End date for the price range
   * @returns Combined pricing data from both sources
   */
  async getPricingData(
    listingId: string,
    startDate: string,
    endDate: string,
  ): Promise<{
    dbData: any[];
    ruData: any[];
    assignedRules?: any;
  }> {
    let parentListingId = listingId;
    try {
      const listingData = await this.listingModel
        .findOne({
          externalListingId: listingId,
        })
        .populate('apiKey');

      parentListingId = listingData?.parentExternalId;

      if (listingData.pms === ApiKeyNames.RentalsUnited) {
        // 1. Fetch data from database
        let dbQuery = `
       SELECT date, los, price
       FROM los_pricing
       WHERE multiunit_id = ?
       AND los IS NOT NULL
       AND price IS NOT NULL
     `;

        const queryParams = [parentListingId];

        if (startDate && endDate) {
          dbQuery += ` AND date BETWEEN ? AND ?`;
          queryParams.push(startDate, endDate);
        } else if (startDate) {
          dbQuery += ` AND date >= ?`;
          queryParams.push(startDate);
        } else if (endDate) {
          dbQuery += ` AND date <= ?`;
          queryParams.push(endDate);
        }

        dbQuery += ` ORDER BY date, los`;

        const dbData = await this.dataSource.query(dbQuery, queryParams);

        interface LosEntry {
          nights: string;
          price: number;
        }

        interface GroupedData {
          basePrice: number | null;
          los: LosEntry[];
        }

        // Extract and standardize the dates to ensure consistency
        const requestedStartDate = new Date(startDate);
        requestedStartDate.setHours(0, 0, 0, 0);

        const dbGrouped = dbData.reduce(
          (acc: Record<string, GroupedData>, item) => {
            // Force date to be treated in UTC to avoid timezone issues
            const itemDate = new Date(item.date);
            itemDate.setHours(12, 0, 0, 0); // Set to noon to avoid timezone shifts

            // Format date as YYYY-MM-DD
            const dateKey = itemDate.toISOString().split('T')[0];

            // Skip dates before the requested start date
            if (new Date(dateKey) < requestedStartDate) {
              return acc;
            }

            if (!acc[dateKey]) {
              acc[dateKey] = {
                basePrice: null,
                los: [],
              };
            }

            if (item.los === 1) {
              acc[dateKey].basePrice = parseFloat(item.price);
            }
            if (item.los !== 0) {
              acc[dateKey].los.push({
                nights: item.los.toString(),
                price: item.price.toString(),
              });
            }

            return acc;
          },
          {},
        );

        // Now TypeScript knows the structure of 'data'
        const formattedDbData = Object.entries(dbGrouped).map(
          ([date, data]: [string, GroupedData]) => ({
            [`${date} to ${date}`]: {
              basePrice: data.basePrice,
              los: data.los.sort(
                (a, b) => parseInt(a.nights) - parseInt(b.nights),
              ),
            },
          }),
        );

        // 3. Fetch and format RU data
        const ruResponse = await this.rentalsUnitedService.fetchPropertyPrices(
          listingId,
          startDate,
          endDate,
        );
        const ruData = Array.isArray(ruResponse) ? ruResponse : [];

        // 4. Combine data from both sources
        // interface PriceData {
        //   [key: string]: {
        //     basePrice: number | null;
        //     los: LosEntry[];
        //   };
        // }

        // const combinedData = [...formattedDbData, ...ruData].sort(
        //   (a: PriceData, b: PriceData) => {
        //     const getDate = (obj: PriceData) =>
        //       Object.keys(obj)[0].split(' to ')[0];
        //     return (
        //       new Date(getDate(a)).getTime() - new Date(getDate(b)).getTime()
        //     );
        //   },
        // );

        return {
          dbData: formattedDbData,
          ruData,
        };
      } else if (listingData?.pms === ApiKeyNames.Hostaway) {
        let query = `
        SELECT 
          DATE_FORMAT(p.date, '%Y-%m-%d') AS date,
          p.multiunit_id,
          p.price,
          p.rule_set_id,
          r.discount_2,
          r.discount_3,
          r.discount_4,
          r.discount_5,
          r.discount_6,
          r.discount_7,
          r.discount_14,
          r.discount_21,
          r.discount_28
        FROM los_discount_prices AS p
        INNER JOIN los_discount_rule_sets AS r
          ON p.rule_set_id = r.rule_set_id
        WHERE p.multiunit_id = ?
      `;

        const queryParams: any[] = [parentListingId];

        // Add date filters (unchanged)
        if (startDate && endDate) {
          query += ` AND DATE_FORMAT(p.date, '%Y-%m-%d') BETWEEN ? AND ?`;
          queryParams.push(startDate, endDate);
        } else if (startDate) {
          query += ` AND DATE_FORMAT(p.date, '%Y-%m-%d') >= ?`;
          queryParams.push(startDate);
        } else if (endDate) {
          query += ` AND DATE_FORMAT(p.date, '%Y-%m-%d') <= ?`;
          queryParams.push(endDate);
        }
        const pricingDatas = await this.dataSource.query(query, queryParams);
        const accessToken = await this.guestyService.getDecryptedToken(
          ApiKeyNames.Hostaway,
          listingData.apiKey.hostawayAccessToken,
        );

        const calendarData = await this.hostawayService.getCalendarData(
          accessToken,
          listingId,
          startDate,
          endDate,
        );

        const pmsAccessKeys = await this.directPmsAccessModel
          .findOne({
            pms: listingData.apiKey.name,
            apiKey: (listingData?.apiKey as ApiKeyDocument)?._id,
          })
          .sort({
            createdAt: -1,
          });
        const assignedRules =
          await this.virtualBrowserActionsHostawayService.getExistingRuleToListing(
            {
              email: pmsAccessKeys.email,
              listingId: listingId,
            },
          );
        const dbData = [];
        let ruData = [];

        ruData = calendarData.map((entry) => {
          const dateRangeKey = `${entry.date} to ${entry.date}`;
          const losEntries = [];

          // Add base price for 1 night
          losEntries.push({
            nights: '1',
            price: entry.price.toString(),
          });

          // Find assigned rule for this date
          const assignedRule = assignedRules.result.find(
            (rule) => rule.date === entry.date,
          );

          if (assignedRule && assignedRule.SeasonalRule?.pricingRules) {
            const pricingRules = assignedRule.SeasonalRule.pricingRules;

            pricingRules.forEach((rule) => {
              if (rule.ruleType === 'STAYED_AT_LEAST_X_DAYS') {
                const basePrice = parseFloat(entry.price);
                const discount = rule.priceChange / 100; // Convert percentage to decimal
                const discountedPrice = basePrice * (1 + discount); // Apply discount

                losEntries.push({
                  nights: rule.thresholdOne.toString(),
                  price: discountedPrice.toFixed(2).toString(), // Round to 2 decimals
                });
              }
            });
          }

          return {
            [dateRangeKey]: {
              basePrice: parseFloat(entry.price),
              los: losEntries,
            },
          };
        });

        // Fixed dbData logic that shows base price when discount is 0
        for (let i = 0; i < pricingDatas.length; i++) {
          const entry = pricingDatas[i];
          const dateRangeKey = `${entry.date} to ${entry.date}`;

          const losEntries = [{ nights: '1', price: entry.price.toString() }];

          const discountMap = [
            { nights: 2, field: 'discount_2' },
            { nights: 3, field: 'discount_3' },
            { nights: 4, field: 'discount_4' },
            { nights: 5, field: 'discount_5' },
            { nights: 6, field: 'discount_6' },
            { nights: 7, field: 'discount_7' },
            { nights: 14, field: 'discount_14' },
            { nights: 21, field: 'discount_21' },
            { nights: 28, field: 'discount_28' },
          ];

          discountMap.forEach(({ nights, field }) => {
            const discountPercentage = entry[field];
            const basePrice = parseFloat(entry.price);

            // Calculate price: if discount is 0 or undefined, use base price
            let finalPrice;
            if (discountPercentage && discountPercentage !== 0) {
              finalPrice = basePrice * (1 - discountPercentage / 100);
            } else {
              finalPrice = basePrice; // Use base price when discount is 0 or undefined
            }

            losEntries.push({
              nights: nights.toString(),
              price: finalPrice.toFixed(2).toString(),
            });
          });

          dbData.push({
            [dateRangeKey]: {
              basePrice: parseFloat(entry.price),
              los: losEntries,
            },
          });
        }

        return {
          dbData,
          ruData,
          assignedRules,
        };
      } else {
      }
    } catch (error) {
      throw new BadRequestException(
        `Failed to fetch pricing data: ${error.message}`,
      );
    }
  }

  /**
   * Gets last modified listing info
   * @param listingId The property ID
   * @returns returns last modified time for each pricing table
   */
  async getLastModified(listingId: string) {
    const listing = await this.listingModel.findOne({
      externalListingId: listingId,
    });

    if (!listing) {
      throw new NotFoundException('Listing not found');
    }

    const pricingTableModifications: Record<string, Date | null> = {};

    if (listing.pms === ApiKeyNames.RentalsUnited) {
      // Query all pricing tables for RentalsUnited separately
      const queries = [
        {
          name: 'los_pricing',
          query:
            'SELECT MAX(last_modified) as lastModified FROM los_pricing WHERE multiunit_id = ?',
        },
        {
          name: 'nightly_prices',
          query:
            'SELECT MAX(last_modified) as lastModified FROM nightly_prices WHERE multiunit_id = ?',
        },
        {
          name: 'fspPricingMelted',
          query:
            'SELECT MAX(last_modified) as lastModified FROM fspPricingMelted WHERE multiunit_id = ?',
        },
        {
          name: 'summary',
          query:
            'SELECT MAX(last_modified) as lastModified FROM summary WHERE multiunit_id = ?',
        },
      ];

      for (const tableQuery of queries) {
        try {
          const [result] = await this.dataSource.query(tableQuery.query, [
            listing.externalListingId,
          ]);
          pricingTableModifications[tableQuery.name] =
            result?.lastModified || null;
        } catch (error) {
          console.error(`Error querying ${tableQuery.name}:`, error);
          pricingTableModifications[tableQuery.name] = null;
        }
      }
    } else if (listing.pms === ApiKeyNames.Hostaway) {
      // Query all pricing tables for Hostaway separately
      const queries = [
        {
          name: 'los_discount_prices',
          query:
            'SELECT MAX(last_modified) as lastModified FROM los_discount_prices WHERE multiunit_id = ?',
        },
        {
          name: 'nightly_prices',
          query:
            'SELECT MAX(last_modified) as lastModified FROM nightly_prices WHERE multiunit_id = ?',
        },
        {
          name: 'fspPricingMelted',
          query:
            'SELECT MAX(last_modified) as lastModified FROM fspPricingMelted WHERE multiunit_id = ?',
        },
        {
          name: 'summary',
          query:
            'SELECT MAX(last_modified) as lastModified FROM summary WHERE multiunit_id = ?',
        },
      ];

      for (const tableQuery of queries) {
        try {
          const [result] = await this.dataSource.query(tableQuery.query, [
            listing.externalListingId,
          ]);
          pricingTableModifications[tableQuery.name] =
            result?.lastModified || null;
        } catch (error) {
          console.error(`Error querying ${tableQuery.name}:`, error);
          pricingTableModifications[tableQuery.name] = null;
        }
      }
    }

    // Get the overall minimum for backward compatibility
    const allTimestamps = Object.values(pricingTableModifications).filter(
      (timestamp) => timestamp !== null,
    );
    const lastPriceModifiedAt =
      allTimestamps.length > 0
        ? Math.min(...allTimestamps.map((t) => t.getTime()))
        : null;

    return {
      pricingTableModifications,
      lastPriceModifiedAt: lastPriceModifiedAt
        ? new Date(lastPriceModifiedAt)
        : null,
      lastPriceSyncedAt: listing.priceSyncedAt,
    };
  }

  private async logWebhookEvent(data: {
    pms: string;
    eventType: string;
    accountId?: string;
    reservationId?: string;
    message: string;
    level: number;
    status: LogStatus;
  }) {
    try {
      await this.logModel.create({
        type: LogTypes.WebhookLog,
        level: data.level,
        log: data.message,
        pms: data.pms,
        eventType: data.eventType,
        accountId: data.accountId,
        reservationId: data.reservationId,
        status: data.status,
      });
    } catch (logError) {
      console.error('Failed to log webhook event:', logError);
    }
  }
}

// Define interface for processing cache data
interface ProcessingCacheData {
  email: string;
  startTime: Date;
  status: string;
  pid: number;
  lastUpdate?: Date;
}
