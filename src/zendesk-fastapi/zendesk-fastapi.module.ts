import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ZendeskFastapiService } from './zendesk-fastapi.service';
import { ZendeskFastapiController } from './zendesk-fastapi.controller';

@Module({
  imports: [HttpModule],
  controllers: [ZendeskFastapiController],
  providers: [ZendeskFastapiService],
  exports: [ZendeskFastapiService],
})
export class ZendeskFastapiModule {}
