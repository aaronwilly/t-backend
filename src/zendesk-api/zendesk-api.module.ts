import { Module } from '@nestjs/common';
import { ZendeskApiService } from './zendesk-api.service';
import { ZendeskApiController } from './zendesk-api.controller';
import { HttpModule } from '@nestjs/axios';

@Module({
  imports: [
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
  ],
  controllers: [ZendeskApiController],
  providers: [ZendeskApiService],
  exports: [ZendeskApiService],
})
export class ZendeskApiModule {}
