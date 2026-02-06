// ===== NOTIFICATIONS MODULE =====
import { forwardRef, Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { HttpModule } from '@nestjs/axios';
import { UsersService } from 'src/users/users.service';
import { MongooseModule } from '@nestjs/mongoose';

// Schema imports
import { User, UserSchema } from 'src/users/schemas/user.schema';
import {
  RequestDemoForm,
  RequestDemoFormSchema,
} from 'src/forms/schemas/request-demo-form.schema';
import { Log, LogSchema } from 'src/pms/schemas/logs.schema';
import { Listing, ListingSchema } from 'src/pms/schemas/listing.schema';
import { MarketModule } from 'src/market/market.module';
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
import { QueuesModule } from 'src/queues/queues.module';
import { TeamService } from 'src/team/team.service';
import { Team, TeamSchema } from 'src/team/schemas/team.schema';

@Module({
  imports: [
    HttpModule.register({ timeout: 5000, maxRedirects: 5 }),
    MongooseModule.forFeature(
      [
        { name: User.name, schema: UserSchema },
        { name: RequestDemoForm.name, schema: RequestDemoFormSchema },
        { name: Log.name, schema: LogSchema },
        { name: Listing.name, schema: ListingSchema },
        { name: Reservation.name, schema: ReservationSchema },
        { name: MultiUnitPricing.name, schema: MultiUnitPricingSchema },
        { name: City.name, schema: CitySchema },
        { name: ApiKey.name, schema: ApiKeySchema },
        { name: ReservationMelted.name, schema: ReservationMeltedSchema },
        {name: Team.name, schema: TeamSchema},
      ],
      'listings',
    ),
    forwardRef(() => MarketModule),
    forwardRef(() => QueuesModule),
  ],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    UsersService,
    BreezewayService,
    GuestyService,
    TeamService,
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
