import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { AlertsService } from './alerts.service';
import {
  CreateAlertDto,
  UpdateAlertDto,
  ResolveAlertLogDto,
  FindAllAlertsDto,
  FindAllLogsDto,
} from './dto/alerts.dto';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';

@Controller('alerts')
@UseGuards(JwtSimplifiedGuard)
export class AlertsController {
  constructor(private readonly svc: AlertsService) {}

  @Post()
  create(@Req() req, @Body() dto: CreateAlertDto) {
    return this.svc.create(req.user.email, dto);
  }

  @Get()
  findAll(
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: FindAllAlertsDto,
    @Req() req,
  ) {
    return this.svc.findAll(req.user.email, query);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateAlertDto) {
    return this.svc.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.svc.remove(id);
  }

  @Get('logs')
  logs(
    @Req() req,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: FindAllLogsDto,
  ) {
    query.alertType = query.alertType
      ? Array.isArray(query.alertType)
        ? query.alertType
        : [query.alertType]
      : undefined;
    return this.svc.findLogs(req.user.email, query);
  }

  @Patch('logs/:id/resolve')
  resolve(@Param('id') id: string, @Body() dto: ResolveAlertLogDto) {
    return this.svc.resolveLog(id, dto);
  }

  @Get('logs/options')
  alertTypeFilterOptions(@Req() req) {
    return this.svc.alertTypeFilterOptions(req.user.email);
  }
}
