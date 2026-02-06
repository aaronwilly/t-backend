/* eslint-disable @typescript-eslint/no-unused-vars */
import { Injectable, OnModuleInit } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Model } from 'mongoose';
import {
  Alert,
  type AlertDocument,
  AlertType,
} from '../alerts/schemas/alert.schema';
import {
  AlertLog,
  type AlertLogDocument,
  LogStatus,
} from '../alerts/schemas/alert-log.schema';
import { InjectModel } from '@nestjs/mongoose';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { MarketService } from 'src/market/market.service';
import { EmbeddingsService } from 'src/embeddings/embeddings.service';
import { ReviewsService } from 'src/reviews/reviews.service';
import { IntelligenceTriggerService } from 'src/tasks/services/intelligence-trigger.service';
import { TriggerEvent } from 'src/tasks/entities/intelligence-event-trigger.entity';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Listing } from 'src/pms/schemas/listing.schema';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { NotificationsService } from 'src/notifications/notifications.service';

interface ExternalAlertsPriceResponse {
  alerts?: Record<
    string,
    Record<
      string,
      {
        actual_value: number;
        expected: number;
        base_msg: string;
        examples: string;
      }
    >
  >;
}

@Injectable()
export class CronTasksService implements OnModuleInit {
  private readonly logger = new Logger(CronTasksService.name);
  private readonly baseUrl =
    'http://pricing-api-alb-334785694.us-east-1.elb.amazonaws.com';

  private readonly bulkAlerts = [
    'Short stay prices reaching global minimum',
    'Far stays prices at minimum',
    'Extreme negative sticky',
  ];

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    @InjectModel(Alert.name, 'listings')
    private readonly alertModel: Model<AlertDocument>,
    @InjectModel(AlertLog.name, 'listings')
    private readonly alertLogModel: Model<AlertLogDocument>,
    private readonly marketService: MarketService,
    private readonly embeddingsService: EmbeddingsService,
    private readonly reviewsService: ReviewsService,
    private readonly intelligenceTriggerService: IntelligenceTriggerService,
    private readonly eventEmitter: EventEmitter2,
    @InjectModel(Listing.name, 'listings') private listingModel: Model<Listing>,
    private readonly httpService: HttpService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async onModuleInit() {
    // this.logger.log('🔧 CronTasksService initialized');
    // // Wait a bit for all modules to initialize
    // setTimeout(() => {
    //   this.logger.log('🧪 Testing event emission...');
    //   this.eventEmitter.emit('review.negative', {
    //     reservation_id: '144714288',
    //     overall_rating: 3.5,
    //     source: 'Test',
    //     channel_name: 'Airbnb', // ← ADD THIS!
    //     ratings: 3.5,
    //     assigned_user_id: '67f5a4deeed72d242b8d9439',
    //   });
    //   this.logger.log('📤 Event emitted: review.negative with Airbnb channel');
    // }, 2000); // Wait 2 seconds for modules to be ready
  }

  @Cron(CronExpression.EVERY_30_MINUTES, {
    name: 'Alert Cron Task',
    timeZone: 'UTC',
  })
  async runEveryThirtyMinutes() {
    const now = new Date();
    const options: any = {
      weekday: 'long',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short',
    };

    const localTime = now.toLocaleString('en-US', options);
    const utcTime = now.toLocaleString('en-US', {
      ...options,
      timeZone: 'UTC',
    });

    this.logger.log(`🏃‍♂️ Alert Cron Job fired at:`);
    this.logger.log(`   Local: ${localTime}`);
    this.logger.log(`   UTC:   ${utcTime}`);

    try {
      const alertsToRun = await this.getAlertsToRun(now);
      this.logger.log(`Found ${alertsToRun.length} alerts to process`);
      const bulkAlertsToRun = [];
      for (const alert of alertsToRun) {
        if (this.bulkAlerts.includes(alert.alertType)) {
          bulkAlertsToRun.push(alert);
          continue;
        }
        await this.processAlert(alert, now);
      }

      if (bulkAlertsToRun.length > 0) {
        await this.processBulkAlerts(bulkAlertsToRun, now);
      }

      this.logger.log(`✅ Processed ${alertsToRun.length} alerts successfully`);
    } catch (error) {
      this.logger.error('❌ Error processing alert:', error);
    }
  }

