import { Module, forwardRef } from '@nestjs/common';
import { ZendeskCommentsController } from './zendesk-comments.controller';
import { ZendeskApiModule } from 'src/zendesk-api/zendesk-api.module';
import { ZendeskApiService } from 'src/zendesk-api/zendesk-api.service';
import { ZendeskCommentsUpdateService } from './zendesk-comments-update.service';
import { HttpModule } from '@nestjs/axios';
import { ZendeskUserService } from 'src/zendesk-user/zendesk-user.service';
import { MongooseModule } from '@nestjs/mongoose';
import {
  ZendeskUser,
  ZendeskUserSchema,
} from 'src/zendesk-user/schemas/zendesk-users.schema';
import {
  Contact,
  ContactSchema,
} from 'src/zendesk-contacts/schemas/contact.schema';
import {
  ZendeskComment,
  ZendeskCommentSchema,
} from './schemas/zendesk-comments.schema';
import {
  ZendeskTicket,
  ZendeskTicketSchema,
} from './schemas/zendesk-tickets.schema';
import { ZendeskCommentsAiService } from './zendesk-comments-ai.service';
import { ZendeskCommentsService } from './zendesk-comments.service';
import { ZendeskCommentsAIAssistantController } from './zendesk-comments-ai-assistant.controller';
import { ZendeskCommentsAIAssistantService } from './zendesk-comments-ai-assistant.service';
import {
  ZendeskCommentsAIAssistant,
  ZendeskCommentsAIAssistantSchema,
} from './schemas/zendesk-comments-ai-assistant.schema';
import { UsersService } from 'src/users/users.service';
import { User, UserSchema } from 'src/users/schemas/user.schema';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from 'src/auth/auth.service';
import {
  RequestDemoForm,
  RequestDemoFormSchema,
} from 'src/forms/schemas/request-demo-form.schema';
import { ZendeskCommentsAiSummaryService } from './zendesk-comments-ai-summary.service';
import { ZendeskCommentsAISearchService } from './zendesk-comment-ai-filter-search.service';
import { ZendeskCommentsAISearchController } from './zendesk-comments-ai-filter-search.controller';
import { ZendeskCommentsAIChatResponseService } from './zendesk-comments-ai-chat-response.service';
import { ZendeskCommentsNextResponseService } from './zendesk-comments-next-response.service';
import { ZendeskCommentsIframeTicketDetailsController } from './zendesk-comments-iframe-ticket-details.controller';
import { ZendeskCommentsIframeTicketDetailsService } from './zendesk-comments-iframe-ticket-details.service';
import { Log, LogSchema } from 'src/pms/schemas/logs.schema';
import { Listing, ListingSchema } from 'src/pms/schemas/listing.schema';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { QueuesModule } from 'src/queues/queues.module';
import { BreezewayService } from 'src/zendesk-cities/breezeway.service';
import { GuestyService } from 'src/pms/connectorServices/guesty.service';
import {
  Reservation,
  ReservationSchema,
} from 'src/pms/schemas/reservation.schema';
import {
  MultiUnitPricing,
  MultiUnitPricingSchema,
} from 'src/market/schemas/multiunit-pricing.schema';
import { City, CitySchema } from 'src/pms/schemas/city.schema';
import { ApiKey, ApiKeySchema } from 'src/apikey/schemas/apikey.schema';
import {
  ReservationMelted,
  ReservationMeltedSchema,
} from 'src/pms/schemas/reservation-melted.schema';
import { ZendeskContactsModule } from 'src/zendesk-contacts/zendesk-contacts.module';
import { TeamService } from 'src/team/team.service';
import { Team, TeamSchema } from 'src/team/schemas/team.schema';

@Module({
  imports: [
    ZendeskApiModule,
    forwardRef(() => ZendeskContactsModule),
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
    MongooseModule.forFeature(
      [
        { name: ZendeskUser.name, schema: ZendeskUserSchema },
        { name: Contact.name, schema: ContactSchema },
        { name: ZendeskComment.name, schema: ZendeskCommentSchema },
        { name: ZendeskTicket.name, schema: ZendeskTicketSchema },
        {
          name: ZendeskCommentsAIAssistant.name,
          schema: ZendeskCommentsAIAssistantSchema,
        },
      ],
      'zendesk',
    ),
    MongooseModule.forFeature(
      [
        { name: User.name, schema: UserSchema },
        { name: Log.name, schema: LogSchema },
        { name: RequestDemoForm.name, schema: RequestDemoFormSchema },
        { name: Listing.name, schema: ListingSchema },
        { name: Reservation.name, schema: ReservationSchema },
        { name: MultiUnitPricing.name, schema: MultiUnitPricingSchema },
        { name: City.name, schema: CitySchema },
        { name: ApiKey.name, schema: ApiKeySchema },
        { name: ReservationMelted.name, schema: ReservationMeltedSchema },
        { name: Team.name, schema: TeamSchema },
      ],
      'listings',
    ),
    NotificationsModule,
    forwardRef(() => QueuesModule),
  ],
  controllers: [
    ZendeskCommentsController,
    ZendeskCommentsAIAssistantController,
    ZendeskCommentsAISearchController,
    ZendeskCommentsIframeTicketDetailsController,
  ],
  providers: [
    ZendeskApiService,
    ZendeskCommentsUpdateService,
    ZendeskUserService,
    ZendeskCommentsAiService,
    ZendeskCommentsService,
    ZendeskCommentsAIAssistantService,
    UsersService,
    JwtService,
    AuthService,
    ZendeskCommentsAiSummaryService,
    ZendeskCommentsAISearchService,
    ZendeskCommentsAIChatResponseService,
    ZendeskCommentsNextResponseService,
    ZendeskCommentsIframeTicketDetailsService,
    BreezewayService,
    GuestyService,
    TeamService,
    // Provide ZendeskCommentsUpdateService with the string token for processor injection
    {
      provide: 'ZendeskCommentsUpdateService',
      useExisting: ZendeskCommentsUpdateService,
    },
  ],
  exports: [ZendeskCommentsUpdateService, 'ZendeskCommentsUpdateService'],
})
export class ZendeskCommentsModule {}
