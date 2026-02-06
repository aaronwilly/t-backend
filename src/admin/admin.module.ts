// ===== ADMIN MODULE =====
import { Module, forwardRef } from '@nestjs/common';
import { AdminService } from './admin.service';
import { AdminController } from './admin.controller';
import { HttpModule } from '@nestjs/axios';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';

// Import other modules instead of services directly
import { PmsModule } from 'src/pms/pms.module';
import { AuthModule } from 'src/auth/auth.module';
import { UsersModule } from 'src/users/users.module';
import { ApikeyModule } from 'src/apikey/apikey.module';
import { NotificationsModule } from 'src/notifications/notifications.module';

// CHANGE: Import specific services that AdminService directly depends on
import { PmsService } from 'src/pms/pms.service';
import { AuthService } from 'src/auth/auth.service';
import { UsersService } from 'src/users/users.service';
import { ApikeyService } from 'src/apikey/apikey.service';

// Schema imports
import { User, UserSchema } from 'src/users/schemas/user.schema';
import { ApiKey, ApiKeySchema } from 'src/apikey/schemas/apikey.schema';
import {
  RequestDemoForm,
  RequestDemoFormSchema,
} from 'src/forms/schemas/request-demo-form.schema';
import { Listing, ListingSchema } from 'src/pms/schemas/listing.schema';
import {
  RankHistory,
  RankHistorySchema,
} from 'src/pms/schemas/rank-history.schema';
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
import {
  CompetitorListing,
  CompetitorListingSchema,
} from 'src/pms/schemas/competitor-listing.schema';
import { Log, LogSchema } from 'src/pms/schemas/logs.schema';
import {
  TwoFASession,
  TwoFASessionSchema,
} from 'src/pms/schemas/two-fa-session.schema';
import {
  DirectPmsAccess,
  DirectPmsAccessSchema,
} from 'src/pms/schemas/direct-pms-access.schema';
import { MarketModule } from 'src/market/market.module';
import { TeamModule } from 'src/team/team.module';
import { BreezewayService } from 'src/zendesk-cities/breezeway.service';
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
        { name: RequestDemoForm.name, schema: RequestDemoFormSchema },
        { name: Reservation.name, schema: ReservationSchema },
        { name: MultiUnitPricing.name, schema: MultiUnitPricingSchema },
        { name: City.name, schema: CitySchema },
        { name: RankHistory.name, schema: RankHistorySchema },
        { name: ReservationMelted.name, schema: ReservationMeltedSchema },
        { name: CompetitorListing.name, schema: CompetitorListingSchema },
        { name: Log.name, schema: LogSchema },
        { name: TwoFASession.name, schema: TwoFASessionSchema },
        { name: DirectPmsAccess.name, schema: DirectPmsAccessSchema },
      ],
      'listings',
    ),
    TeamModule,
    forwardRef(() => PmsModule),
    forwardRef(() => AuthModule),
    forwardRef(() => UsersModule),
    forwardRef(() => ApikeyModule),
    forwardRef(() => NotificationsModule),
    forwardRef(() => MarketModule),
    forwardRef(() => ZendeskContactsModule),
  ],
  controllers: [AdminController],
  providers: [
    AdminService,
    JwtService, // Keep JwtService as it's commonly needed
    // CHANGE: Add services that AdminService directly depends on
    PmsService,
    AuthService,
    UsersService,
    ApikeyService,
    BreezewayService,
  ],
})
export class AdminModule {}
