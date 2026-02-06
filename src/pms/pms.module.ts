// ===== PMS MODULE =====
import { Module, forwardRef } from '@nestjs/common';
import { PmsService } from './pms.service';
import { PmsController } from './pms.controller';
import { VirtualPMSController } from './virtual-browser-actions.controller';
import { JwtService } from '@nestjs/jwt';
import { HttpModule } from '@nestjs/axios';
import { MongooseModule } from '@nestjs/mongoose';

// Import modules
import { AuthModule } from 'src/auth/auth.module';
import { UsersModule } from 'src/users/users.module';
import { ApikeyModule } from 'src/apikey/apikey.module';
import { NotificationsModule } from 'src/notifications/notifications.module';

// Service imports (connector services are internal to PMS)
import { HostawayService } from './connectorServices/hostaway.service';
import { RentalsUnitedService } from './connectorServices/rentalsUnited.service';
import { GuestyService } from './connectorServices/guesty.service';
import { HyatusService } from './connectorServices/hyatus.service';
import { FetchListingAvailabilityService } from './fetchAvailability.service';
import { VirtualBrowserActionsHostawayService } from './virtualBrowserActions/hostawayActions.service';

// Schema imports
import { User, UserSchema } from 'src/users/schemas/user.schema';
import { ApiKey, ApiKeySchema } from 'src/apikey/schemas/apikey.schema';
import { Listing, ListingSchema } from './schemas/listing.schema';
import { RankHistory, RankHistorySchema } from './schemas/rank-history.schema';
import {
  RequestDemoForm,
  RequestDemoFormSchema,
} from 'src/forms/schemas/request-demo-form.schema';
import { Reservation, ReservationSchema } from './schemas/reservation.schema';
import {
  MultiUnitPricing,
  MultiUnitPricingSchema,
} from 'src/market/schemas/multiunit-pricing.schema';
import { City, CitySchema } from './schemas/city.schema';
import {
  ReservationMelted,
  ReservationMeltedSchema,
} from './schemas/reservation-melted.schema';
import {
  CompetitorListing,
  CompetitorListingSchema,
} from './schemas/competitor-listing.schema';
import {
  TwoFASession,
  TwoFASessionSchema,
} from './schemas/two-fa-session.schema';
import { Log, LogSchema } from './schemas/logs.schema';
import {
  DirectPmsAccess,
  DirectPmsAccessSchema,
} from './schemas/direct-pms-access.schema';
import { MarketModule } from 'src/market/market.module';
import { Calendar, CalendarSchema } from './schemas/calendar.schema';
import { CalendarModule } from 'src/calendar/calendar.module';
import { ZendeskContactsModule } from 'src/zendesk-contacts/zendesk-contacts.module';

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
        { name: RankHistory.name, schema: RankHistorySchema },
        { name: RequestDemoForm.name, schema: RequestDemoFormSchema },
        { name: Reservation.name, schema: ReservationSchema },
        { name: MultiUnitPricing.name, schema: MultiUnitPricingSchema },
        { name: City.name, schema: CitySchema },
        { name: ReservationMelted.name, schema: ReservationMeltedSchema },
        { name: CompetitorListing.name, schema: CompetitorListingSchema },
        { name: TwoFASession.name, schema: TwoFASessionSchema },
        { name: Log.name, schema: LogSchema },
        { name: DirectPmsAccess.name, schema: DirectPmsAccessSchema },
        { name: Calendar.name, schema: CalendarSchema },
      ],
      'listings',
    ),
    forwardRef(() => AuthModule),
    forwardRef(() => UsersModule),
    forwardRef(() => ApikeyModule),
    forwardRef(() => NotificationsModule),
    forwardRef(() => MarketModule),
    CalendarModule,
    forwardRef(() => ZendeskContactsModule),
  ],
  controllers: [PmsController, VirtualPMSController],
  providers: [
    PmsService,
    JwtService,
    HostawayService,
    RentalsUnitedService,
    GuestyService,
    HyatusService,
    FetchListingAvailabilityService,
    VirtualBrowserActionsHostawayService,
  ],
  exports: [
    PmsService,
    HostawayService,
    RentalsUnitedService,
    GuestyService,
    HyatusService,
    VirtualBrowserActionsHostawayService,
    FetchListingAvailabilityService,
  ],
})
export class PmsModule {}
