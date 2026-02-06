import { Module } from '@nestjs/common';
import { ZendeskKeycafeController } from './zendesk-keycafe.controller';
import { ZendeskKeycafeService } from './zendesk-keycafe.service';
import { HttpModule } from '@nestjs/axios';
import { MongooseModule } from '@nestjs/mongoose';
import {
  KeycafeEvent,
  KeycafeEventSchema,
} from './schema/keycafe-event.schema';
import { KeycafeAutomationService } from './zendesk-keycafe-automation.service';
import {
  KeyMapping,
  KeyMappingSchema,
} from 'src/zendesk-apartment-view/schema/internal_key_mapping.schema';
import {
  KeycafeAlertLog,
  KeycafeAlertLogSchema,
  KeycafeSuppressionRule,
  KeycafeSuppressionRuleSchema,
} from './schema/keycafe-alerts.schema';
import { BinNote, BinNoteSchema } from './schema/keycafe-bin-notes.schema';
import {
  KeycafeKeyTag,
  KeycafeKeyTagSchema,
} from './schema/keycafe-key-tags.schema';
import {
  BuildingBoxMapping,
  BuildingBoxMappingSchema,
} from './schema/building-box-mapping.schema';
import { BuildingBoxMappingService } from './building-box-mapping.service';
import { BuildingBoxMappingController } from './building-box-mapping.controller';

@Module({
  imports: [
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
    MongooseModule.forFeature(
      [{ name: KeycafeEvent.name, schema: KeycafeEventSchema }],
      'zendesk',
    ),
    MongooseModule.forFeature(
      [{ name: KeyMapping.name, schema: KeyMappingSchema }],
      'zendesk',
    ),
    MongooseModule.forFeature(
      [{ name: KeycafeAlertLog.name, schema: KeycafeAlertLogSchema }],
      'zendesk',
    ),
    MongooseModule.forFeature(
      [
        {
          name: KeycafeSuppressionRule.name,
          schema: KeycafeSuppressionRuleSchema,
        },
      ],
      'zendesk',
    ),
    MongooseModule.forFeature(
      [{ name: BinNote.name, schema: BinNoteSchema }],
      'zendesk',
    ),
    MongooseModule.forFeature(
      [{ name: KeycafeKeyTag.name, schema: KeycafeKeyTagSchema }],
      'zendesk',
    ),
    MongooseModule.forFeature(
      [{ name: BuildingBoxMapping.name, schema: BuildingBoxMappingSchema }],
      'zendesk',
    ),
  ],
  controllers: [ZendeskKeycafeController, BuildingBoxMappingController],
  providers: [
    ZendeskKeycafeService,
    KeycafeAutomationService,
    BuildingBoxMappingService,
  ],
  exports: [KeycafeAutomationService],
})
export class ZendeskKeycafeModule {}
