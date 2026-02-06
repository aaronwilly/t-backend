// ===== MARKET MODULE =====
import { Module, forwardRef } from '@nestjs/common';
import { MarketService } from './market.service';
import { MarketController } from './market.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { HttpModule } from '@nestjs/axios';
import { JwtService } from '@nestjs/jwt';

// Import modules
import { ApikeyModule } from 'src/apikey/apikey.module';
import { UsersModule } from 'src/users/users.module';
import { AuthModule } from 'src/auth/auth.module';
import { PmsModule } from 'src/pms/pms.module';
import { NotificationsModule } from 'src/notifications/notifications.module';

// Schema imports
import {
  PricingParams,
  PricingParamsSchema,
} from './schemas/price-params.schema';
import {
  PricingSnapshot,
  PricingSnapshotSchema,
} from './schemas/pricing-snapshot.schema';
import {
  MultiUnitPricing,
  MultiUnitPricingSchema,
} from './schemas/multiunit-pricing.schema';
import { ApiKey, ApiKeySchema } from 'src/apikey/schemas/apikey.schema';
import { User, UserSchema } from 'src/users/schemas/user.schema';
import { Listing, ListingSchema } from 'src/pms/schemas/listing.schema';
import {
  RequestDemoForm,
  RequestDemoFormSchema,
} from 'src/forms/schemas/request-demo-form.schema';
import {
  Reservation,
  ReservationSchema,
} from 'src/pms/schemas/reservation.schema';
import { City, CitySchema } from 'src/pms/schemas/city.schema';
import {
  ReservationMelted,
  ReservationMeltedSchema,
} from 'src/pms/schemas/reservation-melted.schema';
import { Log, LogSchema } from 'src/pms/schemas/logs.schema';
import {
  TwoFASession,
  TwoFASessionSchema,
} from 'src/pms/schemas/two-fa-session.schema';
import {
  DirectPmsAccess,
  DirectPmsAccessSchema,
} from 'src/pms/schemas/direct-pms-access.schema';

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
        { name: PricingParams.name, schema: PricingParamsSchema },
        { name: PricingSnapshot.name, schema: PricingSnapshotSchema },
        { name: City.name, schema: CitySchema },
        { name: ReservationMelted.name, schema: ReservationMeltedSchema },
        { name: Log.name, schema: LogSchema },
        { name: TwoFASession.name, schema: TwoFASessionSchema },
        { name: DirectPmsAccess.name, schema: DirectPmsAccessSchema },
      ],
      'listings',
    ),
    forwardRef(() => ApikeyModule),
    forwardRef(() => UsersModule),
    forwardRef(() => AuthModule),
    forwardRef(() => PmsModule),
    forwardRef(() => NotificationsModule),
  ],
  controllers: [MarketController],
  providers: [
    MarketService,
    JwtService, // Keep for authentication
  ],
  exports: [MarketService],
})
export class MarketModule {}
