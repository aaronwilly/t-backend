import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MongooseModule } from '@nestjs/mongoose';
import {
  BookedRates,
  NightlyPrices,
  Summary,
  MultiunitAttributes,
  StayRates,
  ReservationsDaily,
  ReservationHistoryController,
  ReservationHistoryService,
  NightlyRatesService,
  StayRatesService,
  PerformanceHistoryService,
  DailyRatesService,
} from './index';
import {
  ReservationMelted,
  ReservationMeltedSchema,
} from 'src/pms/schemas/reservation-melted.schema';
import {
  Reservation,
  ReservationSchema,
} from 'src/pms/schemas/reservation.schema';
import { Listing, ListingSchema } from 'src/pms/schemas/listing.schema';
import {
  PricingParams,
  PricingParamsSchema,
} from 'src/market/schemas/price-params.schema';
import { ApikeyModule } from 'src/apikey/apikey.module';
import { AuthModule } from 'src/auth/auth.module';
import { JwtSimplifiedGuard } from './auth/jwt-simplified.guard';
import { PassportModule } from '@nestjs/passport';

@Module({
  imports: [
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
    TypeOrmModule.forFeature([
      BookedRates,
      NightlyPrices,
      Summary,
      MultiunitAttributes,
      StayRates,
      ReservationsDaily,
    ]),
    MongooseModule.forFeature(
      [
        { name: ReservationMelted.name, schema: ReservationMeltedSchema },
        { name: Reservation.name, schema: ReservationSchema },
        { name: Listing.name, schema: ListingSchema },
        { name: PricingParams.name, schema: PricingParamsSchema },
      ],
      'listings',
    ),
    ApikeyModule,
    AuthModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
  ],
  controllers: [ReservationHistoryController],
  providers: [
    ReservationHistoryService,
    NightlyRatesService,
    StayRatesService,
    PerformanceHistoryService,
    DailyRatesService,
    JwtSimplifiedGuard,
  ],
  exports: [
    ReservationHistoryService,
    NightlyRatesService,
    StayRatesService,
    PerformanceHistoryService,
    DailyRatesService,
  ],
})
export class ReservationHistoryModule {}
