import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ZendeskItemsController } from './zendesk-items.controller';
import { ZendeskItemsService } from './zendesk-items.service';
@Module({
  imports: [HttpModule],
  controllers: [ZendeskItemsController],
  providers: [ZendeskItemsService],
  exports: [ZendeskItemsService],
})
export class ZendeskItemsModule {}