  private async getAlertsToRun(currentTime: Date): Promise<AlertDocument[]> {
    const currentUTCHour = currentTime.getUTCHours();
    const currentUTCMinute = currentTime.getUTCMinutes();
    const currentDay = currentTime.getUTCDay(); // 0 = Sunday, 1 = Monday, etc.
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const currentDayName = dayNames[currentDay];

    let roundedMinute: number;
    let adjustedHour: number;

    if (currentUTCMinute < 15) {
      roundedMinute = 0;
      adjustedHour = currentUTCHour;
    } else if (currentUTCMinute < 45) {
      roundedMinute = 30;
      adjustedHour = currentUTCHour;
    } else {
      roundedMinute = 0;
      adjustedHour = (currentUTCHour + 1) % 24;
    }

    const targetTimeUTC = `${adjustedHour.toString().padStart(2, '0')}:${roundedMinute.toString().padStart(2, '0')} UTC`;

    this.logger.log(`Checking for alerts at ${targetTimeUTC}`);

    // Build query for alerts that should run now
    const query: any = {
      isActive: true,
      hour24UTC: targetTimeUTC,
    };

    // Add frequency-specific conditions
    const frequencyConditions = [];

    // Daily alerts
    frequencyConditions.push({ frequency: 'Daily' });

    // Weekly alerts (run once per week on the same day)
    if (currentDay === 1) {
      // Monday
      frequencyConditions.push({ frequency: 'Weekly' });
    }

    // Custom alerts
    frequencyConditions.push({
      frequency: 'Custom',
      daysOfWeek: { $in: [currentDayName] },
    });

    query.$or = frequencyConditions;

    const alerts = await this.alertModel.find(query).exec();

    this.logger.log(`Query matched ${alerts.length} alerts`);
    alerts.forEach((alert) => {
      this.logger.log(
        `- Alert ${alert._id}: ${alert.alertType} (${alert.frequency})`,
      );
    });

    return alerts;
  }

  private async processAlert(alert: AlertDocument, runTime: Date) {
    // this.logger.log(`🔍 Processing alert ${alert._id} (${alert.alertType})`);

    try {
      for (const propertyId of alert.properties) {
        await this.checkProperty(alert, propertyId, runTime);
      }
    } catch (error) {
      this.logger.error(`Error processing alert ${alert._id}:`, error);
    }
  }

