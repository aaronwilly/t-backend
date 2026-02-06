import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { RequirementsTemplatesController } from './requirements-templates.controller';
import { RequirementsTemplatesService } from './requirements-templates.service';
import { S3UploadService } from '../tasks/services/s3-upload.service';
import {
  RequirementsTemplate,
  RequirementSection,
  RequirementItem,
  TaskRequirements,
  RequirementFulfillment,
} from './entities';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      RequirementsTemplate,
      RequirementSection,
      RequirementItem,
      TaskRequirements,
      RequirementFulfillment,
    ]),
    ConfigModule,
  ],
  controllers: [RequirementsTemplatesController],
  providers: [RequirementsTemplatesService, S3UploadService],
  exports: [RequirementsTemplatesService, TypeOrmModule],
})
export class RequirementsTemplatesModule {}
