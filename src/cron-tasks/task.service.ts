import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Model } from 'mongoose';
import {
  ApiKey,
  ApiKeyDocument,
  ApiKeyNames,
} from 'src/apikey/schemas/apikey.schema';
import { CalendarService } from 'src/calendar/calendar.service';
import { keys } from 'src/configs/keys';
import { CustomHyatusService } from 'src/custom-hyatus/custom-hyatus.service';
// import { keys } from 'src/configs/keys';
import { MarketService } from 'src/market/market.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { GuestyService } from 'src/pms/connectorServices/guesty.service';
import { HostawayService } from 'src/pms/connectorServices/hostaway.service';
import {
  hyatusDataMapping,
  HyatusService,
} from 'src/pms/connectorServices/hyatus.service';
import { PmsService } from 'src/pms/pms.service';
import { Listing, ListingDocument } from 'src/pms/schemas/listing.schema';
import { ReservationMelted } from 'src/pms/schemas/reservation-melted.schema';
import {
  Reservation,
  ReservationDocument,
  ReservationTypeNames,
} from 'src/pms/schemas/reservation.schema';
import { User } from 'src/users/schemas/user.schema';
import { TasksService } from 'src/tasks/tasks.service';
import { CleaningTasksAiChatService } from 'src/zendesk-cities/cleaning-tasks-ai-chat.service';
import { KeycafeAutomationService } from 'src/zendesk-keycafe/zendesk-keycafe-automation.service';
import { CleaningAssignmentsService } from 'src/cleaning-assignments/cleaning-assignments.service';
import { UsersService } from 'src/users/users.service';
import { EmbeddingsService } from 'src/embeddings/embeddings.service';
import { ZendeskContactsService } from 'src/zendesk-contacts/zendesk-contacts.service';

@Injectable()
export class CronTaskService {
  constructor(
    @InjectModel(Reservation.name, 'listings')
    private reservationModel: Model<ReservationDocument>,
    @InjectModel(ApiKey.name, 'listings')
    private apiKeyModel: Model<ApiKeyDocument>,
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<ListingDocument>,
    private guestyService: GuestyService,
    private hostawayService: HostawayService,
    private hyatusService: HyatusService,
    private notificationService: NotificationsService,
    private pmsService: PmsService,
    private customHyatusService: CustomHyatusService,
    private marketService: MarketService,
    private calendarService: CalendarService,
    @InjectModel(ReservationMelted.name, 'listings')
    private reservationMeltedModel: Model<ReservationMelted>,
    private tasksService: TasksService,
    private cleaningTasksAiChatService: CleaningTasksAiChatService,
    private usersService: UsersService,
    private keycafeAutomationService: KeycafeAutomationService,
    private cleaningAssignmentsService: CleaningAssignmentsService,
    private embeddingsService: EmbeddingsService,
    private zendeskContactsService: ZendeskContactsService,
  ) {}

  private readonly logger = new Logger(CronTaskService.name);

