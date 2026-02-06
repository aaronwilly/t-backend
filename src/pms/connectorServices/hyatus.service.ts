import { forwardRef, Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { User } from 'src/users/schemas/user.schema';
import mongoose, { Model } from 'mongoose';
import { ApiKey, ApiKeyNames } from 'src/apikey/schemas/apikey.schema';
import { Listing, ListingDocument } from '../schemas/listing.schema';
import { InjectModel } from '@nestjs/mongoose';
import { getStatusType, GuestyService } from './guesty.service';
import {
  Reservation,
  ReservationDocument,
  ReservationTypeNames,
} from '../schemas/reservation.schema';
import * as moment from 'moment';
import { RentalsUnitedService } from './rentalsUnited.service';
import { Calendar, CalendarDocument } from '../schemas/calendar.schema';
import { MarketService } from 'src/market/market.service';
import { CalendarService } from 'src/calendar/calendar.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { keys } from 'src/configs/keys';

const hyatusConfirmStatuses = ['active'];

@Injectable()
export class HyatusService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<ListingDocument>,
    @InjectModel(Reservation.name, 'listings')
    private reservationModel: Model<ReservationDocument>,
    @InjectModel(Calendar.name, 'listings')
    private calendarModel: Model<CalendarDocument>,
    private rentalsUnitedService: RentalsUnitedService,
    private calendarService: CalendarService,
    @Inject(forwardRef(() => MarketService))
    private marketService: MarketService,
    @Inject(forwardRef(() => GuestyService))
    private guestyService: GuestyService,
    @Inject(forwardRef(() => NotificationsService))
    private notificationsService: NotificationsService,
  ) {}

  /**
   * Retrieves listings from Rentals United using the provided credentials.
   * @param rentalsUnitedOwnerUsername
   * @param rentalsUnitedUsername
   * @param rentalsUnitedPassword
   * @returns the raw XML string from Rentals United
   */
  async getListings({
    owner,
    apiKey,
    rentalsUnitedUsername,
    rentalsUnitedPassword,
    minutesAgo, // Add optional parameter
  }: {
    owner: User | mongoose.Types.ObjectId;
    apiKey: ApiKey | mongoose.Types.ObjectId;
    rentalsUnitedUsername: string;
    rentalsUnitedPassword: string;
    minutesAgo?: number; // New optional parameter
  }) {
    // Modify the base query
    let baseQuery = `SELECT
      ma.*,               
      aa.*,               
      c.*,
      b.*                 
    FROM multiunit_attributes AS ma
    INNER JOIN apartment_attributes AS aa
      ON ma.multiunit_id = aa.multiunit_id
    LEFT JOIN buildings AS b
      ON b.building_name = ma.multi_building
    LEFT JOIN cities AS c
      ON ma.city = c.city`;

    // Add time filter if minutesAgo is provided
    if (minutesAgo !== undefined) {
      baseQuery += ` WHERE aa.last_modified >= DATE_SUB(NOW(), INTERVAL ? MINUTE)`;
    }

    // Execute query with optional parameter
    const allPropertyResult = await this.dataSource.query(
      baseQuery,
      minutesAgo !== undefined ? [minutesAgo] : [],
    );

    // Rest of your existing processing logic remains the same
    const seen = new Set();
    const multiunitProperties = allPropertyResult.filter((property) => {
      if (seen.has(property.multiunit_id)) {
        return false;
      } else {
        seen.add(property.multiunit_id);
        return true;
      }
    });

    // Process properties in parallel
    const dataPromises = multiunitProperties.map(
      async (multiunitPropertyData) => {
        try {
          const fullRentalsUnitedData =
            await this.rentalsUnitedService.getListing({
              rentalsUnitedPassword: rentalsUnitedPassword,
              rentalsUnitedUsername: rentalsUnitedUsername,
              propertyId: multiunitPropertyData.multiunit_id,
            });

          return {
            id: multiunitPropertyData.multiunit_id,
            data: await this.rentalsUnitedService.parseDetailedListingFromXml(
              fullRentalsUnitedData,
            ),
          };
        } catch (error) {
          console.error(
            `Failed to process property ${multiunitPropertyData.multiunit_id}:`,
            error,
          );
          return null;
        }
      },
    );

    // Wait for all promises and build the object
    const results = await Promise.all(dataPromises);
    const multiUnitPropertiesFullData = results.reduce((acc, result) => {
      if (result?.id && result?.data) {
        acc[result.id] = result.data;
      }
      return acc;
    }, {});

    // Simplified getter function using destructuring
    const getRentalsUnitedProperties = (multiunitId) => {
      if (multiUnitPropertiesFullData?.[multiunitId]) {
        return {
          images: multiUnitPropertiesFullData?.[multiunitId]?.images,
          latitude: multiUnitPropertiesFullData?.[multiunitId]?.latitude,
          longitude: multiUnitPropertiesFullData?.[multiunitId]?.longitude,
        };
      }
      return {};
    };

    // Get clusers
    const clusterIds = await this.guestyService.assignClusterIdsToListings({
      listings: allPropertyResult.map((listing) => ({
        lat: getRentalsUnitedProperties(listing?.multiunit_id).latitude,
        lng: getRentalsUnitedProperties(listing?.multiunit_id).longitude,
        _id: listing.multiunit_id,
      })),
      maxDiameter: 1,
      owner: owner,
    });

    // Prepare bulk operations for listings
    const listingBulkOps = [
      ...allPropertyResult.map((listing) => {
        const clusterId = clusterIds.get(listing.multiunit_id);
        console.log('Cluster ID:', clusterId);
        const filter = {
          pms: ApiKeyNames.RentalsUnited,
          externalListingId: listing.internal_name, // Changed from listing._id
          owner: owner,
        };

        // Parse address components
        const addressParts = listing.address?.split(', ') || [];
        const stateZip = addressParts[2]?.split(' ') || [];

        const updateData: Partial<Listing> = {
          owner: owner as User,
          apiKey: apiKey as ApiKey,
          pms: ApiKeyNames.RentalsUnited,
          externalListingId: listing.internal_name, // Changed from listing._id
          name: listing.listing_name,
          description:
            listing.same_day_portal_welcome ||
            listing.pre_stay_portal_welcome ||
            '',
          propertyType: listing.property_type,
          address: {
            street: addressParts[0] || '',
            city: listing.city || addressParts[1] || '',
            state: stateZip[0] || '',
            zipcode: stateZip[1] || '',
            country: listing.country || '',
            countryCode: 'US', // Default to US
          },
          maxGuests: listing.beds, // Assuming beds = max guests

          parentListingId: listing?.multiunit_id,
          typeOfUnit: 'MTL_CHILD',
          ...getRentalsUnitedProperties(listing?.multiunit_id),

          bedrooms: listing.bedrooms,
          beds: listing.beds,
          bathrooms: listing.bathrooms,
          checkInTime: parseInt(listing.checkin_time?.split(':')[0]) || 16,
          checkOutTime: parseInt(listing.checkout_time?.split(':')[0]) || 11,
          minimumNights: listing.default_min_stay,
          nickname: listing.nickname,
          timezone: listing.timezone,
          listedCleaningCost: listing.listed_cleaning_cost,
          externalListingUrls: [
            { source: 'airbnb', url: listing.airbnb_listing_link },
            {
              source: 'booking.com',
              url: `https://www.booking.com/hotel/${listing.booking_com_hotel_id}`,
            },
            {
              source: 'expedia',
              url: `https://www.expedia.com/${listing.expedia_hotel_id}`,
            },
          ].filter((entry) => entry.url),
          createdAt: new Date(listing.apt_launch_date),
          active:
            listing.show_admin_portal === 1 &&
            listing.multi_show_admin_portal === 1,
          isListed:
            listing.show_admin_portal === 1 &&
            listing.multi_show_admin_portal === 1,
          aptEndDate: listing.apt_end_date,
          ...(listing?.apt_launch_date
            ? {
                propertyLaunchDate: new Date(listing?.apt_launch_date),
              }
            : {}),
          ...(clusterId !== undefined ? { clusterId: `${clusterId}` } : {}),

          isDynamicMinStayEnable: listing?.dynamic_min_stay_regulation,
          buildingName: listing.building,
        };

        const updateQuery = {
          $set: updateData,
          $setOnInsert: {
            parentExternalId: listing.internal_name,
          },
        };

        return {
          updateOne: {
            filter,
            update: updateQuery,
            upsert: true,
          },
        };
      }),
      ...multiunitProperties.map((listing) => {
        const filter = {
          pms: ApiKeyNames.RentalsUnited,
          externalListingId: listing.multiunit_id, // Changed from listing._id
          owner: owner,
        };

        // Parse address components
        const addressParts = listing.address?.split(', ') || [];
        const stateZip = addressParts[2]?.split(' ') || [];

        const updateData: Partial<Listing> = {
          owner: owner as User,
          apiKey: apiKey as ApiKey,
          pms: ApiKeyNames.RentalsUnited,
          externalListingId: listing.multiunit_id, // Changed from listing._id
          name: listing.listing_name,
          description:
            listing.same_day_portal_welcome ||
            listing.pre_stay_portal_welcome ||
            '',
          propertyType: listing.property_type,
          address: {
            street: addressParts[0] || '',
            city: listing.city || addressParts[1] || '',
            state: stateZip[0] || '',
            zipcode: stateZip[1] || '',
            country: listing.country || '',
            countryCode: 'US', // Default to US
          },
          maxGuests: listing.beds, // Assuming beds = max guests

          typeOfUnit: 'MTL',
          ...getRentalsUnitedProperties(listing?.multiunit_id),

          bedrooms: listing.bedrooms,
          beds: listing.beds,
          bathrooms: listing.bathrooms,
          checkInTime: parseInt(listing.checkin_time?.split(':')[0]) || 16,
          checkOutTime: parseInt(listing.checkout_time?.split(':')[0]) || 11,
          minimumNights: listing.default_min_stay,
          nickname: listing.nickname,
          timezone: listing.timezone,
          listedCleaningCost: listing.listed_cleaning_cost,
          externalListingUrls: [
            { source: 'airbnb', url: listing.airbnb_listing_link },
            {
              source: 'booking.com',
              url: `https://www.booking.com/hotel/${listing.booking_com_hotel_id}`,
            },
            {
              source: 'expedia',
              url: `https://www.expedia.com/${listing.expedia_hotel_id}`,
            },
          ].filter((entry) => entry.url),
          createdAt: new Date(listing.apt_launch_date),
          active: listing.multi_show_admin_portal === 1,
          isListed: listing.multi_show_admin_portal === 1,
          aptEndDate: listing.apt_end_date,

          isDynamicMinStayEnable: listing?.dynamic_min_stay_regulation,
          buildingName: listing.multi_building,
        };

        const updateQuery = {
          $set: updateData,
          $setOnInsert: {
            parentExternalId: listing.multiunit_id,
            businessHoursMinStay: {
              startHour: 8,
              startMinute: 30,
              endHour: 17,
              endMinute: 30,
              daysOfWeek: [1, 2, 3, 4, 5], // Monday to Friday
              timezone: 'America/New_York',
            },
          },
        };

        return {
          updateOne: {
            filter,
            update: updateQuery,
            upsert: true,
          },
        };
      }),
    ];

    // Execute bulk operations
    if (listingBulkOps.length > 0) {
      await this.listingModel.bulkWrite(listingBulkOps);
    }

    // 1. Get all external IDs from MySQL data
    const currentExternalIds = [
      ...allPropertyResult.map((listing) => listing.internal_name),
      ...multiunitProperties.map((listing) => listing.multiunit_id),
    ];

    // 2. Delete orphaned MongoDB listings (only during full sync)
    if (minutesAgo === undefined) {
      await this.listingModel.deleteMany({
        owner,
        pms: ApiKeyNames.RentalsUnited,
        externalListingId: { $nin: currentExternalIds },
      });
    }

    // Update building information with additional details
    await this.updateBuildingDetails();

    return listingBulkOps.map((e) => e.updateOne.filter.externalListingId);
  }

  /**
   * Update building details with city and address information from listings
   */
  private async updateBuildingDetails() {
    try {
      // Get distinct building names from MongoDB listings
      const buildingNames = await this.marketService.findDistinctBuildingNames(
        'michaelort@hyatus.com',
      );

      // Insert or update building names in MySQL
      for (const buildingName of buildingNames) {
        if (buildingName && buildingName.trim()) {
          try {
            // Check if building already exists in MySQL
            const existingBuilding = await this.dataSource.query(
              'SELECT building_id FROM buildings WHERE building_name = ?',
              [buildingName],
            );

            if (existingBuilding.length === 0) {
              // Insert new building
              await this.dataSource.query(
                `INSERT INTO buildings (
                  building_name, 
                  property_type, 
                  city, 
                  building_address, 
                  nickname, 
                  last_sync_at
                ) VALUES (?, ?, ?, ?, ?, NOW())`,
                [
                  buildingName,
                  'MTL', // Default property type for multi-unit listings
                  null, // City will be updated later if available
                  null, // Building address will be updated later if available
                  buildingName, // Use building name as nickname initially
                ],
              );
              console.log(`Inserted new building: ${buildingName}`);
            } else {
              // Update existing building's last_sync_at
              await this.dataSource.query(
                'UPDATE buildings SET last_sync_at = NOW() WHERE building_name = ?',
                [buildingName],
              );
            }
          } catch (error) {
            console.error(`Error processing building ${buildingName}:`, error);
          }
        }
      }

      // Get buildings that need city/address updates
      const buildingsToUpdate = await this.dataSource.query(
        'SELECT building_id, building_name FROM buildings WHERE city IS NULL OR building_address IS NULL',
      );

      console.log(
        `Found ${buildingsToUpdate.length} buildings that need city/address updates`,
      );

      for (const building of buildingsToUpdate) {
        try {
          // Find a listing with this building name to get city and address
          const listing = await this.listingModel.findOne({
            buildingName: building.building_name,
            typeOfUnit: { $in: ['MTL_CHILD', 'MTL'] },
          });

          if (listing) {
            const updateData: any = {};
            const updateValues: any[] = [];

            if (listing.address?.city && !building.city) {
              updateData.city = listing.address.city;
              updateValues.push(listing.address.city);
            }

            if (listing.address?.street && !building.building_address) {
              updateData.building_address = listing.address.street;
              updateValues.push(listing.address.street);
            }

            if (Object.keys(updateData).length > 0) {
              const setClause = Object.keys(updateData)
                .map((key) => `${key} = ?`)
                .join(', ');

              await this.dataSource.query(
                `UPDATE buildings SET ${setClause}, last_sync_at = NOW() WHERE building_id = ?`,
                [...updateValues, building.building_id],
              );

              console.log(
                `Updated building ${building.building_name} with city: ${listing.address?.city}, address: ${listing.address?.street}`,
              );
            }
          }
        } catch (error) {
          console.error(
            `Error updating building ${building.building_name}:`,
            error,
          );
        }
      }
    } catch (error) {
      console.error('Error updating building details:', error);
    }
  }

  async getHyatusReservations(minutes?: number): Promise<any[]> {
    const query = `
        SELECT 
            pr.*, 
            r.*, 
            u.*
        FROM 
            reservations r 
        LEFT JOIN 
            perm_res pr 
            ON pr.reservation_id = r.reservation_id
        LEFT JOIN 
            users u 
            ON r.user_id = u.user_id
        ${minutes ? 'WHERE r.last_mod >= DATE_SUB(NOW(), INTERVAL ? MINUTE)' : ''}
    `;

    const parameters = minutes ? [minutes] : [];
    return await this.dataSource.query(query, parameters);
  }

  /**
   * Get user data for a specific reservation
   */
  async getUserDataForReservation(reservationId: string): Promise<any> {
    const query = `
      SELECT 
        r.reservation_id,
        r.user_id,
        u.is_friends_family,
        u.user_notes,
        u.id_verified_user,
        u.is_banned,
        u.conversation_summary,
        u.background_check_results
      FROM reservations r
      LEFT JOIN users u ON r.user_id = u.user_id
      WHERE r.reservation_id = ?
      LIMIT 1
    `;

    const result = await this.dataSource.query(query, [reservationId]);
    return result[0] || null;
  }

  /**
   * Synchronize reservations from Hyatus with pagination and retries
   */
  async syncReservationsFromHyatus({
    owner,
    apiKey,
  }: {
    owner: User | mongoose.Types.ObjectId;
    apiKey: ApiKey | mongoose.Types.ObjectId;
  }): Promise<void> {
    const allReservationsResult = await this.getHyatusReservations();

    if (!Array.isArray(allReservationsResult)) {
      // console.log(data);
    } else {
      // Prepare bulk operations for current batch

      // Prepare bulk operations for current batch
      const bulkOps = [];

      for (const reservation of allReservationsResult) {
        // Get listing data first
        const listing = await this.listingModel.findOne({
          externalListingId: reservation.property_id || '',
        });

        const filter = {
          pms: ApiKeyNames.RentalsUnited,
          id: reservation.reservation_id.toString(),
          owner: owner,
        };

        const updateData: Partial<Reservation> = {
          owner: owner as User,
          apiKey: apiKey as ApiKey,
          pms: ApiKeyNames.RentalsUnited,
          id: reservation.reservation_id.toString(),
          ...hyatusDataMapping(reservation),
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
        console.log(`Processed ${bulkOps.length} reservations`);
      }
    }

    // Guesty property_launch_date update
    await this.guestyService.propertyLaunchDateUpdate({
      owner: owner,
      apiKey,
    });

    // Create vacant reservations
    await this.guestyService.createVacantReservationMelted({
      owner: owner as User,
      apiKey: apiKey as ApiKey,
      pms: ApiKeyNames.RentalsUnited,
    });

    // Update all the reservations
    await this.guestyService.updateMeltedReservation({
      owner: owner as User,
      apiKey: apiKey as ApiKey,
      pms: ApiKeyNames.RentalsUnited,
      reservationStatus: {
        $in: hyatusConfirmStatuses,
      },
    });

    // // Update all the block reservations
    // await this.updateMultiCalendarBlocks({
    //   owner: owner as User,
    //   apiKey: apiKey as ApiKey,
    //   accessToken: accessToken,
    // });

    // Update all the block reservations
    await this.guestyService.updateMeltedBlockReservation({
      owner: owner as User,
      apiKey: apiKey as ApiKey,
      pms: ApiKeyNames.RentalsUnited,
      reservationStatus: {
        $in: hyatusConfirmStatuses,
      },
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
      active: true,
      isListed: true,
    });
    for (const listing of listings) {
      try {
        await this.updateCalendarData({
          listingId: listing.externalListingId,
        });
      } catch (error) {
        console.error(
          `Failed to update calendar data for listing ${listing.externalListingId}:`,
          error,
        );
      }
    }

    console.log('All Hyatus reservations processed successfully');
  }

  // Update calendar data
  async updateCalendarData({
    listingId,
    startDate,
    endDate,
    slackNotification = false,
  }: {
    listingId: string;
    startDate?: string;
    endDate?: string;
    slackNotification?: boolean;
  }) {
    // Process each listing
    try {
      let listing = await this.listingModel
        .findOne({
          externalListingId: listingId,
          active: true,
          isListed: true,
        })
        .populate('owner')
        .exec();

      // If the listing is MTL_CHILD, query for the parent listing
      if (listing?.typeOfUnit === 'MTL_CHILD') {
        listing = await this.listingModel
          .findOne({
            externalListingId: listing.parentListingId,
            active: true,
            isListed: true,
          })
          .populate('owner')
          .exec();
      }

      // If no listing found after potential parent lookup, return early
      if (!listing) {
        console.error(
          `No listing found for listingId: ${listing.externalListingId}`,
        );
        return;
      }
      const formattedFromDate = moment()
        .subtract(2, 'days')
        .format('ddd MMM DD YYYY');

      const futureParam = await this.marketService.findPriceParams({
        propertId: listing.externalListingId,
      });

      const unblockParam =
        futureParam.data.find(
          (item) => item.unblock_future_months_start !== undefined,
        )?.unblock_future_months_start?.value || '275';

      const unblockDays = parseInt(unblockParam, 10) || 275;

      // Set default dates if not provided
      const now = new Date();
      const start = startDate ? new Date(startDate) : now;
      const end = endDate
        ? new Date(endDate)
        : new Date(start.getTime() + (730 + unblockDays) * 24 * 60 * 60 * 1000);

      const formattedToDate = moment(
        endDate || listing.aptEndDate || end,
      ).format('ddd MMM DD YYYY');

      const getMultiunitData = await this.marketService.getMultiUnitCalendar(
        listing.owner.email,
        {
          limit: 10,
          page: 1,
          filters: JSON.stringify([
            { id: 'sortByOccupancy', value: -1 },
            { id: 'multiunit', value: [listing.externalListingId] },
            {
              id: 'dateRange',
              value: {
                from: formattedFromDate,
                to: formattedToDate,
              },
            },
            { id: 'active', value: [true] },
            { id: 'isListed', value: [true] },
          ]),
          viewMode: 'monthly',
        },
      );

      if (getMultiunitData?.data && getMultiunitData?.data.length > 0) {
        // Prepare bulk operations
        const bulkOps = [];

        for (const months of getMultiunitData.data) {
          for (const dateData of months?.data) {
            // Parse the date from the API response
            const calendarDate = new Date(dateData.date);

            // Prepare reservations and block reservations
            const reservations = dateData.reservations || [];
            const blockReservations = dateData.blockReservations || [];

            // Create the upsert operation
            const upsertOperation = {
              updateOne: {
                filter: {
                  date: calendarDate,
                  externalListingId: listing.externalListingId,
                },
                update: {
                  $set: {
                    owner: listing.owner,
                    apiKey: listing.apiKey, // Assuming apiKey is available in listing
                    reservations: reservations,
                    manualBlockReservations: blockReservations,
                    totalCapacity: dateData.total || 0,
                    totalAvailable: dateData.vacant || 0,
                    isBlocked: (dateData.vacant || 0) === 0,
                    minStayBusinessHour:
                      listing.isDynamicMinStayEnable ||
                      listing.minimumNights ||
                      2,
                  },
                  $setOnInsert: {
                    minStay: dateData.minStay || listing.minimumNights || 1, // Only set on insert
                  },
                },
                upsert: true,
              },
            };

            bulkOps.push(upsertOperation);
          }
        }

        // Execute bulk operations if there are any
        if (bulkOps.length > 0) {
          const result = await this.calendarModel.bulkWrite(bulkOps, {
            ordered: false, // Continue processing even if some operations fail
          });

          console.log(
            `Calendar update completed for listing ${listing.externalListingId}:`,
            {
              matchedCount: result.matchedCount,
              modifiedCount: result.modifiedCount,
              upsertedCount: result.upsertedCount,
            },
          );
        }
      }

      // ---- Sync calendar ----
      // Get today's date in UTC
      await this.calendarService.syncCalendar({
        externalListingId: listing.externalListingId,
      });

      // removed verify calendar for dev environment
      await this.calendarService.verifyCalendar(
        listing?.externalListingId,
        undefined,
        undefined,
        true,
        slackNotification,
      );
    } catch (error) {
      console.error(
        `Failed to update calendar data for listing ${listingId}:`,
        error,
      );
    }
  }

  /**
   * Endpoint 1: Get price directly from fspPricingMelted table
   * @param propertyId The property ID to search for
   * @param startDate The start date of the stay
   * @param los Length of stay
   * @returns The price for the specified stay
   */
  async getFspMelted({
    propertyId,
    startDate,
    los,
  }: {
    propertyId: string;
    startDate: Date | string;
    los: number;
  }): Promise<{
    price: number;
    reconstructedPrice: number;
    resolvedPrice: number;
  } | null> {
    try {
      const query = `
      SELECT 
        price,
        reconstructed_price,
        resolved_price,
        total_cost,
        unedited_cost
      FROM fspPricingMelted
      WHERE property_id = ?
        AND DATE(start_date) = DATE(?)
        AND los = ?
      LIMIT 1
    `;

      const result = await this.dataSource.query(query, [
        propertyId,
        startDate,
        los,
      ]);

      if (result.length === 0) {
        return null;
      }

      return {
        price: result[0].price,
        reconstructedPrice: result[0].reconstructed_price,
        resolvedPrice: result[0].resolved_price,
      };
    } catch (error) {
      console.error('Error fetching FSP melted price:', error);
      throw error;
    }
  }

  private addExactDays(date: Date, days: number): Date {
    // Convert to timestamp, add exact milliseconds for days
    const timestamp = date.getTime();
    const daysInMs = days * 24 * 60 * 60 * 1000;
    return new Date(timestamp + daysInMs);
  }

  /**
   * Endpoint 2: Get total price by summing nightly prices
   * @param propertyId The property ID to search for (maps to multiunit_id in nightly_prices)
   * @param startDate The start date of the stay
   * @param los Length of stay
   * @returns The sum of nightly prices for the date range
   */
  async getTotalFspMelted({
    propertyId,
    startDate,
    los,
  }: {
    propertyId: string;
    startDate: Date | string;
    los: number;
  }): Promise<{
    totalPrice: number;
    nightlyPrices: Array<{ date: string; price: number }>;
  } | null> {
    try {
      // Calculate end date (exclusive)
      const startDateObj = new Date(startDate);
      const endDateObj = this.addExactDays(new Date(startDate), los);
      console.log(endDateObj);

      // Format dates for MySQL
      const formattedStartDate = startDateObj.toISOString().split('T')[0];
      const formattedEndDate = endDateObj.toISOString().split('T')[0];

      // Query to get sum of nightly prices - USING multiunit_id NOT property_id
      const sumQuery = `
      SELECT 
        SUM(price) as total_price,
        COUNT(*) as nights_found
      FROM nightly_prices
      WHERE multiunit_id = ?
        AND date >= ?
        AND date < ?
    `;

      const sumResult = await this.dataSource.query(sumQuery, [
        propertyId,
        formattedStartDate,
        formattedEndDate,
      ]);

      // Verify we found prices for all nights
      if (sumResult[0].nights_found !== los) {
        console.warn(
          `Expected ${los} nights but found ${sumResult[0].nights_found} for property ${propertyId}`,
        );
      }

      // Query to get individual nightly prices - USING multiunit_id NOT property_id
      const detailQuery = `
      SELECT 
        DATE_FORMAT(date, '%Y-%m-%d') as date,
        price,
        base,
        base_custom,
        seasonality,
        dow,
        vacancy,
        event,
        monthly_discount,
        monthly_price
      FROM nightly_prices
      WHERE multiunit_id = ?
        AND date >= ?
        AND date < ?
      ORDER BY date
    `;

      const detailResult = await this.dataSource.query(detailQuery, [
        propertyId,
        formattedStartDate,
        formattedEndDate,
      ]);

      if (detailResult.length === 0) {
        return null;
      }

      return {
        totalPrice: sumResult[0].total_price || 0,
        nightlyPrices: detailResult.map((row) => ({
          date: row.date,
          price: row.price,
        })),
      };
    } catch (error) {
      console.error('Error fetching total FSP melted price:', error);
      throw error;
    }
  }

  async reconcileReservations({
    userId,
    apiKey,
    sendSlackNotification = true,
  }: {
    userId?: User | mongoose.Types.ObjectId;
    apiKey?: ApiKey | mongoose.Types.ObjectId;
    sendSlackNotification?: boolean;
  }): Promise<{ result: any; hasErrors: boolean }> {
    const identifier = userId ? `User ${userId}` : `API Key ${apiKey}`;

    try {
      // First attempt at reconciliation
      const result = await this.performReconciliation({
        userId,
        apiKey,
      });

      // Check if there are any errors/discrepancies
      const hasErrors =
        result.discrepancies.length > 0 ||
        result.missingInMongo.length > 0 ||
        result.missingInHyatus.length > 0;

      if (hasErrors) {
        console.log(
          `Reconciliation errors found for ${identifier}. Attempting resync...`,
        );

        // Perform resync
        // this.syncReservationsFromHyatus({
        //   owner: userId,
        //   apiKey,
        // });

        return { result, hasErrors: true };
      } else {
        // No errors on first attempt, send success notification if needed
        // if (sendSlackNotification) {
        //   const successMessage = {
        //     Status: '✅ FULLY IN SYNC',
        //     'Reservations Checked': result.hyatusReservationCount,
        //     Message: `All reservations match for ${identifier}`,
        //   };

        //   await this.notificationsService.sendTableMessage(
        //     'sync-verify-notifications',
        //     [successMessage],
        //     `[${keys.environment === 'development' ? 'DEV' : 'PROD'}] Reservation Sync Success | ${identifier}`,
        //   );
        // }

        return { result, hasErrors: false };
      }
    } catch (error) {
      console.error(`Error during reconciliation for ${identifier}:`, error);
      throw error;
    }
  }

  private async performReconciliation({
    userId,
    apiKey,
  }: {
    userId?: User | mongoose.Types.ObjectId;
    apiKey?: ApiKey | mongoose.Types.ObjectId;
  }) {
    // 1. Get user's Rentals United listings
    const userListings = await this.listingModel
      .find({
        ...(userId ? { owner: userId } : { apiKey }),
        pms: ApiKeyNames.RentalsUnited,
        active: true,
        isListed: true,
      })
      .select('externalListingId')
      .lean();

    if (userListings.length === 0) {
      return {
        comparedCount: 0,
        discrepancies: [],
        missingInMongo: [],
        missingInHyatus: [],
        message: 'No active Rentals United listings found for user',
      };
    }

    const propertyIds = userListings.map((l) => l.externalListingId);

    // 2. Get Hyatus reservations from PostgreSQL
    const placeholders = propertyIds.map(() => '?').join(',');
    const query = `
      SELECT
        r.reservation_id,
        r.reservation_status AS status,
        r.date_from AS start_date,
        r.date_to_for_melted AS end_date,
        r.property_id
      FROM reservations r
      WHERE 
        r.date_to_for_melted >= CURRENT_DATE
        AND r.reservation_status NOT IN ('Cancelled', 'Deleted', 'inquiry', 'request')
        AND r.property_id IN (${placeholders})
    `;

    const hyatusReservations = await this.dataSource.query(query, propertyIds);

    // 3. Get MongoDB reservations
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const mongoReservations = await this.reservationModel
      .find({
        reservationStatus: 'active',
        pms: ApiKeyNames.RentalsUnited,
        reservationId: {
          $in: hyatusReservations.map((r) => r.reservation_id.toString()),
        },
      })
      .select(
        'id reservationStatus pmsReservationStatus checkInDate checkOutDate externalListingId propertyId',
      )
      .lean();

    // 4. Compare reservations
    const hyatusMap = new Map();
    const mongoMap = new Map();
    const discrepancies = [];
    const missingInMongo = [];
    const missingInHyatus = [];

    // Create Hyatus lookup map
    hyatusReservations.forEach((r) => {
      const id = r.reservation_id.toString();
      hyatusMap.set(id, {
        status: r.status,
        start: new Date(r.start_date),
        end: new Date(r.end_date),
        propertyId: r.property_id,
      });
    });

    // Create MongoDB lookup map
    mongoReservations.forEach((r) => {
      mongoMap.set(r.id, {
        status: r.pmsReservationStatus,
        start: new Date(r.checkInDate),
        end: new Date(r.checkOutDate),
        propertyId: r.propertyId,
      });
    });

    // Check for mismatches and missing reservations
    for (const [id, hyatusData] of hyatusMap) {
      const mongoData = mongoMap.get(id);

      if (!mongoData) {
        missingInMongo.push(id);
        continue;
      }

      const mismatches = [];

      // Compare status
      if (hyatusData.status !== mongoData.status) {
        mismatches.push(`status: ${hyatusData.status} vs ${mongoData.status}`);
      }

      // Compare dates (date-only comparison)
      const formatDate = (date: Date) => moment(date).format('YYYY-MM-DD');

      if (formatDate(hyatusData.start) !== formatDate(mongoData.start)) {
        mismatches.push(
          `start: ${formatDate(hyatusData.start)} vs ${formatDate(mongoData.start)}`,
        );
      }

      if (formatDate(hyatusData.end) !== formatDate(mongoData.end)) {
        mismatches.push(
          `end: ${formatDate(hyatusData.end)} vs ${formatDate(mongoData.end)}`,
        );
      }

      // Compare property IDs
      if (hyatusData.propertyId !== mongoData.propertyId) {
        mismatches.push(
          `property: ${hyatusData.propertyId} vs ${mongoData.propertyId}`,
        );
      }

      if (mismatches.length > 0) {
        discrepancies.push({
          reservationId: id,
          mismatches,
          hyatusData,
          mongoData,
        });
      }
    }

    // Find reservations missing in Hyatus
    for (const [id] of mongoMap) {
      if (!hyatusMap.has(id)) {
        missingInHyatus.push(id);
      }
    }

    return {
      comparedCount: hyatusReservations.length,
      discrepancies,
      missingInMongo,
      missingInHyatus,
      hyatusReservationCount: hyatusReservations.length,
      mongoReservationCount: mongoReservations.length,
      mongoReservations,
      hyatusReservations,
    };
  }

  private async sendReservationDiscrepancySlack(
    identifier: string,
    listings: any[],
    discrepancies: any[],
    missingInMongo: string[],
    missingInHyatus: string[],
    totalReservations: number,
  ) {
    try {
      // 1. Send summary table
      const summary = {
        'Listings Checked': listings.length,
        'Total Reservations': totalReservations,
        Discrepancies: discrepancies.length,
        'Missing in MongoDB': missingInMongo.length,
        'Missing in Hyatus': missingInHyatus.length,
        Status: '❌ OUT OF SYNC',
      };

      await this.notificationsService.sendTableMessage(
        'sync-verify-notifications',
        [summary],
        `Reservation Sync Issues | ${identifier}`,
      );

      // 2. Send detailed discrepancies
      if (discrepancies.length > 0) {
        const tableData = discrepancies.map((d) => ({
          'Reservation ID': d.reservationId,
          'Mismatched Fields': d.mismatches.join('\n'),
          'Hyatus Property': d.hyatusData.propertyId,
          'Mongo Property': d.mongoData.propertyId,
          'Hyatus Dates': `${d.hyatusData.start.toISOString().split('T')[0]} → ${d.hyatusData.end.toISOString().split('T')[0]}`,
          'Mongo Dates': `${d.mongoData.start.toISOString().split('T')[0]} → ${d.mongoData.end.toISOString().split('T')[0]}`,
          'Hyatus Status': d.hyatusData.status,
          'Mongo Status': d.mongoData.status,
        }));

        await this.notificationsService.sendTableMessage(
          'sync-verify-notifications',
          tableData,
          `❌ Reservation Discrepancies | ${identifier}`,
        );
      }

      // 3. Send missing reservations
      if (missingInMongo.length > 0) {
        const tableData = missingInMongo.map((id) => ({
          'Reservation ID': id,
          'Missing System': 'MongoDB',
          Status: '⚠️ NOT FOUND',
        }));

        await this.notificationsService.sendTableMessage(
          'sync-verify-notifications',
          tableData,
          `⚠️ Missing in MongoDB | ${identifier}`,
        );
      }

      if (missingInHyatus.length > 0) {
        const tableData = missingInHyatus.map((id) => ({
          'Reservation ID': id,
          'Missing System': 'Hyatus',
          Status: '⚠️ NOT FOUND',
        }));

        await this.notificationsService.sendTableMessage(
          'sync-verify-notifications',
          tableData,
          `⚠️ Missing in Hyatus | ${identifier}`,
        );
      }
    } catch (e) {
      console.error('Slack notification failed:', e);
    }
  }
}

