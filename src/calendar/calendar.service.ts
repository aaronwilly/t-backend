// calendar.service.ts
import {
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CreateCalendarDto } from './dto/create-calendar.dto';
import { UpdateCalendarDto } from './dto/update-calendar.dto';
import {
  UpdateCalendarFieldsDto,
  BatchUpdateCalendarFieldsDto,
  CalendarUpdateResponseDto,
} from './dto/update-calendar-fields.dto';
import { Calendar, CalendarDocument } from '../pms/schemas/calendar.schema';
import { QueryCalendarDto } from './dto/query-calendar.dto';
import { Listing, ListingDocument } from 'src/pms/schemas/listing.schema';
import { ApiKey, ApiKeyNames } from 'src/apikey/schemas/apikey.schema';
import { RentalsUnitedService } from 'src/pms/connectorServices/rentalsUnited.service';
import { GuestyService } from 'src/pms/connectorServices/guesty.service';
import * as moment from 'moment';
import {
  CalendarComparison,
  VerificationResult,
} from 'src/notifications/interfaces/calendar.interface';
import { NotificationsService } from 'src/notifications/notifications.service';
import { MarketService } from 'src/market/market.service';
import {
  Log,
  LogDocument,
  LogStatus,
  LogTypes,
} from 'src/pms/schemas/logs.schema';
import { getApplicableMinStay } from 'src/helpers/checkBusinessHour';
import * as xml2js from 'xml2js';
import { generateShortPid } from 'src/utils/random';
import { firstValueFrom } from 'rxjs';
import { HttpService } from '@nestjs/axios';
import { keys } from 'src/configs/keys';

@Injectable()
export class CalendarService {
  constructor(
    @InjectModel(Calendar.name, 'listings')
    private calendarModel: Model<CalendarDocument>,
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<ListingDocument>,
    @Inject(forwardRef(() => GuestyService))
    private guestyService: GuestyService,
    @Inject(forwardRef(() => RentalsUnitedService))
    private rentalsUnitedService: RentalsUnitedService,
    @Inject(forwardRef(() => NotificationsService))
    private notificationsService: NotificationsService,
    @Inject(forwardRef(() => MarketService))
    private marketService: MarketService,
    @InjectModel(Log.name, 'listings')
    private logModel: Model<LogDocument>,
    private httpService: HttpService,
  ) {}

  async create(createCalendarDto: CreateCalendarDto): Promise<Calendar> {
    const createdCalendar = new this.calendarModel({
      ...createCalendarDto,
    });
    return createdCalendar.save();
  }

  async findAll(query: QueryCalendarDto): Promise<Calendar[]> {
    const filter: any = {};

    if (query.externalListingId) {
      filter.externalListingId = query.externalListingId;
    }

    if (query.startDate || query.endDate) {
      filter.date = {};
      if (query.startDate) {
        filter.date.$gte = new Date(query.startDate);
      }
      if (query.endDate) {
        filter.date.$lte = new Date(query.endDate);
      }
    }

    if (query.ownerId) {
      filter.owner = query.ownerId;
    }

    if (query.apiKeyId) {
      filter.apiKey = query.apiKeyId;
    }

    return this.calendarModel
      .find(filter)
      .populate('owner', 'email name')
      .populate('apiKey', 'name')
      .populate('reservations')
      .populate('manualBlockReservations')
      .exec();
  }

  async findOne(id: string): Promise<Calendar> {
    const calendar = await this.calendarModel
      .findById(id)
      .populate('owner', 'email name')
      .populate('apiKey', 'name')
      .populate('reservations')
      .populate('manualBlockReservations')
      .exec();

    if (!calendar) {
      throw new NotFoundException('Calendar entry not found');
    }

    return calendar;
  }

  async update(
    id: string,
    updateCalendarDto: UpdateCalendarDto,
  ): Promise<Calendar> {
    const calendar = await this.calendarModel.findById(id);

    if (!calendar) {
      throw new NotFoundException('Calendar entry not found');
    }

    return this.calendarModel
      .findByIdAndUpdate(id, updateCalendarDto, { new: true })
      .exec();
  }

  async remove(id: string): Promise<void> {
    const calendar = await this.calendarModel.findById(id);

    if (!calendar) {
      throw new NotFoundException('Calendar entry not found');
    }

    await this.calendarModel.findByIdAndDelete(id).exec();
  }