  private async processReservation(apiKey: ApiKeyDocument, reservation: any) {
    try {
      // First, check if reservation already exists to detect property changes
      const existingReservation = await this.reservationModel.findOne({
        owner: apiKey.owner as User,
        apiKey: apiKey as ApiKey,
        pms: ApiKeyNames.RentalsUnited,
        id: reservation.reservation_id.toString(),
      });

      const isFirstInsert = !existingReservation;

      // Get listing data first to determine priceSyncOn value
      const listing = await this.listingModel.findOne({
        externalListingId: reservation.property_id || '',
      });

      const priceSyncEnabled = listing?.enablePriceSync || false;
      const isGuestyListing = listing?.pms === 'guesty';

      // If already exists, we need to handle remove melted records for the old date range
      if (existingReservation) {
        // Find all melted records for the old date range
        const oldDateMeltedRecords = await this.reservationMeltedModel.find({
          $or: [
            { reservation: existingReservation._id },
            { manualBlockReservation: existingReservation._id },
          ],
        });

        // Also handle case where date range might extend beyond new dates
        // This ensures any dates that are no longer part of the reservation become vacant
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

      // Upsert the reservation
      const updatedData = await this.reservationModel.findOneAndUpdate(
        {
          owner: apiKey.owner as User,
          apiKey: apiKey as ApiKey,
          pms: ApiKeyNames.RentalsUnited,
          id: reservation.reservation_id.toString(),
        },
        {
          $set: {
            ...hyatusDataMapping(reservation),
          },
          $setOnInsert: {
            priceSyncOn: priceSyncEnabled,
          },
        },
        { upsert: true, new: true },
      );

      // Send Slack notification if this is first insert, PMS is Guesty, and priceSync is enabled
      if (isFirstInsert && isGuestyListing && priceSyncEnabled) {
        await this.notificationService.sendMessageToChannel(
          `New KFE reservation created for Guesty listing: ${listing?.name} (${listing?.externalListingId})`,
          'slack-notification-test',
        );
      }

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

      // Handle inactive reservations
      if (updatedData.reservationStatus !== 'active') {
        const meltedData = await this.reservationMeltedModel.find({
          $or: [
            { reservation: updatedData },
            { manualBlockReservation: updatedData },
          ],
        });
        for (const melted of meltedData) {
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
      } else {
        // Handle active reservations
        if (needsRemelt && existingReservation) {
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
          if (updatedData?.attributeType === ReservationTypeNames.reservation) {
            // Step: Sync melted reservation
            await this.guestyService.updateMeltedReservation({
              owner: apiKey.owner as User,
              apiKey: apiKey._id,
              pms: ApiKeyNames.RentalsUnited,
              reservationStatus: { $in: ['active'] },
              customReservations: [updatedData],
            });
          } else {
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

      await this.hyatusService.updateCalendarData({
        listingId: listing.externalListingId,
        slackNotification: false,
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
      console.error('Error processing reservation:', error);
      // Consider using this.logger.error for better logging
    }
  }

  @Cron(
    // keys.environment === 'development'
    //   ? CronExpression.EVERY_10_SECONDS
    //   :
    CronExpression.EVERY_6_HOURS,
  )
  async handleListingPriceSyncCron() {
    this.logger.debug(`Price last modified notification sync cron`);
    const allApiKeys = await this.apiKeyModel.find({}).populate('owner');

    for (const apiKey of allApiKeys) {
      const allListings = await this.listingModel.find({
        enablePriceSync: true,
        apiKey,
      });
      const syncListings = allListings.map(async (e) => {
        const lastModified = await this.pmsService.getLastModified(
          e.externalListingId,
        );
        return {
          id: e.externalListingId,
          lastModified,
        };
      });

      const resolvedListings = await Promise.all(syncListings);

      // Check different time thresholds
      await this.checkPriceSyncThresholds(resolvedListings, apiKey, 24, true); // 24hr with auto-trigger
      await this.checkPriceSyncThresholds(resolvedListings, apiKey, 48, false); // 48hr notification only
      await this.checkPriceSyncThresholds(resolvedListings, apiKey, 72, false); // 72hr notification only
    }
  }

  private async checkPriceSyncThresholds(
    listings: Array<{ id: string; lastModified: any }>,
    apiKey: any,
    hoursThreshold: number,
    autoTrigger: boolean,
  ) {
    const thresholdTime = new Date(
      Date.now() - hoursThreshold * 60 * 60 * 1000,
    );
    const filteredListings = listings.filter((listing) => {
      const lastModifiedAt = listing.lastModified.lastPriceModifiedAt;
      if (!lastModifiedAt) return false;
      return new Date(lastModifiedAt) < thresholdTime;
    });

    if (filteredListings.length === 0) return;

    const listingIds = filteredListings
      .map(
        (listing) =>
          `<${keys.frontendUrl}/dashboard/l/${listing.id}/price-breakdown|${listing.id}>`,
      )
      .join(', ');

    const timeLabel =
      hoursThreshold === 24
        ? '24 hours'
        : hoursThreshold === 48
          ? '48 hours'
          : '72 hours';

    const blocks: any[] = [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*${apiKey.owner.email}*\n${filteredListings.length} listings haven't had price updates in over ${timeLabel}:\n${listingIds}`,
        },
      },
    ];

    // Add trigger button only for 24hr threshold
    if (autoTrigger) {
      blocks.push({
        type: 'actions',
        elements: [
          {
            type: 'button',
            text: {
              type: 'plain_text',
              text: 'Trigger Pricing Now',
              emoji: true,
            },
            action_id: 'trigger_pricing_confirm',
            style: 'primary',
            value: JSON.stringify({
              listingIds: filteredListings.map((l) => l.id),
              email: apiKey.owner.email,
            }),
          },
        ],
      });
    }

    await this.notificationService.postToSlack(
      `[${apiKey.owner.email}] Listings modified longer than ${timeLabel} ago (${filteredListings.length}): ${listingIds}`,
      { blocks },
    );

    // Auto trigger pricing only for 24hr threshold
    if (autoTrigger) {
      // Queue pricing trigger jobs with 30-minute delays instead of direct call
      const listingIdsArray = filteredListings.map((l) => l.id);
      await this.notificationService.queuePricingTriggerJobs(listingIdsArray);
      await this.notificationService.postToSlack(
        `:hourglass: Price update queued for ${listingIdsArray.length} listings: ${listingIds}.`,
      );
    }
  }

  @Cron(CronExpression.EVERY_30_MINUTES)
  async handleReservationSync30Cron() {
    // If not production, skip
    if (keys.environment != 'production') return;
    // Sync hyatus reservations
    const hyatusApiKeys = await this.apiKeyModel.find({
      rentalsUnitedUsername: 'michaelort@ortpropertygroup.com',
    });

    for (const apiKey of hyatusApiKeys) {
      try {
        const allReservations =
          await this.hyatusService.getHyatusReservations(60);
        for (const reservation of allReservations) {
          await this.processReservation(apiKey, reservation);
        }

        // Check if all reservations are synced if not will resync but skip verifyCalendar
        // const reconciliationResult =
        await this.hyatusService.reconcileReservations({
          apiKey: apiKey._id,
          userId: apiKey.owner,
        });

        // Add sleep for 5 minutes here
        await new Promise((resolve) => setTimeout(resolve, 5 * 60 * 1000));

        // Skip verifyCalendar if reconciliation has errors
        // if (!reconciliationResult.hasErrors) {
        const listings = await this.listingModel
          .find({
            apiKey: apiKey._id,
            typeOfUnit: { $in: ['MTL', 'SINGLE'] },
            active: true,
            isListed: true,
          })
          .select('externalListingId');

        for (const listing of listings) {
          // removed verify calendar for dev environment
          await this.calendarService.verifyCalendar(
            listing.externalListingId,
            null,
            null,
            true,
          );
        }
        // } else {
        //   console.log('Skipping verifyCalendar due to reconciliation errors');
        // }
      } catch (err) {
        console.error('Error processing API key:', err);
      }
    }

    // // Sync hostaway reservations
    // const hostawayApiKeys = await this.apiKeyModel.find({
    //   name: ApiKeyNames.Hostaway,
    // });
    // hostawayApiKeys.forEach(async (apiKey) => {
    //   try {
    //     await this.hostawayService.syncReservationsFromHostaway({
    //       accessToken: apiKey.hostawayAccessToken,
    //       owner: apiKey.owner,
    //       apiKey: apiKey?._id,
    //       minutesAgo: 30,
    //     });
    //   } catch (err) {}
    // });

    // // Sync guesty reservations
    // const guestyApiKeys = await this.apiKeyModel.find({
    //   name: ApiKeyNames.Guesty,
    // });
    // guestyApiKeys.forEach(async (apiKey) => {
    //   try {
    //     await this.guestyService.syncReservationsFromGuesty({
    //       accessToken: apiKey.guestyApiToken,
    //       owner: apiKey.owner,
    //       apiKey: apiKey?._id,
    //       minutesAgo: 30,
    //     });
    //   } catch (err) {}
    // });
    this.logger.debug(`Reservation sync called every EVERY_30_MINUTES`);
  }

  @Cron(CronExpression.EVERY_DAY_AT_10PM)
  async handleListingSync24Cron() {
    const hyatusApiKeys = await this.apiKeyModel.find({
      rentalsUnitedUsername: 'michaelort@ortpropertygroup.com',
    });
    // const hostawayApiKeys = await this.apiKeyModel.find({
    //   name: ApiKeyNames.Hostaway,
    // });
    // const guestyApiKeys = await this.apiKeyModel.find({
    //   name: ApiKeyNames.Guesty,
    // });
    // Sync hyatus listings
    hyatusApiKeys.forEach(async (apiKey) => {
      try {
        const decryptedToken = await this.guestyService.getDecryptedToken(
          ApiKeyNames.RentalsUnited,
          apiKey.rentalsUnitedPassword,
        );
        await this.hyatusService.getListings({
          apiKey: apiKey?._id,
          owner: apiKey?.owner,
          rentalsUnitedPassword: decryptedToken,
          rentalsUnitedUsername: apiKey.rentalsUnitedUsername,
        });
      } catch (err) {}
    });

    // Sync hyatus reservations
    // for (const apiKey of hyatusApiKeys) {
    //   try {
    //     const allReservations =
    //       await this.hyatusService.getHyatusReservations(2880);
    //     for (const reservation of allReservations) {
    //       await this.processReservation(apiKey, reservation);
    //     }
    //   } catch (err) {
    //     console.error('Error processing API key:', err);
    //   }
    // }

    // for (const apiKey of hostawayApiKeys) {
    //   const decryptedToken = await this.guestyService.getDecryptedToken(
    //     ApiKeyNames.Hostaway,
    //     apiKey.hostawayAccessToken,
    //   );
    //   try {
    //     await this.hostawayService.syncListingsFromHostaway({
    //       accessToken: decryptedToken,
    //       owner: apiKey.owner,
    //       apiKey: apiKey._id,
    //       minutesAgo: 2880,
    //     });
    //   } catch (err) {
    //     console.error('Error syncing Hostaway listings:', err);
    //   }
    // }

    // Sync guesty listings
    // for (const apiKey of guestyApiKeys) {
    //   const decryptedToken = await this.guestyService.getDecryptedToken(
    //     apiKey.name,
    //   );
    //   try {
    //     await this.guestyService.syncListingsFromGuesty({
    //       accessToken: decryptedToken,
    //       owner: apiKey.owner,
    //       apiKey: apiKey?._id,
    //       minutesAgo: 2880,
    //     });
    //   } catch (err) {
    //     console.error('Error syncing Guesty listings:', err);
    //   }
    // }
    this.logger.debug(`Listing sync called every EVERY_DAY_AT_10PM`);
  }

  @Cron(CronExpression.EVERY_DAY_AT_NOON)
  async refreshTokensAndPriceVerify() {
    try {
      await this.guestyService.refreshTokenForApiKey('guesty');
    } catch (error) {
      console.error('Error in token refresh cron:', error);
    }

    const listings = await this.pmsService.findListings(
      'michaelort@hyatus.com',
      {
        limit: Number.MAX_SAFE_INTEGER,
        fields: 'externalListingId name',
        filters: JSON.stringify([
          { id: 'active', value: [true] },
          { id: 'isListed', value: [true] },
          { id: 'hideDuplicate', value: true },
          { id: 'typeOfUnit', value: ['SINGLE', 'MTL'] },
        ]),
      },
    );
    await this.marketService.verifyPricing({
      listings: listings?.data.map((e) => ({
        name: e.name,
        id: e.externalListingId,
      })),
      title: 'Cron',
    });
    try {
    } catch (error) {
      console.error('Error in token refresh cron:', error);
    }
  }

  // This cron will fetch active listings and update their future blocks
  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async updateStaleEmbeddingsCron() {
    this.logger.log('🔄 Starting daily stale embeddings update...');
    try {
      // This will run the optimized update-stale process
      const result = await this.embeddingsService.updateStaleEmbeddings();
      this.logger.log(
        `✅ Embeddings update completed: ${result.updated} updated, ${result.errors} errors, ${result.skipped} skipped`,
      );
    } catch (error) {
      this.logger.error('❌ Error in embeddings update cron:', error);
    }
  }

  // Check for abnormal $5000 pricing on 30-day LOS by comparing RU API vs DB every 30 minutes
  @Cron('*/30 * * * *')
  async checkAbnormalPricingCron(errorThreshold: number = 80) {
    this.logger.log(
      `🔍 Starting abnormal pricing check - RU vs DB comparison (30-day LOS @ $5000, threshold: ${errorThreshold}%)...`,
    );
    try {
      const listings = await this.pmsService.findListings(
        'michaelort@hyatus.com',
        {
          limit: Number.MAX_SAFE_INTEGER,
          fields: 'externalListingId name',
          filters: JSON.stringify([
            { id: 'active', value: [true] },
            { id: 'isListed', value: [true] },
            { id: 'hideDuplicate', value: true },
            { id: 'typeOfUnit', value: ['SINGLE', 'MTL'] },
          ]),
        },
      );

      const result = await this.marketService.checkAbnormalPricing({
        listings: listings?.data.map((e) => ({
          name: e.name,
          id: e.externalListingId,
        })),
        errorThreshold,
      });
      console.log(JSON.stringify(result, null, 2));

      if (result.status === 'abnormal_pricing_detected') {
        this.logger.warn(
          `⚠️ Found ${result.data.length} listing(s) with RU/DB pricing mismatch (RU=$5000)`,
        );
      } else {
        this.logger.log(
          '✅ No abnormal pricing detected - RU and DB are in sync',
        );
      }
    } catch (error) {
      this.logger.error('❌ Error in abnormal pricing check cron:', error);
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_NOON)
  async updateFutureBlocksAndCleanerCheckCron() {
    try {
      const listings = await this.pmsService.findListings(
        'michaelort@hyatus.com',
        {
          limit: Number.MAX_SAFE_INTEGER,
          fields: 'externalListingId name',
          filters: JSON.stringify([
            { id: 'active', value: [true] },
            { id: 'isListed', value: [true] },
            { id: 'hideDuplicate', value: true },
            { id: 'typeOfUnit', value: ['SINGLE', 'MTL'] },
          ]),
        },
      );

      for (const listing of listings?.data) {
        await this.customHyatusService.createOrUpdateFutureBlock({
          multiUnitId: listing.externalListingId,
        });
      }

      const now = new Date();
      const start = new Date(now);
      const end = new Date(now);
      end.setDate(now.getDate() + 2);

      const aiResponse =
        await this.cleaningTasksAiChatService.generateCleaningTaskChatSuggestion(
          {
            multiUnitIds: listings.data.map((e) => e.externalListingId),
            start: start.toISOString().slice(0, 10),
            end: end.toISOString().slice(0, 10),
            enableReasoning: false,
            rawDataOnly: false,
          },
        );
      const results = JSON.parse(aiResponse);

      // Save complete analysis results
      try {
        await this.cleaningAssignmentsService.replaceAllAnalysisResults(
          results,
        );
        console.log(`Saved ${results.length} complete analysis results`);
      } catch (error) {
        console.error('Error saving analysis results:', error);
      }

      for (const result of results) {
        const { date, city, suggested, unassignedTasks } = result;
        // const channelName =
        //   this.keycafeAutomationService.convertCityToChannelName(city);
        const messageDate = new Date(date);
        const daysDiff =
          (messageDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
        for (const msg of suggested.messages || []) {
          const task = unassignedTasks?.find((e) => e.unitId === msg.unitId);
          const taskLink = `<https://gptguest.com/dashboard/cleaning-suggestions?breezewaytaskid=${
            task?.breezewayTaskId
          }|Assign Task>`;
          const checkoutReservation = `<https://gptguest.com/dashboard/reservations/${task?.checkoutReservation?.reservation_id}|View Reservation>`;

          if (msg.status === 'Incorrect') {
            // await this.notificationService.sendMessageToChannel(
            //   `:warning: Cleaner assignment issue for ${msg.unitId} in ${city} on ${date}: ${msg.reason}`,
            //   channelName,
            // );
          }
          if (daysDiff <= 2 && msg.status === 'Suggested') {
            await this.notificationService.sendMessageToChannel(
              `:rotating_light: URGENT: ${msg.unitId} in ${city} requires immediate assignment for ${date}! ` +
                `\nCheckout Reservation: ${task?.checkoutReservation?.reservation_id}. ${checkoutReservation}` +
                `\nAI-Suggested: ${msg.reason} Please assign someone immediately. ${taskLink}`,
              'cleaning-notifications',
            );
          }
          // if (msg.status === 'Suggested' && daysDiff > 2) {
          //   await this.notificationService.sendMessageToChannel(
          //     `:warning: Assignment Suggestion: ${msg.unitId} in ${city} for ${date}. ` +
          //       `Reason: ${msg.reason} Please assign someone when possible.`,
          //     'cleaning-notifications',
          //   );
          // }
        }
      }
    } catch (error) {
      console.error('Error in updateFutureBlocksAndCleanerCheckCron:', error);
    }
  }

  @Cron(CronExpression.EVERY_HOUR)
  async handleSnoozedTasksConfirmation() {
    this.logger.debug('Checking for snoozed tasks to auto-confirm');
    try {
      await this.tasksService.checkAndAutoConfirmSnoozedTasks();
      this.logger.debug(
        'Successfully processed snoozed tasks auto-confirmation',
      );
    } catch (error) {
      this.logger.error(
        'Error processing snoezed tasks auto-confirmation:',
        error,
      );
    }
  }

  /**
   * Weekly Breezeway user sync
   * Runs every Sunday at 2:00 AM to sync Breezeway users
   */
  @Cron('0 2 * * 0', {
    name: 'Weekly Breezeway User Sync',
    timeZone: 'UTC',
  })
  async weeklyBreezewayUserSync() {
    this.logger.log('🔄 Starting weekly Breezeway user sync...');

    try {
      const result = await this.usersService.syncBreezewayUsers();

      this.logger.log(`✅ Breezeway user sync completed successfully:`, {
        created: result.created,
        updated: result.updated,
        matched: result.matched,
        total: result.total,
        unmatched_count: result.unmatched.length,
      });

      // Log unmatched users for manual resolution
      if (result.unmatched.length > 0) {
        this.logger.warn(
          `⚠️  ${result.unmatched.length} users could not be processed:`,
          result.unmatched.map(
            (u) => `${u.name} (${u.email || 'no email'}): ${u.reason}`,
          ),
        );
      }
    } catch (error) {
      this.logger.error('❌ Error during weekly Breezeway user sync:', error);
    }
  }
}
