import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AirbnbController } from './airbnb.controller';
import { AirbnbService } from './airbnb.service';
import { Listing, ListingSchema } from '../../pms/schemas/listing.schema';
import {
  CompetitorListing,
  CompetitorListingSchema,
} from '../../pms/schemas/competitor-listing.schema';
import {
  ScrapeRequest,
  ScrapeRequestSchema,
} from '../schemas/scrape-request.schema';
import {
  ScraperException,
  ScraperExceptionSchema,
} from '../schemas/scraper-exception.schema';
import { ScheduleModule } from '@nestjs/schedule';
import {
  RankHistory,
  RankHistorySchema,
} from '../../pms/schemas/rank-history.schema';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    MongooseModule.forFeature(
      [
        { name: Listing.name, schema: ListingSchema },
        { name: ScrapeRequest.name, schema: ScrapeRequestSchema },
        { name: ScraperException.name, schema: ScraperExceptionSchema },
        { name: CompetitorListing.name, schema: CompetitorListingSchema },
        { name: RankHistory.name, schema: RankHistorySchema },
      ],
      'listings',
    ),
  ],
  controllers: [AirbnbController],
  providers: [AirbnbService],
  exports: [AirbnbService],
})
export class AirbnbModule {}
