import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';
import { TaskVisualizationService } from './task-visualization.service';
import {
  ExpendedTaskFilterDto,
  TaskFilterDto,
} from './dto/task-visualization.dto';

@Controller('task-visualization')
@UseGuards(JwtSimplifiedGuard)
export class TaskVisualizationController {
  constructor(private readonly svc: TaskVisualizationService) {}

  @Get('find-all')
  findAll(@Query() filterDto: TaskFilterDto) {
    return this.svc.findAll(filterDto);
  }
  @Get('find-all-by-user')
  findAllByUser(@Query() filterDto: TaskFilterDto) {
    return this.svc.findAllByUser(filterDto);
  }
  @Get('find-all-by-reservation')
  findAllByReservatiton(@Query() filterDto: TaskFilterDto) {
    return this.svc.findAllByReservation(filterDto);
  }
  @Get('find-all-by-property')
  findAllByProperty(@Query() filterDto: TaskFilterDto) {
    return this.svc.findAllByProperty(filterDto);
  }
  @Get('find-trend')
  findTrend(@Query() filterDto: TaskFilterDto) {
    return this.svc.findTrend(filterDto);
  }

  @Get('find-all-by-user-expanded')
  FindAllByUserExpanded(@Query() filterDto: ExpendedTaskFilterDto) {
    return this.svc.FindAllByUserExpanded(filterDto);
  }
}