  async updateFields(
    updateFieldsDto: UpdateCalendarFieldsDto,
  ): Promise<CalendarUpdateResponseDto> {
    try {
      const { externalListingId, date, ...updateData } = updateFieldsDto;

      // Find the calendar entry
      const filter: any = {
        externalListingId,
        date: new Date(date),
      };

      const calendar = await this.calendarModel.findOne(filter);

      if (!calendar) {
        // Create new entry if it doesn't exist
        const newCalendar = new this.calendarModel({
          externalListingId,
          date: new Date(date),
          ...updateData,
        });
        await newCalendar.save();
      }
      // removed verify calendar for dev environment
      this.verifyCalendar(externalListingId, null, null, true);
      if (!calendar) {
        return {
          success: true,
          updatedCount: 1,
        };
      }
      // Update the calendar entry
      Object.assign(calendar, updateData);
      await calendar.save();

      return {
        success: true,
        updatedCount: 1,
      };
    } catch (error) {
      return {
        success: false,
        updatedCount: 0,
        error: error.message,
      };
    }
  }

  async batchUpdateFields(
    batchUpdateDto: BatchUpdateCalendarFieldsDto,
  ): Promise<CalendarUpdateResponseDto> {
    const operations = batchUpdateDto.updates.map((update) => ({
      updateOne: {
        filter: {
          externalListingId: update.externalListingId,
          date: new Date(update.date),
        },
        update: {
          $set: {
            ...update,
            date: new Date(update.date),
            externalListingId: update.externalListingId,
          },
        },
        upsert: true,
      },
    }));

    try {
      const result = await this.calendarModel.bulkWrite(operations);

      return {
        success: true,
        updatedCount: result.modifiedCount + result.upsertedCount,
        error: undefined,
        failedUpdates: undefined,
      };
    } catch (error) {
      return {
        success: false,
        updatedCount: 0,
        error: error.message,
        failedUpdates: batchUpdateDto.updates.map((u) => ({
          externalListingId: u.externalListingId,
          date: u.date,
          error: error.message,
        })),
      };
    }
  }

  async getByListingAndDateRange(
    externalListingId: string,
    startDate: string | undefined,
    endDate: string | undefined,
  ): Promise<Calendar[]> {
    const filter: any = { externalListingId };

    if (startDate || endDate) {
      filter.date = {};
      if (startDate) {
        filter.date.$gte = new Date(startDate);
      }
      if (endDate) {
        filter.date.$lte = new Date(endDate);
      }
    }

    return this.calendarModel
      .find(filter)
      .populate('owner', 'email name')
      .populate('apiKey', 'name')
      .populate('reservations')
      .populate('manualBlockReservations')
      .sort({ date: 1 })
      .exec();
  }