  private async checkProperty(
    alert: AlertDocument,
    propertyId: string,
    runTime: Date,
  ) {
    try {
      let result: {
        status: LogStatus;
        actualValue?: number;
        expectedValue?: number;
        delta?: number;
        errorMessage?: string;
      };
      this.logger.log(
        `🔍 Checking property ${propertyId} for alert ${alert._id} (${alert.alertType})`,
      );
      const property = await this.listingModel
        .findOne({ externalListingId: propertyId })
        .exec();
      if (!property) return;
      switch (alert.alertType) {
        case AlertType.VACANCY_MISMATCH:
          result = await this.checkVacancyMismatch(
            propertyId,
            alert.threshold,
            alert.range,
          );
          break;
        case AlertType.VACANCY_MISMATCH_WEEKENDS:
          result = await this.checkVacancyMismatch(
            propertyId,
            alert.threshold,
            alert.range,
            'weekends',
          );
          break;
        case AlertType.VACANCY_MISMATCH_WEEKDAYS:
          result = await this.checkVacancyMismatch(
            propertyId,
            alert.threshold,
            alert.range,
            'weekdays',
          );
          break;
        case AlertType.VACANCY_MISMATCH_EVENTS:
          result = await this.checkVacancyMismatch(
            propertyId,
            alert.threshold,
            alert.range,
            'events',
          );
          break;
        case AlertType.VACANCY_MISMATCH_NON_EVENTS:
          result = await this.checkVacancyMismatch(
            propertyId,
            alert.threshold,
            alert.range,
            'nonEvents',
          );
          break;
        case AlertType.BOOKING_VELOCITY:
          result = await this.checkBookingVelocity(propertyId, alert.range);
          break;
        default:
          this.logger.warn(`Unknown alert type: ${alert.alertType}`);
          return;
      }
      this.logger.log(
        `📝 Logged result for property ${propertyId}: ${result.status}`,
      );

      await this.logAlertResult(alert, propertyId, runTime, result);

      if (result.status === LogStatus.FAILED) {
        this.logger.warn(
          `🚨 Alert triggered for property ${propertyId}: ${alert.alertType}`,
        );
        await this.sendAlertNotification(alert, propertyId, result);
      }
    } catch (error) {
      this.logger.error(
        `Error checking property ${propertyId} for alert ${alert._id}:`,
        error,
      );

      await this.logAlertResult(alert, propertyId, runTime, {
        status: LogStatus.ERROR,
        errorMessage: error.message || 'Unknown error occurred',
      });
    }
  }

  private async checkVacancyMismatch(
    propertyId: string,
    threshold: number,
    range: number = 60,
    condition: 'all' | 'weekends' | 'weekdays' | 'events' | 'nonEvents' = 'all',
  ): Promise<{
    status: LogStatus;
    actualValue?: number;
    expectedValue?: number;
    delta?: number;
  }> {
    // Get the date range for the next {range} days
    const today = new Date();
    const endDate = new Date(today);
    endDate.setDate(today.getDate() + range);

    const startDate = today.toISOString().split('T')[0];
    const endDateStr = endDate.toISOString().split('T')[0];

    // Construct the condition part of the query based on the passed condition
    let conditionQuery = '';
    switch (condition) {
      case 'weekends':
        conditionQuery = 'AND br.dow > 0';
        break;
      case 'weekdays':
        conditionQuery = 'AND br.dow <= 0';
        break;
      case 'events':
        conditionQuery = 'AND br.event > 0';
        break;
      case 'nonEvents':
        conditionQuery = 'AND br.event <= 0';
        break;
      case 'all':
      default:
        conditionQuery = '';
        break;
    }

    // Construct the query to only fetch pct_vacant and expected_pct_vacant for the next {range} days
    const query = `
    SELECT 
      s.pct_vacant,
      s.expected_pct_vacant
    FROM booked_rates br
    LEFT JOIN summary s ON br.id_booked_rates = s.id_summary
    LEFT JOIN mongo_listings ml ON br.multiunit_id = ml.multiunit_id
    WHERE br.multiunit_id = '${propertyId}' 
    ${conditionQuery}
    AND br.date BETWEEN '${startDate}' AND '${endDateStr}'
    ORDER BY br.date DESC
  `;

    // Fetch the data for the next {range} days
    const results = await this.dataSource.query(query);

    let sumActualVacancy = 0;
    let sumExpectedVacancy = 0;

    results.forEach((row) => {
      sumActualVacancy += row.pct_vacant;
      sumExpectedVacancy += row.expected_pct_vacant;
    });

    const actualVacancyRate = sumActualVacancy / results.length;
    const expectedVacancyRate = sumExpectedVacancy / results.length;

    // Calculate the delta between actual and expected vacancy rate
    const delta = Math.abs(actualVacancyRate - expectedVacancyRate);

    // Determine the status based on the delta and threshold
    const status = delta > threshold ? LogStatus.FAILED : LogStatus.PASSED;

    // Log the result for debugging
    this.logger.log(
      `Vacancy check for ${propertyId}: actual=${actualVacancyRate}%, expected=${expectedVacancyRate}%, delta=${delta}%, threshold=${threshold}% -> ${status}`,
    );

    return {
      status,
      actualValue: actualVacancyRate,
      expectedValue: expectedVacancyRate,
      delta,
    };
  }

