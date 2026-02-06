import { Controller, Post, Body } from '@nestjs/common';
import { AuditLogService } from './audit-log.service';

@Controller('audit')
export class AuditLogController {
  constructor(private readonly auditService: AuditLogService) {}

  @Post('record')
  async record(@Body() body: any) {
    return await this.auditService.recordChange(body);
  }
}
