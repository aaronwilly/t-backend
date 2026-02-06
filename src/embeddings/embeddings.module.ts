import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MongooseModule } from '@nestjs/mongoose';
import { EmbeddingsService } from './embeddings.service';
import { CategoryExtractionService } from './category-extraction.service';
import { AIQueryService } from './ai-query.service';
import { MongodbIntegrationService } from './mongodb-integration.service';
import { CleaningAnalysisService } from './cleaning-analysis.service';
import { EmbeddingsController } from './embeddings.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([]),
    MongooseModule.forFeature([], 'zendesk'),
  ],
  controllers: [EmbeddingsController],
  providers: [
    EmbeddingsService,
    CategoryExtractionService,
    AIQueryService,
    MongodbIntegrationService,
    CleaningAnalysisService,
  ],
  exports: [
    EmbeddingsService,
    CategoryExtractionService,
    AIQueryService,
    MongodbIntegrationService,
    CleaningAnalysisService,
  ],
})
export class EmbeddingsModule {}
