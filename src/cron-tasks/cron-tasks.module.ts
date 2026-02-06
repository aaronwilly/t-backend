// ===== CRON TASKS MODULE =====
import { Module } from '@nestjs/common';
import { CronTasksService } from './cron-tasks.service';
import { CronTasksController } from './cron-tasks.controller';
import { CronTaskService } from './task.service';
import { CleaningTaskCheckerService } from './cleaning-task-checker.service';
import { MongooseModule } from '@nestjs/mongoose';
import { HttpModule } from '@nestjs/axios';

// Import modules
import { PmsModule } from 'src/pms/pms.module';
import { UsersModule } from 'src/users/users.module';
import { ApikeyModule } from 'src/apikey/apikey.module';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { MarketModule } from 'src/market/market.module';
import { CleaningAssignmentsModule } from '../cleaning-assignments/cleaning-assignments.module';

// Schema imports
import { Listing, ListingSchema } from 'src/pms/schemas/listing.schema';
import {
  Reservation,
  ReservationSchema,
} from 'src/pms/schemas/reservation.schema';
import { ApiKey, ApiKeySchema } from 'src/apikey/schemas/apikey.schema';
import {
  MultiUnitPricing,
  MultiUnitPricingSchema,
} from 'src/market/schemas/multiunit-pricing.schema';
import { City, CitySchema } from 'src/pms/schemas/city.schema';
import {
  ReservationMelted,
  ReservationMeltedSchema,
} from 'src/pms/schemas/reservation-melted.schema';
import {
  ScrapeRequest,
  ScrapeRequestSchema,
} from 'src/scrapers/schemas/scrape-request.schema';
import {
  ScraperException,
  ScraperExceptionSchema,
} from 'src/scrapers/schemas/scraper-exception.schema';
import { Log, LogSchema } from 'src/pms/schemas/logs.schema';
import {
  TwoFASession,
  TwoFASessionSchema,
} from 'src/pms/schemas/two-fa-session.schema';
import {
  DirectPmsAccess,
  DirectPmsAccessSchema,
} from 'src/pms/schemas/direct-pms-access.schema';
import { User, UserSchema } from 'src/users/schemas/user.schema';
import {
  CompetitorListing,
  CompetitorListingSchema,
} from 'src/pms/schemas/competitor-listing.schema';
import {
  RankHistory,
  RankHistorySchema,
} from 'src/pms/schemas/rank-history.schema';
import {
  PricingParams,
  PricingParamsSchema,
} from 'src/market/schemas/price-params.schema';
import { CustomHyatusModule } from 'src/custom-hyatus/custom-hyatus.module';
import { CalendarModule } from 'src/calendar/calendar.module';
import { Alert, AlertSchema } from 'src/alerts/schemas/alert.schema';
import { AlertLog, AlertLogSchema } from 'src/alerts/schemas/alert-log.schema';
import { ZendeskCitiesModule } from 'src/zendesk-cities/zendesk-cities.module';
import { ZendeskKeycafeModule } from 'src/zendesk-keycafe/zendesk-keycafe.module';
import { EmbeddingsModule } from 'src/embeddings/embeddings.module';
import { ZendeskContactsModule } from 'src/zendesk-contacts/zendesk-contacts.module';
import { ReviewsModule } from 'src/reviews/reviews.module';
import { S3UploadService } from 'src/tasks/services/s3-upload.service';
import { TasksModule } from 'src/tasks/tasks.module';
import { RequirementsTemplatesModule } from 'src/requirements-templates/requirements-templates.module';
import { TasksService } from 'src/tasks/tasks.service';
import { MobileNotificationsService } from 'src/mobile-notifications/mobile-notifications.service';
import { FcmToken } from 'src/mobile-notifications/entities/fcm-token.entity';
import { NotificationPreference } from 'src/mobile-notifications/entities/notification-preference.entity';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PushNotification } from 'src/mobile-notifications/entities';
import { CheckoutCleaningCompletionService } from 'src/tasks/services/checkout-cleaning-completion.service';

@Module({
  imports: [
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
    MongooseModule.forFeature(
      [
        { name: Listing.name, schema: ListingSchema },
        { name: Reservation.name, schema: ReservationSchema },
        { name: ApiKey.name, schema: ApiKeySchema },
        { name: MultiUnitPricing.name, schema: MultiUnitPricingSchema },
        { name: City.name, schema: CitySchema },
        { name: ReservationMelted.name, schema: ReservationMeltedSchema },
        { name: ScrapeRequest.name, schema: ScrapeRequestSchema },
        { name: ScraperException.name, schema: ScraperExceptionSchema },
        { name: Log.name, schema: LogSchema },
        { name: TwoFASession.name, schema: TwoFASessionSchema },
        { name: DirectPmsAccess.name, schema: DirectPmsAccessSchema },
        { name: User.name, schema: UserSchema },
        { name: CompetitorListing.name, schema: CompetitorListingSchema },
        { name: RankHistory.name, schema: RankHistorySchema },
        { name: PricingParams.name, schema: PricingParamsSchema },
        { name: Alert.name, schema: AlertSchema },
        { name: AlertLog.name, schema: AlertLogSchema },
      ],
      'listings',
    ),
    TypeOrmModule.forFeature([
      FcmToken,
      PushNotification,
      NotificationPreference,
    ]),
    PmsModule,
    UsersModule,
    ApikeyModule,
    NotificationsModule,
    MarketModule,
    CustomHyatusModule,
    CalendarModule,
    ZendeskCitiesModule,
    ZendeskKeycafeModule,
    CleaningAssignmentsModule,
    EmbeddingsModule,
    ZendeskContactsModule,
    ReviewsModule,
    TasksModule,
    RequirementsTemplatesModule,
    TasksModule,
  ],
  controllers: [CronTasksController],
  providers: [
    CronTasksService,
    CronTaskService,
    CleaningTaskCheckerService,
    TasksService,
    S3UploadService,
    MobileNotificationsService,
    CheckoutCleaningCompletionService,
  ],
  exports: [CronTasksService, CronTaskService, CleaningTaskCheckerService],
})
export class CronTasksModule {}
