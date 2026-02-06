import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { HttpModule } from '@nestjs/axios';

// Controllers
import { ZendeskFactsController } from './zendesk-facts.controller';
import { FactController } from './controllers/fact.controller';
import { FactCategoryController } from './controllers/category.controller';

// Services
import { ZendeskFactsService } from './zendesk-facts.service';
import { FactService } from './services/fact.service';
import { FactCategoryService } from './services/category.service';

// Schemas
import { Fact, FactSchema } from './schemas/fact.schema';
import {
  FactCategory,
  FactCategorySchema,
} from './schemas/fact-category.schema';
import { Listing, ListingSchema } from 'src/pms/schemas/listing.schema';
import {
  Reservation,
  ReservationSchema,
} from 'src/pms/schemas/reservation.schema';

@Module({
  imports: [
    MongooseModule.forFeature(
      [
        { name: Fact.name, schema: FactSchema },
        { name: FactCategory.name, schema: FactCategorySchema },
        { name: Listing.name, schema: ListingSchema },
        { name: Reservation.name, schema: ReservationSchema },
      ],
      'listings',
    ),
    HttpModule,
  ],
  controllers: [ZendeskFactsController, FactController, FactCategoryController],
  providers: [ZendeskFactsService, FactService, FactCategoryService],
  exports: [FactService, FactCategoryService, ZendeskFactsService],
})
export class ZendeskFactsModule {}