// Mapping function outside class
export const hyatusDataMapping = (
  hyatusReservation: any, // Combined result from joined tables
): Partial<Reservation> => {
  const pr = hyatusReservation || {};
  const r = hyatusReservation || {};
  const u = hyatusReservation || {}; // User data from the JOIN

  // Calculate derived values
  const nightsCount = r.length_of_stay || 0;
  const nightlyRate = r.nightly_rate_with_fee || 0;

  const isBlock = r.reservation_status === 'Block';

  const afterFees = r.gpt_price_rate || 0;
  const afterFeesNightly = nightsCount > 0 ? afterFees / nightsCount : 0;

  const bankPriceNightly = nightsCount > 0 ? r.bank_price / nightsCount : 0;
  const bankPrice = r.bank_price || 0;

  return {
    reservationId: pr.reservation_id,
    propertyId: r.property_id,
    lastModified: pr.last_modified_perm_cols
      ? new Date(pr.last_modified_perm_cols)
      : r.last_modified_res_cols
        ? new Date(r.last_modified_res_cols)
        : new Date(),
    checkInDate: r.date_from ? new Date(r.date_from) : null,
    checkOutDate: r.date_to_for_melted
      ? new Date(r.date_to_for_melted)
      : r.date_to
        ? new Date(r.date_to)
        : null,
    numberOfGuests: parseInt(r.number_of_guests) || 0,
    priceClient: r.chargeable_price || 0,
    chargeablePrice: r.chargeable_price || 0,
    afterFees: afterFees || 0,
    guestFirstName: r.name || '',
    guestLastName: r.sur_name || '',
    guestEmail: r.guest_email || r.email || '',
    guestPhone: r.phone || '',
    guestAddress: r.guest_address || '',
    guestZipCode: r.zip_code || '',
    guestCountry: r.country || '',
    comments: r.comments || '',
    channel: r.channel_name || 'hyatus',
    cleaningFeePublic: r.cleaning_fee || 0,
    cleaningFeeInternal: r.internal_cleaning_cost_res || 0,
    lengthOfStay: nightsCount,
    afterFeesNightly: afterFeesNightly || 0,
    nightlyRate,

    reservationStatus: isBlock
      ? 'active'
      : getStatusType(r.reservation_status, hyatusConfirmStatuses),
    attributeType: isBlock
      ? ReservationTypeNames.block
      : ReservationTypeNames.reservation,

    pmsReservationStatus: r.reservation_status || 'pending',

    channelReservationId: r.channel_res_id || '',
    ownerPayout: r.owner_payout || 0,
    localTax: r.local_tax || 0,
    channelFee: r.channel_fee || 0,
    cancellationFee: r.cancellation_fee || 0,
    reservationCreatedAt: r.date_inquiry_created
      ? new Date(r.date_inquiry_created)
      : pr.date_created
        ? new Date(pr.date_created)
        : new Date(), // Fallback to perm_res creation date
    subtype: r.subtype || '',

    // New fields mapping
    isOverbooked: Boolean(r.is_overbooking) || false,
    isFriendsFamily: Boolean(u.is_friends_family) || false,
    dateToForMelted: r.date_to_for_melted
      ? new Date(r.date_to_for_melted)
      : null,

    bankPrice: bankPrice,
    bankPriceNightly: bankPriceNightly,
  };
};
