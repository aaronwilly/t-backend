import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { MongooseModule } from '@nestjs/mongoose';
import { keys } from './configs/keys';
import { ConfigModule } from '@nestjs/config';
import { ApikeyModule } from './apikey/apikey.module';
import { PmsModule } from './pms/pms.module';
import { ZendeskApiModule } from './zendesk-api/zendesk-api.module';
import { ZendeskCommentsModule } from './zendesk-comments/zendesk-comments.module';
import { ZendeskUserModule } from './zendesk-user/zendesk-user.module';
import { ScheduleModule } from '@nestjs/schedule';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { CronTasksModule } from './cron-tasks/cron-tasks.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ZendeskTicketsModule } from './zendesk-tickets/zendesk-tickets.module';
import { FormsModule } from './forms/forms.module';
import { ScrapersModule } from './scrapers/scrapers.module';
import { MarketModule } from './market/market.module';
import { ReservationHistoryModule } from './reservation-history/reservation-history.module';
import { AdminModule } from './admin/admin.module';
import { ZendeskKeycafeModule } from './zendesk-keycafe/zendesk-keycafe.module';
import { ZendeskApartmentViewModule } from './zendesk-apartment-view/zendesk-apartment-view.module';
import { ZendeskReservationModule } from './zendesk-reservation/zendesk-reservation.module';
import { ZendeskUnitsModule } from './zendesk-units/zendesk-units.module';
import { NotificationsModule } from './notifications/notifications.module';
import { LoggingMiddleware } from './logging.middleware';
import { ZendeskBuildingPortalModule } from './zendesk-building-portal/zendesk-building-portal.module';
import { ZendeskListingModule } from './zendesk-listing/zendesk-listing.module';
import { ZendeskUserManagementModule } from './zendesk-user-management/zendesk-user-management.module';
import { MobileNotificationsModule } from './mobile-notifications/mobile-notifications.module';
import { CalendarModule } from './calendar/calendar.module';
import { CustomHyatusModule } from './custom-hyatus/custom-hyatus.module';
import { AlertsModule } from './alerts/alerts.module';
import { FriendsFamilyModule } from './friends-family/friends-family.module';
import { ZendeskItemsModule } from './zendesk-items/zendesk-items.module';
import { ZendeskCitiesModule } from './zendesk-cities/zendesk-cities.module';
import { ZendeskLogsModule } from './zendesk-logs/zendesk-logs.module';
import { TasksModule } from './tasks/tasks.module';
import { RequirementsTemplatesModule } from './requirements-templates/requirements-templates.module';
import { TeamModule } from './team/team.module';
import { PaymentsModule } from './payments/payments.module';
import { CleaningAssignmentsModule } from './cleaning-assignments/cleaning-assignments.module';
import { ZendeskFactsModule } from './zendesk-facts/zendesk-facts.module';
import { WebhookModule } from './stripe-webhook/stripe-webhook.module';
import { SearchModule } from './search/search.module';
import { RentalsUnitedModule } from './rentals-united/rentals-united.module';
import { GuestClaimsModule } from './guest-claims/guest-claims.module';
import { ZendeskFastapiModule } from './zendesk-fastapi/zendesk-fastapi.module';
import { ReviewsModule } from './reviews/reviews.module';
import { FeedbacksModule } from './feedbacks/feedbacks.module';
import { RedisModule } from './redis/redis.module';
import { QueuesModule } from './queues/queues.module';
import { CommentsModule } from './comments/comments.module';
import { ZendeskContactsModule } from './zendesk-contacts/zendesk-contacts.module';
import { MenuModule } from './menu/menu.module';
import { TaskVisualizationModule } from './task-visualisation/task-visualisation.module';
import { AutoMessagesModule } from './auto-messages/auto-messages.module';
import { MessageTemplatesModule } from './message-templates/message-templates.module';
import { ConnectionMonitorService } from './utils/connection-monitor.service';
import { DatabaseCleanupService } from './utils/database-cleanup.service';
import { TaskAutomationModule } from './task-automation/task-automation.module';
import { ScheduledMessagesModule } from './scheduled-messages/scheduled-messages.module';
import { RecommendationsModule } from './recommendations/recommendations.module';
import { AgentTicketsModule } from './agent-tickets/agent-tickets.module';
import { PropertyHierarchyModule } from './buildings/property-hierarchy.module';
import { ChangeLogsModule } from './change-logs/change-logs.module';
import { ApartmentViewsModule } from './apartment-views/apartment-views.module';
import { BanlistModule } from './banlist/banlist.module';
import { AgentAnalyticsModule } from './agent-analytics/agent-analytics.module';
import { AIConversationsModule } from './ai-conversations/ai-conversations.module';
import { ConversationSummariesModule } from './conversation-summaries/conversation-summaries.module';
import { RecommendationThemesModule } from './recommendation-themes/recommendation-themes.module';
import { AiAnalysisModule } from './ai-analysis/ai-analysis.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    MongooseModule.forRoot(keys.mongoURIListings, {
      connectionName: 'listings',
      // ⚡ MongoDB CONNECTION POOL CONFIGURATION
      maxPoolSize: 10, // Max number of connections (default is 100, reduced for better control)
      minPoolSize: 2, // Min connections to maintain
      maxIdleTimeMS: 600000, // Close idle connections after 10 minutes
      waitQueueTimeoutMS: 60000, // Wait 60 seconds for connection from pool
      serverSelectionTimeoutMS: 30000, // 30 seconds to select a server
      socketTimeoutMS: 60000, // 60 seconds for socket operations
      connectTimeoutMS: 30000, // 30 seconds to establish connection
      retryWrites: true,
      retryReads: true,
    }),
    MongooseModule.forRoot(keys.mongoURIZendesk, {
      connectionName: 'zendesk',
      // ⚡ MongoDB CONNECTION POOL CONFIGURATION
      maxPoolSize: 10,
      minPoolSize: 2,
      maxIdleTimeMS: 600000,
      waitQueueTimeoutMS: 60000,
      serverSelectionTimeoutMS: 30000,
      socketTimeoutMS: 60000,
      connectTimeoutMS: 30000,
      retryWrites: true,
      retryReads: true,
    }),
    TypeOrmModule.forRoot({
      ...keys.zendeskReservation,
      type: 'mysql',
    }),
    UsersModule,
    AuthModule,
    ApikeyModule,
    PmsModule,
    ZendeskApiModule,
    ZendeskCommentsModule,
    ZendeskUserModule,
    CommentsModule,
    ScheduleModule.forRoot(),
    EventEmitterModule.forRoot({
      wildcard: true, // Allows patterns like 'review.*'
      delimiter: '.', // Use dots for event names
      maxListeners: 20,
      verboseMemoryLeak: true,
      ignoreErrors: false,
    }),
    TasksModule, // Must load BEFORE CronTasksModule so event listeners are ready
    CronTasksModule,
    ZendeskTicketsModule,
    FormsModule,
    ScrapersModule,
    MarketModule,
    ReservationHistoryModule,
    AdminModule,
    ZendeskKeycafeModule,
    ZendeskApartmentViewModule,
    ZendeskReservationModule,
    ZendeskUnitsModule,
    NotificationsModule,
    MobileNotificationsModule,
    ZendeskBuildingPortalModule,
    ZendeskListingModule,
    ZendeskUserManagementModule,
    CalendarModule,
    CustomHyatusModule,
    AlertsModule,
    FriendsFamilyModule,
    ZendeskItemsModule,
    ZendeskCitiesModule,
    ZendeskLogsModule,
    TasksModule,
    RequirementsTemplatesModule, // Temporarily disabled
    TeamModule,
    PaymentsModule,
    CleaningAssignmentsModule,
    ZendeskFactsModule,
    WebhookModule,
    SearchModule,
    RentalsUnitedModule,
    GuestClaimsModule,
    ZendeskFastapiModule,
    ReviewsModule,
    FeedbacksModule,
    RedisModule.forRoot(),
    QueuesModule,
    ZendeskContactsModule,
    MenuModule,
    TaskVisualizationModule,
    AutoMessagesModule,
    MessageTemplatesModule,
    TaskAutomationModule,
    ScheduledMessagesModule,
    RecommendationsModule,
    AgentTicketsModule,
    PropertyHierarchyModule,
    ChangeLogsModule,
    ApartmentViewsModule,
    BanlistModule,
    AgentAnalyticsModule,
    AIConversationsModule,
    ConversationSummariesModule,
    RecommendationThemesModule,
    AiAnalysisModule,
  ],
  controllers: [AppController],
  providers: [AppService, ConnectionMonitorService, DatabaseCleanupService],
})
export class AppModule implements NestModule {
  constructor(private dataSource: DataSource) {}
  configure(consumer: MiddlewareConsumer) {
    // consumer.apply(RawBodyMiddleware).forRoutes('webhook');
    consumer.apply(LoggingMiddleware).forRoutes('*');
  }
}