  // removed verify calendar for dev environment
  async verifyCalendar(
    externalListingId: string,
    startDate?: string,
    endDate?: string,
    resyncOnMismatch = false,
    sendSlackNotification = true, // Default to true
  ): Promise<VerificationResult> {
    try {
      let listing = await this.listingModel
        .findOne({
          externalListingId: externalListingId,
          active: true,
          isListed: true,
        })
        .populate('apiKey')
        .exec();

      // If the listing is MTL_CHILD, query for the parent listing
      if (listing?.typeOfUnit === 'MTL_CHILD') {
        listing = await this.listingModel
          .findOne({
            externalListingId: listing.parentListingId,
            active: true,
            isListed: true,
          })
          .populate('apiKey')
          .exec();
      }

      if (!listing) {
        throw new Error(
          `No listing found with externalListingId: ${externalListingId}`,
        );
      }

      // 2. Get future days parameter from price settings
      const futureParam = await this.marketService.findPriceParams({
        propertId: externalListingId,
      });

      const unblockParam =
        futureParam.data.find(
          (item) => item.unblock_future_months_start !== undefined,
        )?.unblock_future_months_start?.value || '275';

      const unblockDays = (parseInt(unblockParam, 10) || 275) - 5;

      // Set default dates if not provided
      const now = moment().tz('America/New_York'); // Current time in NY
      const start = startDate ? moment(startDate).tz('America/New_York') : now;

      const end = endDate
        ? moment(endDate).tz('America/New_York').subtract(2, 'day')
        : moment(start).add(730, 'days').subtract(5, 'day'); // Adds days in NY timezone

      const apiKey = listing.apiKey as ApiKey;

      // Get calendar data based on PMS type
      if (listing.pms === ApiKeyNames.RentalsUnited) {
        const decryptedPassword = await this.guestyService.getDecryptedToken(
          ApiKeyNames.RentalsUnited,
          apiKey.rentalsUnitedPassword,
        );

        // Get availability calendar from Rentals United
        const ruResponse =
          await this.rentalsUnitedService.fetchPropertyAvailabilityCalendar({
            rentalsUnitedUsername: apiKey.rentalsUnitedUsername,
            rentalsUnitedPassword: decryptedPassword,
            propertyId: externalListingId,
            dateFrom: moment(start).format('YYYY-MM-DD'),
            dateTo: moment(end).format('YYYY-MM-DD'),
          });

        if (!ruResponse) {
          throw new Error(
            `No availability data found for listing: ${externalListingId}`,
          );
        }

        // Fetch calendar data from database for the same date range
        const dbCalendarData = await this.calendarModel
          .find({
            externalListingId: externalListingId,
            date: {
              $gte: moment
                .tz(start, 'America/New_York')
                .subtract(1, 'day') // Subtract 1 day from start
                .utc()
                .startOf('day')
                .toDate(),
              $lte: moment
                .tz(end, 'America/New_York')
                .utc()
                .endOf('day')
                .toDate(),
            },
          })
          .populate('reservations')
          .populate('manualBlockReservations')
          .sort({ date: 1 })
          .exec();

        // Create a map of database calendar by date for easy lookup
        const dbCalendarMap = new Map<string, CalendarDocument>();
        dbCalendarData.forEach((cal) => {
          const dateStr = moment(cal.date).format('YYYY-MM-DD');
          dbCalendarMap.set(dateStr, cal);
        });

        // Calculate threshold date for minStay verification
        const thresholdDate = new Date();
        thresholdDate.setDate(thresholdDate.getDate() + unblockDays);
        thresholdDate.setHours(0, 0, 0, 0); // Normalize to midnight

        // Use reusable comparison function
        const { comparisons, mismatches } = this.comparePMSWithDB({
          pmsCalendar: ruResponse.calendar,
          dbCalendarMap,
          listing,
        });

        // Check for DB records that don't exist in RU response
        // const ruDates = new Set(ruResponse.calendar.map((day) => day.date));
        // // dbCalendarData.forEach((dbCal) => {
        // //   const dateStr = moment(dbCal.date).format('YYYY-MM-DD');
        // //   if (!ruDates.has(dateStr)) {
        // //     const dbCalDate = new Date(dbCal.date);
        // //     dbCalDate.setHours(0, 0, 0, 0);
        // //     const isBeyondVerification = dbCalDate > thresholdDate;

        // //     const comparison: CalendarComparison = {
        // //       date: dateStr,
        // //       matches: false,
        // //       differences: [
        // //         {
        // //           field: 'record',
        // //           dbValue: 'Has data',
        // //           ruValue: 'No record found',
        // //         },
        // //       ],
        // //       dbData: {
        // //         isBlocked: dbCal.isBlocked,
        // //         // Skip minStay for beyond-threshold dates
        // //         minStay: isBeyondVerification
        // //           ? undefined
        // //           : getApplicableMinStay(dbCal, listing),
        // //         totalCapacity: dbCal.totalCapacity,
        // //         totalAvailable: dbCal.totalAvailable,
        // //         reservationCount:
        // //           (dbCal.reservations?.length || 0) +
        // //           (dbCal.manualBlockReservations?.length || 0),
        // //       },
        // //       ruData: {
        // //         isAvailable: false,
        // //         unitsAvailable: 0,
        // //         reservations: 0,
        // //         minimumStay: undefined,
        // //       },
        // //     };
        // //     comparisons.push(comparison);
        // //     mismatches.push(comparison);
        // //   }
        // // });

        // Calculate initial summary statistics
        let summary = {
          totalDays: comparisons.length,
          matchingDays: comparisons.filter((c) => c.matches).length,
          mismatchedDays: mismatches.length,
          matchPercentage:
            comparisons.length > 0
              ? Math.round(
                  (comparisons.filter((c) => c.matches).length /
                    comparisons.length) *
                    100,
                )
              : 0,
        };

        // const monthlyGroups = this.groupComparisonsByMonth(comparisons);
        // const sortedMonthKeys = Object.keys(monthlyGroups).sort();

        // // Emoji mapping for different match statuses
        // const statusEmojis = {
        //   perfect: '✅',
        //   partial: '⚠️',
        //   mismatch: '❌',
        // };

        // for (const monthKey of sortedMonthKeys) {
        //   const comps = monthlyGroups[monthKey];

        //   // Calculate match statistics for the month
        //   const matchStats = comps.reduce(
        //     (stats, comp) => {
        //       const ruAvail = `${comp.ruData.unitsAvailable}-${comp.ruData.minimumStay || '_'}`;
        //       const dbAvail = `${comp.dbData.totalAvailable}-${comp.dbData.minStay || '_'}`;
        //       const match =
        //         ruAvail !== undefined &&
        //         dbAvail !== undefined &&
        //         ruAvail === dbAvail;

        //       if (match) stats.matching++;
        //       else stats.mismatched++;

        //       return stats;
        //     },
        //     { matching: 0, mismatched: 0 },
        //   );

        //   const matchRate = Math.round(
        //     (matchStats.matching / comps.length) * 100,
        //   );

        //   // Determine status emoji based on match rate
        //   let statusEmoji = statusEmojis.mismatch;
        //   if (matchRate === 100) statusEmoji = statusEmojis.perfect;
        //   else if (matchRate >= 80) statusEmoji = statusEmojis.partial;

        //   const tableData = comps.map((comp) => {
        //     const ruAvail = `${comp.ruData.unitsAvailable}-${comp.ruData.minimumStay || '_'}`;
        //     const dbAvail = `${comp.dbData.totalAvailable}-${comp.dbData.minStay || '_'}`;
        //     const match =
        //       ruAvail !== undefined &&
        //       dbAvail !== undefined &&
        //       ruAvail === dbAvail;

        //     return {
        //       Date: comp.date,
        //       RU: ruAvail ?? 'N/A',
        //       DB: dbAvail ?? 'N/A',
        //       Match: match ? '✅' : '❌',
        //     };
        //   });

        //   try {
        //     const monthTitle = this.getMonthTitle(monthKey);
        //     await this.notificationsService.sendTableMessage(
        //       'sync-verify-notifications',
        //       tableData,
        //       `${statusEmoji} ${monthTitle} Calendar Verification | ${externalListingId} | ${matchRate}% Match`,
        //     );

        //     // Add delay to avoid rate limiting
        //     await new Promise((resolve) => setTimeout(resolve, 200));
        //   } catch (e) {
        //     console.error(`Slack send failed for ${monthKey}:`, e);
        //   }
        // }

        // Group ONLY mismatches by month
        // Calculate threshold date (today + unblockDays)
        thresholdDate.setDate(thresholdDate.getDate() + unblockDays);
        thresholdDate.setHours(0, 0, 0, 0); // Normalize to midnight

        let postResyncMismatches = mismatches;

        if (resyncOnMismatch && mismatches.length > 0) {
          await this.createLog({
            externalListingId,
            level: 2,
            log: `Found ${mismatches.length} mismatches, triggering resync...`,
            type: LogTypes.ListingLog,
            status: LogStatus.Info,
          });

          await this.syncCalendar({
            externalListingId,
            startDate: moment(start).format('YYYY-MM-DD'),
            endDate: moment(end).format('YYYY-MM-DD'),
          });

          await this.createLog({
            externalListingId,
            level: 2,
            log: `Resync completed. Verifying calendar again to check if mismatches resolved...`,
            type: LogTypes.ListingLog,
            status: LogStatus.Info,
          });

          // Wait a bit for sync to propagate
          await new Promise((resolve) => setTimeout(resolve, 2000));

          // Re-fetch calendar data after resync
          const updatedRuResponse =
            await this.rentalsUnitedService.fetchPropertyAvailabilityCalendar({
              rentalsUnitedUsername: apiKey.rentalsUnitedUsername,
              rentalsUnitedPassword: await this.guestyService.getDecryptedToken(
                ApiKeyNames.RentalsUnited,
                apiKey.rentalsUnitedPassword,
              ),
              propertyId: externalListingId,
              dateFrom: moment(start).format('YYYY-MM-DD'),
              dateTo: moment(end).format('YYYY-MM-DD'),
            });

          const updatedDbCalendarData = await this.calendarModel
            .find({
              externalListingId: externalListingId,
              date: {
                $gte: moment
                  .tz(start, 'America/New_York')
                  .subtract(1, 'day')
                  .utc()
                  .startOf('day')
                  .toDate(),
                $lte: moment
                  .tz(end, 'America/New_York')
                  .utc()
                  .endOf('day')
                  .toDate(),
              },
            })
            .populate('reservations')
            .populate('manualBlockReservations')
            .sort({ date: 1 })
            .exec();

          const updatedDbCalendarMap = new Map<string, CalendarDocument>();
          updatedDbCalendarData.forEach((cal) => {
            const dateStr = moment(cal.date).format('YYYY-MM-DD');
            updatedDbCalendarMap.set(dateStr, cal);
          });

          // Re-check for mismatches
          const postResyncResult = this.comparePMSWithDB({
            pmsCalendar: updatedRuResponse.calendar,
            dbCalendarMap: updatedDbCalendarMap,
            listing,
          });

          postResyncMismatches = postResyncResult.mismatches;

          const resolvedCount = mismatches.length - postResyncMismatches.length;
          await this.createLog({
            externalListingId,
            level: resolvedCount === mismatches.length ? 1 : 2,
            log: `Post-resync verification: ${resolvedCount} mismatches resolved, ${postResyncMismatches.length} remaining`,
            type: LogTypes.ListingLog,
            status:
              postResyncMismatches.length === 0
                ? LogStatus.Success
                : LogStatus.Warning,
          });

          // Update summary statistics with post-resync data
          summary = {
            totalDays: postResyncResult.comparisons.length,
            matchingDays: postResyncResult.comparisons.filter((c) => c.matches)
              .length,
            mismatchedDays: postResyncMismatches.length,
            matchPercentage:
              postResyncResult.comparisons.length > 0
                ? Math.round(
                    (postResyncResult.comparisons.filter((c) => c.matches)
                      .length /
                      postResyncResult.comparisons.length) *
                      100,
                  )
                : 0,
          };
        }

        if (sendSlackNotification && postResyncMismatches.length > 0) {
          const mismatchByMonth =
            this.groupComparisonsByMonth(postResyncMismatches);
          const sortedMismatchMonthKeys = Object.keys(mismatchByMonth).sort();

          // Send Slack tables for months with mismatches
          for (const monthKey of sortedMismatchMonthKeys) {
            const comps = mismatchByMonth[monthKey];

            const tableData = comps.map((comp) => {
              // Parse comp date and normalize
              const compDate = new Date(comp.date);
              compDate.setHours(0, 0, 0, 0);

              // Determine if we're beyond verification window
              const isBeyondVerification = compDate > thresholdDate;

              return {
                Date: comp.date,
                // Show '_' for minStay if beyond verification window
                RU: isBeyondVerification
                  ? `${comp.ruData.unitsAvailable}-_`
                  : `${comp.ruData.unitsAvailable}-${comp.ruData.minimumStay ?? '_'}`,
                DB: isBeyondVerification
                  ? `${comp.dbData.totalAvailable}-_`
                  : `${comp.dbData.totalAvailable}-${comp.dbData.minStay ?? '_'}`,
                Match: '❌',
              };
            });

            try {
              const monthTitle = this.getMonthTitle(monthKey);
              await this.notificationsService.sendTableMessage(
                'sync-verify-notifications',
                tableData,
                `[${keys.environment === 'development' ? 'DEV' : 'PROD'}] ❌ ${monthTitle} Mismatches | ${externalListingId} | ${comps.length} mismatches`,
              );
              await new Promise((resolve) => setTimeout(resolve, 200)); // Rate limit delay
            } catch (e) {
              console.error(`Slack send failed for ${monthKey}:`, e);
            }
          }
        }
        // Add final log entry
        await this.createLog({
          externalListingId,
          level: 1,
          log: `Calendar verification completed for ${externalListingId} from ${moment(
            start,
          ).format(
            'YYYY-MM-DD',
          )} to ${moment(end).format('YYYY-MM-DD')}. Final mismatches: ${JSON.stringify(postResyncMismatches)}`,
          type: LogTypes.ListingLog,
          status:
            postResyncMismatches.length > 0
              ? LogStatus.Failed
              : LogStatus.Success,
        });

        return {
          listing: {
            externalListingId: listing.externalListingId,
            pms: listing.pms,
          },
          dateRange: {
            from: moment(start).format('YYYY-MM-DD'),
            to: moment(end).format('YYYY-MM-DD'),
          },
          summary,
          mismatches: postResyncMismatches,
          allComparisons: comparisons,
        };
      }

      // Add support for other PMS systems here
      throw new Error(`Unsupported PMS: ${listing.pms}`);
    } catch (error) {
      console.error('Error verifying calendar:', error);
      throw error;
    }
  }
  private groupComparisonsByMonth(comparisons: CalendarComparison[]): {
    [key: string]: CalendarComparison[];
  } {
    const groups: { [key: string]: CalendarComparison[] } = {};
    comparisons.forEach((comp) => {
      const monthKey = comp.date.substring(0, 7); // YYYY-MM
      if (!groups[monthKey]) groups[monthKey] = [];
      groups[monthKey].push(comp);
    });
    return groups;
  }

