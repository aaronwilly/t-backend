import { Module } from '@nestjs/common';
import { ZendeskListingService } from './zendesk-listing.service';
import { ZendeskListingController } from './zendesk-listing.controller';
import { ApiKey, ApiKeySchema } from 'src/apikey/schemas/apikey.schema';
import { MongooseModule } from '@nestjs/mongoose';
import { RentalsUnitedService } from 'src/pms/connectorServices/rentalsUnited.service';
import { Listing, ListingSchema } from 'src/pms/schemas/listing.schema';
import {
  MultiUnitPricing,
  MultiUnitPricingSchema,
} from 'src/market/schemas/multiunit-pricing.schema';
import { HttpModule } from '@nestjs/axios';
import { GuestyService } from 'src/pms/connectorServices/guesty.service';
import { Log, LogSchema } from 'src/pms/schemas/logs.schema';
import {
  Reservation,
  ReservationSchema,
} from 'src/pms/schemas/reservation.schema';
import { City, CitySchema } from 'src/pms/schemas/city.schema';
import {
  ReservationMelted,
  ReservationMeltedSchema,
} from 'src/pms/schemas/reservation-melted.schema';
import { MarketService } from 'src/market/market.service';
import { ApikeyService } from 'src/apikey/apikey.service';
import { UsersService } from 'src/users/users.service';
import {
  PricingParams,
  PricingParamsSchema,
} from 'src/market/schemas/price-params.schema';
import {
  PricingSnapshot,
  PricingSnapshotSchema,
} from 'src/market/schemas/pricing-snapshot.schema';
import { User, UserSchema } from 'src/users/schemas/user.schema';
import { HostawayService } from 'src/pms/connectorServices/hostaway.service';
import { HyatusService } from 'src/pms/connectorServices/hyatus.service';
import {
  DirectPmsAccess,
  DirectPmsAccessSchema,
} from 'src/pms/schemas/direct-pms-access.schema';
import { VirtualBrowserActionsHostawayService } from 'src/pms/virtualBrowserActions/hostawayActions.service';
import {
  TwoFASession,
  TwoFASessionSchema,
} from 'src/pms/schemas/two-fa-session.schema';
import { Calendar, CalendarSchema } from 'src/pms/schemas/calendar.schema';
import { CalendarService } from 'src/calendar/calendar.service';
import { TeamModule } from 'src/team/team.module';
import { BreezewayService } from 'src/zendesk-cities/breezeway.service';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { AuditLogService } from 'src/audit-logs/audit-log.service';

@Module({
  imports: [
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
    MongooseModule.forFeature(
      [
        { name: User.name, schema: UserSchema },
        { name: ApiKey.name, schema: ApiKeySchema },
        { name: Listing.name, schema: ListingSchema },
        { name: Reservation.name, schema: ReservationSchema },
        { name: MultiUnitPricing.name, schema: MultiUnitPricingSchema },
        { name: PricingParams.name, schema: PricingParamsSchema },
        { name: PricingSnapshot.name, schema: PricingSnapshotSchema },
        { name: City.name, schema: CitySchema },
        { name: ReservationMelted.name, schema: ReservationMeltedSchema },
        { name: Log.name, schema: LogSchema },
        { name: DirectPmsAccess.name, schema: DirectPmsAccessSchema },
        { name: Calendar.name, schema: CalendarSchema },
        { name: TwoFASession.name, schema: TwoFASessionSchema },
        { name: Log.name, schema: LogSchema },
      ],
      'listings',
    ),
    TeamModule,
    NotificationsModule,
  ],
  controllers: [ZendeskListingController],
  providers: [
    ZendeskListingService,
    RentalsUnitedService,
    GuestyService,
    MarketService,
    ApikeyService,
    UsersService,
    HostawayService,
    HyatusService,
    VirtualBrowserActionsHostawayService,
    CalendarService,
    BreezewayService,
    AuditLogService,
  ],
  exports: [ZendeskListingService],
})
export class ZendeskListingModule {}
