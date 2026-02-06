import { Module } from '@nestjs/common';
import { ZendeskApartmentViewController } from './zendesk-apartment-view.controller';
import { ZendeskApartmentViewService } from './zendesk-apartment-view.service';
import { MongooseModule } from '@nestjs/mongoose';
import {
  KeyMapping,
  KeyMappingSchema,
} from './schema/internal_key_mapping.schema';
import { HttpModule } from '@nestjs/axios';
import { ZendeskApartmentKeyMappingController } from './zendesk-apartment-key-mapping.controller';
import { ZendeskApartmentKeyMappingService } from './zendesk-apartment-key-mapping.service';

@Module({
  controllers: [
    ZendeskApartmentViewController,
    ZendeskApartmentKeyMappingController,
  ],
  providers: [ZendeskApartmentViewService, ZendeskApartmentKeyMappingService],
  imports: [
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
    MongooseModule.forFeature(
      [{ name: KeyMapping.name, schema: KeyMappingSchema }],
      'zendesk',
    ),
  ],
})
export class ZendeskApartmentViewModule {}