  private getMonthTitle(monthKey: string): string {
    const [year, month] = monthKey.split('-');
    const monthNames = [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ];
    return `${monthNames[parseInt(month) - 1]} ${year}`;
  }

  /**
   * Reusable function to compare RU calendar data with DB calendar data
   * and identify mismatches
   */
  private comparePMSWithDB({
    pmsCalendar,
    dbCalendarMap,
    listing,
  }: {
    pmsCalendar: any[];
    dbCalendarMap: Map<string, CalendarDocument>;
    listing: ListingDocument;
  }): {
    comparisons: CalendarComparison[];
    mismatches: CalendarComparison[];
  } {
    const comparisons: CalendarComparison[] = [];
    const mismatches: CalendarComparison[] = [];

    // Slice last 3 days from pmsCalendar
    const slicedCalendar = pmsCalendar.slice(0, -3);

    for (const ruDay of slicedCalendar) {
      const dbDay = dbCalendarMap.get(ruDay.date);
      const comparison: CalendarComparison = {
        date: ruDay.date,
        matches: true,
        differences: [],
        dbData: {
          isBlocked: false,
          minStay: undefined,
          totalCapacity: undefined,
          totalAvailable: undefined,
          reservationCount: 0,
          calendarMinStay: undefined,
        },
        ruData: {
          isAvailable: ruDay.isAvailable,
          unitsAvailable: ruDay.unitsAvailable,
          reservations: ruDay.reservations,
          minimumStay: ruDay.minimumStay,
        },
      };

      if (dbDay) {
        // Populate DB data
        comparison.dbData = {
          isBlocked: dbDay.isBlocked,
          minStay: getApplicableMinStay(dbDay, listing),
          totalCapacity: dbDay.totalCapacity,
          totalAvailable: dbDay.totalAvailable,
          reservationCount: dbDay.totalCapacity - dbDay.totalAvailable,
          calendarMinStay: dbDay.minStay,
        };

        // Compare minimum stay
        if (
          getApplicableMinStay(dbDay, listing) !== undefined &&
          ruDay.minimumStay !== undefined &&
          getApplicableMinStay(dbDay, listing) !== ruDay.minimumStay
        ) {
          comparison.matches = false;
          comparison.differences.push({
            field: 'minimumStay',
            dbValue: getApplicableMinStay(dbDay, listing),
            ruValue: ruDay.minimumStay,
          });
        }

        // Compare available units
        if (
          dbDay.totalAvailable !== undefined &&
          dbDay.totalAvailable !== ruDay.unitsAvailable
        ) {
          comparison.matches = false;
          comparison.differences.push({
            field: 'availableUnits',
            dbValue: dbDay.totalAvailable,
            ruValue: ruDay.unitsAvailable,
          });
        }
      } else {
        // No DB record for this date
        comparison.matches = false;
        comparison.differences.push({
          field: 'record',
          dbValue: 'No record found',
          ruValue: 'Has data',
        });
      }

      comparisons.push(comparison);
      if (!comparison.matches) {
        mismatches.push(comparison);
      }
    }

    // Sort by date
    comparisons.sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
    );
    mismatches.sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
    );

    return { comparisons, mismatches };
  }

  async syncCalendar({
    externalListingId: ListingId,
    startDate,
    endDate,
  }: {
    externalListingId: string;
    startDate?: string;
    endDate?: string;
  }) {
    const externalListingId = ListingId;
    try {
      let listing = await this.listingModel
        .findOne({
          externalListingId: externalListingId,
          // active: true,
          // isListed: true,
        })
        .populate('apiKey')

        .exec();

      // If the listing is MTL_CHILD, query for the parent listing
      if (listing?.typeOfUnit === 'MTL_CHILD') {
        listing = await this.listingModel
          .findOne({
            externalListingId: listing.parentListingId,
            // active: true,
            // isListed: true,
          })
          .populate('apiKey')
          .exec();
      }

      if (!listing) {
        throw new Error(
          `No listing found with externalListingId: ${externalListingId}`,
        );
      }

      // Create initial log entry
      await this.createLog({
        externalListingId,
        level: 1,
        log: `Starting calendar sync for listing: ${externalListingId}`,
        type: LogTypes.ListingLog,
        status: LogStatus.Info,
      });

      // 2. Get future days parameter from price settings
      const futureParam = await this.marketService.findPriceParams({
        propertId: externalListingId,
      });

      const unblockParam =
        futureParam.data.find(
          (item) => item.unblock_future_months_start !== undefined,
        )?.unblock_future_months_start?.value || '275';

      const unblockDays = parseInt(unblockParam, 10) || 275;

      // Set default dates if not provided
      const now = moment().tz('America/New_York'); // Current time in NY
      const start = startDate ? moment(startDate).tz('America/New_York') : now;

      const end = endDate
        ? moment(endDate).tz('America/New_York')
        : moment(start).add(730 + unblockDays, 'days'); // Adds days in NY timezone

      await this.createLog({
        externalListingId,
        level: 1,
        log: `Sync date range: ${moment(start).format('YYYY-MM-DD')} to ${moment(end).format('YYYY-MM-DD')} (${unblockDays} unblock days)`,
        type: LogTypes.ListingLog,
        status: LogStatus.Info,
      });

      const apiKey = listing.apiKey as ApiKey;

      // Get calendar data based on PMS type
      if (listing.pms === ApiKeyNames.RentalsUnited) {
        const decryptedPassword = await this.guestyService.getDecryptedToken(
          ApiKeyNames.RentalsUnited,
          apiKey.rentalsUnitedPassword,
        );

        // Fetch latest calendar data from Rentals United API
        const ruResponse =
          await this.rentalsUnitedService.fetchPropertyAvailabilityCalendar({
            rentalsUnitedUsername: apiKey.rentalsUnitedUsername,
            rentalsUnitedPassword: decryptedPassword,
            propertyId: externalListingId,
            dateFrom: moment(start).format('YYYY-MM-DD'),
            dateTo: moment(end).format('YYYY-MM-DD'),
          });

        // Create a map of RU data by date
        const ruDataMap = new Map<string, (typeof ruResponse.calendar)[0]>();
        ruResponse.calendar.forEach((ruDay) => {
          ruDataMap.set(ruDay.date, ruDay);
        });

        // Fetch calendar data for the listing
        const calendarData = await this.calendarModel
          .find({
            externalListingId: listing.externalListingId,
            // Filter for future dates only
            date: {
              $gte: moment
                .tz(start, 'America/New_York')
                .utc()
                .startOf('day')
                .toDate(),
              $lte: moment
                .tz(end, 'America/New_York')
                .utc()
                .endOf('day')
                .toDate(),
            },
          })
          .exec();

        // Create a map of our calendar records by date
        const calendarMap = new Map<string, any>();
        calendarData.forEach((cal) => {
          const dateStr = moment(cal.date).format('YYYY-MM-DD');
          calendarMap.set(dateStr, cal);
        });

        await this.createLog({
          externalListingId,
          level: 1,
          log: `Found ${calendarData.length} calendar entries to sync`,
          type: LogTypes.ListingLog,
          status: LogStatus.Info,
        });

        const pid = generateShortPid();
        console.log(`Process ID for sync: ${pid}`);

        // Prepare days array - use RU data as base
        const days: {
          date: string;
          availableUnits: number;
          minStay: number;
        }[] = [];

        // Process all dates from RU response
        for (const ruDay of ruResponse.calendar) {
          const dateStr = ruDay.date;
          const calRecord = calendarMap.get(dateStr);

          let availableUnits: number;
          let minStay: number;

          if (calRecord) {
            // Calculate availability using DB capacity and manual blocks
            const manualBlocksCount =
              calRecord.manualBlockReservations?.length || 0;
            const totalBooked = Math.min(
              calRecord.totalCapacity,
              Math.max(
                calRecord.reservations?.length || 0,
                ruDay.reservations || 0,
              ) + manualBlocksCount,
            );
            availableUnits = Math.max(0, calRecord.totalCapacity - totalBooked);
            minStay = getApplicableMinStay(calRecord, listing);
          } else {
            // Use RU data directly
            availableUnits = ruDay.unitsAvailable ?? 0;

            // Determine minStay: use RU value if available, otherwise listing default
            minStay = ruDay.minimumStay ?? listing.minimumNights ?? 2;
          }

          days.push({ date: dateStr, availableUnits, minStay });
        }

        // Sort dates chronologically
        days.sort((a, b) => moment(a.date).diff(moment(b.date)));
        const CHUNK_SIZE = 60;
        const dateChunks = [];
        for (let i = 0; i < days.length; i += CHUNK_SIZE) {
          dateChunks.push(days.slice(i, i + CHUNK_SIZE));
        }

        const syncResults = {
          totalDates: days.length,
          syncedDates: 0,
          failedDates: 0,
          errors: [] as { date: string; error: string }[],
        };

        // Process each chunk
        for (const [index, chunk] of dateChunks.entries()) {
          const chunkStart = chunk[0].date;
          const chunkEnd = chunk[chunk.length - 1].date;

          // Create log for chunk processing
          await this.createLog({
            externalListingId,
            level: 1,
            log: `Processing availability chunk ${index + 1}/${dateChunks.length} (${chunkStart} to ${chunkEnd})`,
            type: LogTypes.ListingLog,
            status: LogStatus.Info,
          });

          // Build XML for current chunk
          const dateElements = chunk
            .map(
              (day) =>
                `<Date From="${day.date}" To="${day.date}">
       <U>${day.availableUnits}</U>
       <MS>${day.minStay}</MS>
       <C>4</C>
     </Date>`,
            )
            .join('');

          const xmlPayload = `<Push_PutAvbUnits_RQ>
    <Authentication>
      <UserName>${apiKey.rentalsUnitedUsername}</UserName>
      <Password>${decryptedPassword}</Password>
    </Authentication>
    <MuCalendar PropertyID="${listing.externalListingId}">
      ${dateElements}
    </MuCalendar>
  </Push_PutAvbUnits_RQ>`;

          try {
            // Post with retry
            const response = await this.postToRentalsUnitedWithRetry(
              xmlPayload,
              listing.externalListingId,
              externalListingId,
              pid, // Pass process ID if available
            );

            // Parse and validate response
            const parser = new xml2js.Parser({ explicitArray: false });
            const result = await parser.parseStringPromise(response);

            if (result.Push_PutAvbUnits_RS?.Status?.$.ID === '0') {
              syncResults.syncedDates += chunk.length;
              await this.createLog({
                externalListingId,
                level: 1,
                log: `Successfully synced chunk ${index + 1} (${chunk.length} days) \n Request: ${xmlPayload} \n Response: ${JSON.stringify(
                  result.Push_PutAvbUnits_RS,
                )}`,
                type: LogTypes.ListingLog,
                status: LogStatus.Success,
              });
            } else {
              throw new Error(
                result.Push_PutAvbUnits_RS?.Status?._ || 'Unknown error',
              );
            }
          } catch (error) {
            syncResults.failedDates += chunk.length;
            chunk.forEach((day) => {
              syncResults.errors.push({ date: day.date, error: error.message });
            });

            await this.createLog({
              externalListingId,
              level: 3,
              log: `Chunk failed: ${error.message}`,
              type: LogTypes.ListingLog,
              status: LogStatus.Failed,
            });
          }
        }

        if (syncResults.syncedDates > 0) {
          // Trigger website iCal sync using the externalListingId (multiunit_id)
          await this.triggerWebsiteIcalSync(externalListingId);
        }
        return {
          success: true,
          message: `Calendar sync completed for ${externalListingId}`,
          syncedCount: syncResults.syncedDates,
          failedCount: syncResults.failedDates,
          errors: syncResults.errors,
        };
      } else {
        // Add support for other PMS systems here
        throw new Error(`Unsupported PMS: ${listing.pms}`);
      }
    } catch (error) {
      console.error('Error verifying calendar:', error);
      throw error;
    }
  }

  private async postToRentalsUnitedWithRetry(
    xmlData: string,
    listingId: string,
    externalListingId: string,
    pid: string,
  ): Promise<any> {
    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';
    const headers = { 'Content-Type': 'application/xml' };

    const getRandomDelay = () => Math.floor(Math.random() * 1000) + 1000; // 1-3s delay

    try {
      return await this.guestyService.fetchWithRetry(
        url,
        headers,
        3, // Retry 3 times
        getRandomDelay(),
        true, // Throw errors after retries
        'POST',
        xmlData,
        (data) =>
          !(typeof data === 'string' && data.trim().startsWith('<error')),
      );
    } catch (error) {
      await this.createLog({
        externalListingId,
        level: 4,
        log: `Retries exhausted for availability sync: ${error.message}`,
        type: LogTypes.ListingLog,
        status: LogStatus.Failed,
        pid: pid,
      });
      throw error;
    }
  }

  /**
   * Helper method to create log entries
   */
  private async createLog(logData: {
    externalListingId: string;
    level: number;
    log: string;
    type: string;
    status?: string;
    email?: string;
    pid?: string;
  }): Promise<void> {
    try {
      const log = new this.logModel({
        ...logData,
        pid: logData.pid || process.pid.toString(),
      });
      await log.save();
    } catch (error) {
      console.error('Failed to create log entry:', error);
    }
  }

  private async triggerWebsiteIcalSync(multiunitId: string): Promise<void> {
    const url =
      'https://www.hyatus.com/wp-json/hyatus-custom-rest/v1/ical_sync';
    const payload = JSON.stringify({ multiunitID: multiunitId });
    const headers = { 'Content-Type': 'application/json' };

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, payload, { headers }),
      );

      if (response.status !== 200) {
        throw new Error(`HTTP error! Status: ${response.status}`);
      }

      // Log successful trigger
      await this.createLog({
        externalListingId: multiunitId,
        level: 1,
        log: `Successfully triggered website iCal sync for multiunitID: ${multiunitId}`,
        type: LogTypes.ListingLog,
        status: LogStatus.Success,
      });
    } catch (error) {
      // Log error and send alert
      const errorMsg = `Failed to trigger website iCal sync: ${error.message}`;
      await this.createLog({
        externalListingId: multiunitId,
        level: 3,
        log: errorMsg,
        type: LogTypes.ListingLog,
        status: LogStatus.Failed,
      });
    }
  }
}
