import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ZendeskLogsController } from './zendesk-logs.controller';
import { ZendeskLogsService } from './zendesk-logs.service';

@Module({
  imports: [HttpModule],
  controllers: [ZendeskLogsController],
  providers: [ZendeskLogsService],
  exports: [ZendeskLogsService],
})
export class ZendeskLogsModule {}
