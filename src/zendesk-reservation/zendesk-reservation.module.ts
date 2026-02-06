import { Module, forwardRef } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule } from '@nestjs/jwt';
import { RentalsUnitedModule } from 'src/rentals-united/rentals-united.module';
import { ZendeskReservationsController } from './zendesk-reservation.controller';
import { ZendeskReservationsService } from './zendesk-reservation.service';
import { ZendeskReservationDetailsController } from './zendesk-reservation-details.controller';
import { ZendeskReservationAddonsController } from './zendesk-reservation-addons.controller';
import { ZendeskReservationAddonsService } from './zendesk-reservation-addons.service';
import { ZendeskReservationDetailsService } from './zendesk-reservation-details.service';
import { ApiKey, ApiKeySchema } from 'src/apikey/schemas/apikey.schema';
import { GuestyService } from 'src/pms/connectorServices/guesty.service';
import { Listing, ListingSchema } from 'src/pms/schemas/listing.schema';
import {
  Reservation,
  ReservationSchema,
} from 'src/pms/schemas/reservation.schema';
import {
  MultiUnitPricing,
  MultiUnitPricingSchema,
} from 'src/market/schemas/multiunit-pricing.schema';
import { City, CitySchema } from 'src/pms/schemas/city.schema';
import {
  ReservationMelted,
  ReservationMeltedSchema,
} from 'src/pms/schemas/reservation-melted.schema';
import { User, UserSchema } from 'src/users/schemas/user.schema';
import { ReservationQuoteService } from './zendesk-modification-qoute.service';
import { ReservationModificationService } from './zendesk-modification-reservation.service';
import { RentalsUnitedService } from 'src/pms/connectorServices/rentalsUnited.service';
import { Log, LogSchema } from 'src/pms/schemas/logs.schema';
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
import { HyatusService } from 'src/pms/connectorServices/hyatus.service';
import { TeamService } from 'src/team/team.service';
import { HostawayService } from 'src/pms/connectorServices/hostaway.service';
import { Calendar, CalendarSchema } from 'src/pms/schemas/calendar.schema';
import { CalendarService } from 'src/calendar/calendar.service';
import { Team, TeamSchema } from 'src/team/schemas/team.schema';
import {
  DirectPmsAccess,
  DirectPmsAccessSchema,
} from 'src/pms/schemas/direct-pms-access.schema';
import { VirtualBrowserActionsHostawayService } from 'src/pms/virtualBrowserActions/hostawayActions.service';
import {
  TwoFASession,
  TwoFASessionSchema,
} from 'src/pms/schemas/two-fa-session.schema';
import { ExternalPricingApiService } from './external-pricing-api.service';
import { BreezewayService } from 'src/zendesk-cities/breezeway.service';
import { NotificationsModule } from 'src/notifications/notifications.module';

@Module({
  imports: [
    HttpModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'your-secret-key',
      signOptions: { expiresIn: '7d' },
    }),
    forwardRef(() => RentalsUnitedModule),
    MongooseModule.forFeature(
      [
        { name: ApiKey.name, schema: ApiKeySchema },
        { name: Listing.name, schema: ListingSchema },
        { name: Reservation.name, schema: ReservationSchema },
        { name: MultiUnitPricing.name, schema: MultiUnitPricingSchema },
        { name: City.name, schema: CitySchema },
        { name: ReservationMelted.name, schema: ReservationMeltedSchema },
        { name: Log.name, schema: LogSchema },
        { name: PricingParams.name, schema: PricingParamsSchema },
        { name: PricingSnapshot.name, schema: PricingSnapshotSchema },
        { name: User.name, schema: UserSchema },
        { name: Calendar.name, schema: CalendarSchema },
        { name: Team.name, schema: TeamSchema },
        { name: DirectPmsAccess.name, schema: DirectPmsAccessSchema },
        { name: TwoFASession.name, schema: TwoFASessionSchema },
      ],
      'listings',
    ),
    MongooseModule.forFeature(
      [{ name: User.name, schema: UserSchema }],
      'zendesk',
    ),
    forwardRef(() => NotificationsModule),
  ],
  controllers: [
    ZendeskReservationsController,
    ZendeskReservationDetailsController,
    ZendeskReservationAddonsController,
  ],
  providers: [
    ZendeskReservationsService,
    ZendeskReservationDetailsService,
    GuestyService,
    ReservationQuoteService,
    ReservationModificationService,
    RentalsUnitedService,
    ZendeskReservationAddonsService,
    MarketService,
    ApikeyService,
    UsersService,
    HyatusService,
    TeamService,
    HostawayService,
    CalendarService,
    VirtualBrowserActionsHostawayService,
    ExternalPricingApiService,
    BreezewayService,
  ],
  exports: [ZendeskReservationsService, ZendeskReservationDetailsService],
})
export class ZendeskReservationModule {}