  private async checkBookingVelocity(
    propertyId: string,
    range: number = 7,
  ): Promise<{
    status: LogStatus;
    actualValue?: number;
    expectedValue?: number;
    delta?: number;
  }> {
    const today = new Date();
    const endDate = new Date(today);
    endDate.setDate(today.getDate() - 1);

    const startDate = new Date(endDate);
    startDate.setDate(endDate.getDate() - range);

    const startDateStr = startDate.toISOString().split('T')[0];
    const endDateStr = endDate.toISOString().split('T')[0];

    const query = `
    SELECT 
      br.multiunit_id,
      br.max_capacity,
      s.nights_created_unit,
      DATE_FORMAT(br.date, '%Y-%m-%d') AS date
    FROM booked_rates br
    LEFT JOIN summary s ON br.id_booked_rates = s.id_summary
    WHERE br.multiunit_id = '${propertyId}' 
    AND br.date BETWEEN '${startDateStr}' AND '${endDateStr}'
  `;

    try {
      const results = await this.dataSource.query(query);

      if (results.length === 0) {
        this.logger.warn(
          `No data found for property ${propertyId} in date range ${startDateStr} to ${endDateStr}`,
        );
        return {
          status: LogStatus.ERROR,
          actualValue: 0,
          expectedValue: 1,
          delta: 1,
        };
      }

      let totalNightsCreated = 0;
      let totalNightsAvailable = 0;

      results.forEach((row) => {
        totalNightsCreated += row.nights_created_unit || 0;
        totalNightsAvailable += row.max_capacity || 0;
      });

      const actualVelocity =
        totalNightsAvailable > 0
          ? totalNightsCreated / totalNightsAvailable
          : 0;

      const expectedVelocity = 1;

      const delta = Math.abs(expectedVelocity - actualVelocity);

      // Pass if actual velocity >= 0.8, fail otherwise
      // Use a small epsilon to handle floating point precision issues
      const threshold = 0.8;
      const epsilon = 0.0001;
      const status =
        actualVelocity >= threshold - epsilon
          ? LogStatus.PASSED
          : LogStatus.FAILED;

      this.logger.log(
        `Velocity check for ${propertyId} (${startDateStr} to ${endDateStr}): ` +
          `actual=${actualVelocity.toFixed(3)}, expected=${expectedVelocity.toFixed(
            3,
          )}, delta=${delta.toFixed(3)}, threshold=0.8 -> ${status}`,
      );

      return {
        status,
        actualValue: actualVelocity,
        expectedValue: expectedVelocity,
        delta,
      };
    } catch (error) {
      this.logger.error(
        `Error calculating velocity for property ${propertyId}:`,
        error,
      );
      return {
        status: LogStatus.ERROR,
        actualValue: 0,
        expectedValue: 1,
        delta: 1,
      };
    }
  }

  private async logAlertResult(
    alert: AlertDocument,
    propertyId: string,
    runTime: Date,
    result: {
      status: LogStatus;
      actualValue?: number;
      expectedValue?: number;
      delta?: number;
      errorMessage?: string;
    },
  ) {
    const alertLog = new this.alertLogModel({
      alertId: alert._id,
      alertType: alert.alertType,
      runAt: runTime,
      propertyId,
      status: result.status,
      actualValue: result.actualValue,
      expectedValue: result.expectedValue,
      delta: result.delta,
      errorMessage: result.errorMessage,
      isResolved: false,
    });

    await alertLog.save();
    this.logger.log(
      `📝 Logged result for property ${propertyId}: ${result.status}`,
    );
  }

