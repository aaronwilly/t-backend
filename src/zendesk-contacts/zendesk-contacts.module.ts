import { Module, forwardRef } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { MongooseModule } from '@nestjs/mongoose';
import { ZendeskContactsService } from './zendesk-contacts.service';
import { ZendeskContactsController } from './zendesk-contacts.controller';
import { ZendeskReservationModule } from '../zendesk-reservation/zendesk-reservation.module';
import { ZendeskApiModule } from '../zendesk-api/zendesk-api.module';
import { Log, LogSchema } from '../pms/schemas/logs.schema';

@Module({
  imports: [
    HttpModule,
    forwardRef(() => ZendeskReservationModule),
    ZendeskApiModule,
    MongooseModule.forFeature(
      [{ name: Log.name, schema: LogSchema }],
      'listings',
    ),
  ],
  controllers: [ZendeskContactsController],
  providers: [ZendeskContactsService],
  exports: [ZendeskContactsService],
})
export class ZendeskContactsModule {}
