import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { RecommendationsController } from './recommendations.controller';
import { RecommendationsService } from './recommendations.service';
import { S3UploadService } from '../tasks/services/s3-upload.service';

@Module({
  imports: [HttpModule],
  controllers: [RecommendationsController],
  providers: [RecommendationsService, S3UploadService],
})
export class RecommendationsModule {}
