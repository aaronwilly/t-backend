import { Module } from '@nestjs/common';
import { ZendeskUserManagementController } from './zendesk-user-management.controller';
import { ZendeskUserManagementService } from './zendesk-user-management.service';

@Module({
  controllers: [ZendeskUserManagementController],
  providers: [ZendeskUserManagementService],
})
export class ZendeskUserManagementModule {}