  private async sendAlertNotification(
    alert: AlertDocument,
    propertyId: string,
    result: { actualValue?: number; expectedValue?: number; delta?: number },
  ) {
    this.logger.log(
      `📧 Sending notification for alert ${alert._id}, property ${propertyId}`,
    );
  }

  private async processBulkAlerts(bulkAlerts: AlertDocument[], runTime: Date) {
    if (!bulkAlerts.length) {
      return;
    }

    const multiunitIds = bulkAlerts.flatMap((alert) => alert.properties || []);

    if (!multiunitIds.length) {
      this.logger.log('No properties found for bulk alerts');
      return;
    }

    const payload = {
      multiunit_ids: multiunitIds,
    };

    let response;

    try {
      response = await firstValueFrom(
        this.httpService.post<ExternalAlertsPriceResponse>(
          `${this.baseUrl}/get_alerts_price`,
          payload,
          {
            timeout: 20000,
            headers: {
              'Content-Type': 'application/json',
            },
          },
        ),
      );
    } catch (error) {
      this.logger.error('Error calling external pricing alerts api', error);
      return;
    }

    if (!response?.data?.alerts) {
      this.logger.error('External API error: pricing alerts not found');
      return;
    }

    const externalAlerts = response.data.alerts;

    for (const alert of bulkAlerts) {
      const alertTypeData = externalAlerts[alert.alertType];

      if (!alertTypeData) {
        this.logger.log(
          `No external data found for bulk alert type ${alert.alertType}`,
        );
        continue;
      }

      for (const propertyId of alert.properties) {
        const propertyData = alertTypeData[propertyId];

        if (!propertyData) {
          this.logger.log(
            `No external data for alert type ${alert.alertType}, property ${propertyId}`,
          );
          continue;
        }

        const actualValue = propertyData.actual_value;
        const expectedValue = propertyData.expected;

        // Your rule
        const status =
          actualValue <= expectedValue ? LogStatus.PASSED : LogStatus.FAILED;

        const delta = actualValue - expectedValue;

        const result = {
          status,
          actualValue,
          expectedValue,
          delta,
          errorMessage: propertyData.base_msg,
        };

        await this.logAlertResult(alert, propertyId, runTime, result);

        if (status === LogStatus.FAILED) {
          this.logger.warn(
            `Bulk alert triggered for property ${propertyId}, type ${alert.alertType}. ` +
              `actual=${actualValue}, expected=${expectedValue}, delta=${delta}`,
          );

          await this.sendAlertNotification(alert, propertyId, {
            actualValue,
            expectedValue,
            delta,
          });
        }
      }
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_2AM, {
    name: 'Daily Pricing Snapshots',
    timeZone: 'UTC',
  })
  async generateDailyPricingSnapshots() {
    const now = new Date();
    const options: any = {
      weekday: 'long',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short',
    };

    const localTime = now.toLocaleString('en-US', options);
    const utcTime = now.toLocaleString('en-US', {
      ...options,
      timeZone: 'UTC',
    });

    this.logger.log(`📊 Daily Pricing Snapshots Cron Job fired at:`);
    this.logger.log(`   Local: ${localTime}`);
    this.logger.log(`   UTC:   ${utcTime}`);

    try {
      await this.marketService.generateDailySnapshots();
      this.logger.log(`✅ Daily pricing snapshots generated successfully`);
    } catch (error) {
      this.logger.error('❌ Error generating daily pricing snapshots:', error);
    }
  }

  @Cron(CronExpression.EVERY_WEEK, {
    name: 'Weekly Snapshot Cleanup',
    timeZone: 'UTC',
  })
  async cleanupOldSnapshots() {
    const now = new Date();
    const options: any = {
      weekday: 'long',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short',
    };

    const localTime = now.toLocaleString('en-US', options);
    const utcTime = now.toLocaleString('en-US', {
      ...options,
      timeZone: 'UTC',
    });

    this.logger.log(`🧹 Weekly Snapshot Cleanup Cron Job fired at:`);
    this.logger.log(`   Local: ${localTime}`);
    this.logger.log(`   UTC:   ${utcTime}`);

    try {
      await this.marketService.cleanupOldSnapshots(90); // Keep 90 days of snapshots
      this.logger.log(`✅ Old snapshots cleaned up successfully`);
    } catch (error) {
      this.logger.error('❌ Error cleaning up old snapshots:', error);
    }
  }

  @Cron('0 2 * * *', {
    name: 'Update Embeddings',
    timeZone: 'UTC',
  })
  async updateEmbeddings() {
    this.logger.log(`🔄 Starting embeddings update cron job`);

    try {
      const result = await this.embeddingsService.updateStaleEmbeddings();
      this.logger.log(
        `✅ Embeddings update completed: ${result.updated} updated, ${result.errors} errors`,
      );
    } catch (error) {
      this.logger.error('❌ Error updating embeddings:', error);
    }
  }

  @Cron(CronExpression.EVERY_HOUR, {
    name: 'Update Review Ratings',
    timeZone: 'UTC',
  })
  async updateReviewRatings() {
    this.logger.log(`⭐ Starting review ratings update cron job`);

    try {
      const updatedCount =
        await this.reviewsService.updateRatingsForNewReviews();
      if (updatedCount > 0) {
        this.logger.log(
          `✅ Review ratings update completed: ${updatedCount} reviews updated`,
        );
      } else {
        this.logger.log(
          `✅ Review ratings update completed: No new reviews to update`,
        );
      }
    } catch (error) {
      this.logger.error('❌ Error updating review ratings:', error);
    }
  }

  @Cron(CronExpression.EVERY_30_MINUTES, {
    name: 'Check Negative Reviews for Auto-Tasks',
    timeZone: 'UTC',
  })
  async checkNegativeReviewsForAutoTasks() {
    this.logger.log(
      `🔍 Checking for new negative reviews to trigger auto-tasks`,
    );

    try {
      // Find reviews created in the last 2 hours with ratings < 5
      // This ensures we catch reviews even if the cron job was down
      const twoHoursAgo = new Date();
      twoHoursAgo.setHours(twoHoursAgo.getHours() - 2);

      const query = `
        SELECT 
          r.reservation_id,
          r.overall,
          r.ratings,
          r.body,
          r.createdDateTime,
          res.date_from,
          res.date_to,
          CONCAT(COALESCE(res.name, ''), ' ', COALESCE(res.sur_name, '')) as guest_name,
          res.channel_name as source,
          ch.channel_name,
          aa.building,
          c.city as city
        FROM reviews r
        LEFT JOIN reservations res ON r.reservation_id = res.reservation_id
        INNER JOIN apartment_attributes aa ON res.property_id = aa.internal_name
        LEFT JOIN channels ch ON res.channel_name = ch.channel_name
        LEFT JOIN buildings b ON b.building_name = aa.building
        LEFT JOIN cities c ON b.city = c.city
        WHERE r.ratings IS NOT NULL 
        AND r.createdDateTime >= ?
        ORDER BY r.createdDateTime DESC
      `;

      const negativeReviews = await this.dataSource.query(query, [twoHoursAgo]);
      if (negativeReviews.length === 0) {
        this.logger.log(`No new negative reviews found in the last 2 hours`);
        return;
      }

      this.logger.log(
        `Found ${negativeReviews.length} negative review(s) to process`,
      );

      let triggeredCount = 0;
      let skippedCount = 0;

      for (const review of negativeReviews) {
        try {
          // Check if we've already processed this review
          // Look for ANY successful trigger execution for this reservation_id
          // This prevents duplicate task creation when cron runs multiple times
          const executionCheck = await this.dataSource.query(
            `
            SELECT COUNT(*) as count, MAX(executed_at) as last_execution
            FROM task_intelligence_executions
            WHERE JSON_EXTRACT(trigger_data, '$.reservation_id') = ?
            AND execution_status IN ('success', 'partial')
            AND executed_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
            `,
            [review.reservation_id],
          );

          if (executionCheck[0].count > 0) {
            this.logger.log(
              `⏭️  Skipping ${review.reservation_id} - tasks already created on ${executionCheck[0].last_execution}`,
            );
            skippedCount++;
            continue;
          }

          // Trigger the event
          const result = await this.intelligenceTriggerService.processEvent({
            event: TriggerEvent.REVIEW_NEGATIVE,
            data: {
              reservation_id: review.reservation_id,
              overall_rating: review.ratings || review.overall,
              source: review.source || 'Unknown',
              channel_name: review.channel_name || 'unknown', // Add channel name for condition checking
              ratings: review.ratings,
              body: review.body,
              guest_name: review.guest_name,
              date_from: review.date_from,
              date_to: review.date_to,
              building: review.building,
              city: review.city,
              createdDateTime: review.createdDateTime,
            },
          });

          if (result.triggers_executed > 0) {
            this.logger.log(
              `✅ Triggered auto-tasks for reservation ${review.reservation_id} (Rating: ${review.ratings})`,
            );
            triggeredCount++;
          }
        } catch (error) {
          this.logger.error(
            `Error processing review ${review.reservation_id}:`,
            error,
          );
        }
      }

      this.logger.log(
        `✅ Negative review check completed: ${triggeredCount} triggered, ${skippedCount} skipped`,
      );
    } catch (error) {
      this.logger.error('❌ Error checking negative reviews:', error);
    }
  }

  @Cron(CronExpression.EVERY_12_HOURS, {
    name: 'Pricing Data Freshness Check',
    timeZone: 'UTC',
  })
  async checkPricingDataFreshness() {
    const now = new Date();
    const options: any = {
      weekday: 'long',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short',
    };

    const localTime = now.toLocaleString('en-US', options);
    const utcTime = now.toLocaleString('en-US', {
      ...options,
      timeZone: 'UTC',
    });

    this.logger.log(`🔍 Pricing Data Freshness Check Cron Job fired at:`);
    this.logger.log(`   Local: ${localTime}`);
    this.logger.log(`   UTC:   ${utcTime}`);

    try {
      const query = `
        WITH multiunit_ids AS (
          SELECT DISTINCT multiunit_id 
          FROM multiunit_attributes
          WHERE multi_show_admin_portal = 1
        ),
        last_mods AS (
          SELECT 
            m.multiunit_id,
            (SELECT MAX(last_modified) FROM los_pricing WHERE multiunit_id = m.multiunit_id) as los_pricing_last_mod,
            (SELECT MAX(last_modified) FROM nightly_prices WHERE multiunit_id = m.multiunit_id) as nightly_prices_last_mod,
            (SELECT MAX(last_modified) FROM fspPricingMelted WHERE property_id = m.multiunit_id) as fspPricingMelted_last_mod,
            (SELECT MAX(last_modified) FROM summary WHERE multiunit_id = m.multiunit_id) as summary_last_mod
          FROM multiunit_ids m
        ),
        with_oldest AS (
          SELECT 
            *,
            LEAST(
              COALESCE(los_pricing_last_mod, '1900-01-01'),
              COALESCE(nightly_prices_last_mod, '1900-01-01'),
              COALESCE(fspPricingMelted_last_mod, '1900-01-01'),
              COALESCE(summary_last_mod, '1900-01-01')
            ) as oldest_last_mod
          FROM last_mods
        )
        SELECT 
          multiunit_id,
          los_pricing_last_mod,
          nightly_prices_last_mod,
          fspPricingMelted_last_mod,
          summary_last_mod,
          oldest_last_mod,
          CASE 
            WHEN TIMESTAMPDIFF(HOUR, LEAST(
              COALESCE(los_pricing_last_mod, NOW()),
              COALESCE(nightly_prices_last_mod, NOW()),
              COALESCE(fspPricingMelted_last_mod, NOW()),
              COALESCE(summary_last_mod, NOW())
            ), NOW()) > 24 THEN 'ALERT'
            ELSE 'OK'
          END as status
        FROM with_oldest
        ORDER BY oldest_last_mod ASC
      `;

      const results = await this.dataSource.query(query);

      // Filter only ALERT status items
      const alertItems = results.filter((item: any) => item.status === 'ALERT');

      if (alertItems.length === 0) {
        this.logger.log(
          `✅ All pricing data is fresh (no items older than 24 hours)`,
        );
        return;
      }

      this.logger.warn(
        `⚠️ Found ${alertItems.length} multiunit(s) with pricing data older than 24 hours`,
      );

      // Build Slack message
      let message = `🚨 *Pricing Data Freshness Alert*\n\n`;
      message += `Found *${alertItems.length}* multiunit(s) with pricing data older than 24 hours:\n\n`;

      for (const item of alertItems) {
        message += `*Multiunit ID: ${item.multiunit_id}*\n`;

        const staleFields: string[] = [];

        // Check each field and identify which ones are stale
        if (item.los_pricing_last_mod) {
          const lastMod = new Date(item.los_pricing_last_mod);
          const hoursDiff =
            (now.getTime() - lastMod.getTime()) / (1000 * 60 * 60);
          if (hoursDiff > 24) {
            staleFields.push(`los_pricing (${hoursDiff.toFixed(1)}h old)`);
          }
        } else {
          staleFields.push('los_pricing (never updated)');
        }

        if (item.nightly_prices_last_mod) {
          const lastMod = new Date(item.nightly_prices_last_mod);
          const hoursDiff =
            (now.getTime() - lastMod.getTime()) / (1000 * 60 * 60);
          if (hoursDiff > 24) {
            staleFields.push(`nightly_prices (${hoursDiff.toFixed(1)}h old)`);
          }
        } else {
          staleFields.push('nightly_prices (never updated)');
        }

        if (item.fspPricingMelted_last_mod) {
          const lastMod = new Date(item.fspPricingMelted_last_mod);
          const hoursDiff =
            (now.getTime() - lastMod.getTime()) / (1000 * 60 * 60);
          if (hoursDiff > 24) {
            staleFields.push(`fspPricingMelted (${hoursDiff.toFixed(1)}h old)`);
          }
        } else {
          staleFields.push('fspPricingMelted (never updated)');
        }

        if (item.summary_last_mod) {
          const lastMod = new Date(item.summary_last_mod);
          const hoursDiff =
            (now.getTime() - lastMod.getTime()) / (1000 * 60 * 60);
          if (hoursDiff > 24) {
            staleFields.push(`summary (${hoursDiff.toFixed(1)}h old)`);
          }
        } else {
          staleFields.push('summary (never updated)');
        }

        message += `Stale fields: ${staleFields.join(', ')}\n`;
        message += `Oldest last modified: ${item.oldest_last_mod || 'N/A'}\n\n`;
      }

      // Send Slack notification
      await this.notificationsService.sendMessageToChannel(
        message,
        'slack-notification-test',
      );

      this.logger.log(
        `✅ Pricing data freshness check completed and alert sent to Slack`,
      );
    } catch (error) {
      this.logger.error('❌ Error checking pricing data freshness:', error);

      // Send error notification to Slack
      try {
        const errorMessage =
          error instanceof Error ? error.message : String(error);
        await this.notificationsService.sendMessageToChannel(
          `❌ Error in pricing data freshness check: ${errorMessage}`,
          'slack-notification-test',
        );
      } catch (slackError) {
        this.logger.error(
          'Failed to send error notification to Slack:',
          slackError,
        );
      }
    }
  }
}
