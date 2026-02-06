// ===== APIKEY MODULE =====
import { Module, forwardRef } from '@nestjs/common';
import { ApikeyService } from './apikey.service';
import { ApikeyController } from './apikey.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { HttpModule } from '@nestjs/axios';

// Import modules instead of services
import { AuthModule } from 'src/auth/auth.module';
import { PmsModule } from 'src/pms/pms.module';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { TeamModule } from 'src/team/team.module';

// CHANGE: Import UsersService directly since ApikeyService depends on it
import { UsersService } from 'src/users/users.service';

// Schema imports only
import { User, UserSchema } from 'src/users/schemas/user.schema';
import { ApiKey, ApiKeySchema } from './schemas/apikey.schema';
import { Listing, ListingSchema } from 'src/pms/schemas/listing.schema';
import {
  RequestDemoForm,
  RequestDemoFormSchema,
} from 'src/forms/schemas/request-demo-form.schema';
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
import { Log, LogSchema } from 'src/pms/schemas/logs.schema';
import {
  TwoFASession,
  TwoFASessionSchema,
} from 'src/pms/schemas/two-fa-session.schema';
import {
  DirectPmsAccess,
  DirectPmsAccessSchema,
} from 'src/pms/schemas/direct-pms-access.schema';
import { JwtModule } from '@nestjs/jwt';
import { keys } from 'src/configs/keys';
import { BreezewayService } from 'src/zendesk-cities/breezeway.service';

@Module({
  imports: [
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
    JwtModule.register({
      secret: keys.jwtSecret,
      signOptions: { expiresIn: '3d' },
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
        { name: ReservationMelted.name, schema: ReservationMeltedSchema },
        { name: Log.name, schema: LogSchema },
        { name: TwoFASession.name, schema: TwoFASessionSchema },
        { name: DirectPmsAccess.name, schema: DirectPmsAccessSchema },
      ],
      'listings',
    ),
    forwardRef(() => AuthModule),
    forwardRef(() => PmsModule),
    forwardRef(() => NotificationsModule),
    forwardRef(() => TeamModule),
  ],
  controllers: [ApikeyController],
  providers: [
    ApikeyService,
    UsersService, // CHANGE: Add UsersService directly to providers since ApikeyService needs it
    BreezewayService,
  ],
  exports: [ApikeyService],
})
export class ApikeyModule {}
