import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { AgentTicketsService } from './agent-tickets.service';
import { ApiResponse, ApiOperation, ApiTags, ApiQuery } from '@nestjs/swagger';
import {
  AgentTicketsResponseDto,
  AgentTicketsQueryDto,
  TimePeriodFilter,
} from './dto/agent-tickets.dto';

@ApiTags('Agent Tickets')
@Controller('agent-tickets')
export class AgentTicketsController {
  constructor(private readonly agentTicketsService: AgentTicketsService) {}

  @Get('unsolved_counts')
  @ApiOperation({
    summary: 'Get agent tickets with issue_solved = False count',
    description:
      'Returns a list of agents with the number of tickets that have issue_solved = False. Can filter by time period.',
  })
  @ApiQuery({
    name: 'period',
    required: false,
    enum: TimePeriodFilter,
    description:
      'Time period filter: last_7_days, last_month, or last_year (optional)',
    example: TimePeriodFilter.LAST_7_DAYS,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'List of agents and their unsolved ticket counts',
    type: [AgentTicketsResponseDto],
  })
  async getUnsolvedCounts(
    @Query() query: AgentTicketsQueryDto,
  ): Promise<AgentTicketsResponseDto[]> {
    return this.agentTicketsService.getUnsolvedCounts(query.period);
  }
}
