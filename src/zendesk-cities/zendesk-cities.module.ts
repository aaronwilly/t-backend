import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { MongooseModule } from '@nestjs/mongoose';
import { ZendeskCitiesService } from './zendesk-cities.service';
import { ZendeskCitiesController } from './zendesk-cities.controller';
import { BreezewayService } from './breezeway.service';
import { MultiUnitTasksService } from './multi-unit-tasks.service';
import { CleaningTasksAiChatService } from './cleaning-tasks-ai-chat.service';
import { Listing, ListingSchema } from 'src/pms/schemas/listing.schema';
import { PmsModule } from 'src/pms/pms.module';
import { AiInstructionService } from './ai-instruction.service';

@Module({
  imports: [
    HttpModule.register({
      timeout: 10000,
      maxRedirects: 5,
    }),
    MongooseModule.forFeature(
      [{ name: Listing.name, schema: ListingSchema }],
      'listings',
    ),
    PmsModule,
  ],
  controllers: [ZendeskCitiesController],
  providers: [
    ZendeskCitiesService,
    BreezewayService,
    MultiUnitTasksService,
    CleaningTasksAiChatService,
    AiInstructionService,
  ],
  exports: [
    ZendeskCitiesService,
    BreezewayService,
    MultiUnitTasksService,
    CleaningTasksAiChatService,
    AiInstructionService,
  ],
})
export class ZendeskCitiesModule {}
