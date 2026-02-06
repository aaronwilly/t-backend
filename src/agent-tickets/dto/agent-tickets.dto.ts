import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';

export enum TimePeriodFilter {
  LAST_7_DAYS = 'last_7_days',
  LAST_MONTH = 'last_month',
  LAST_YEAR = 'last_year',
}

export class AgentTicketsQueryDto {
  @ApiProperty({
    description: 'Time period filter for tickets',
    enum: TimePeriodFilter,
    required: false,
    example: TimePeriodFilter.LAST_7_DAYS,
  })
  @IsEnum(TimePeriodFilter)
  @IsOptional()
  period?: TimePeriodFilter;
}

export class AgentTicketsResponseDto {
  @ApiProperty({
    description: 'Agent name',
    example: 'John Doe',
  })
  agent_name: string;

  @ApiProperty({
    description: 'Number of tickets with issue_solved = False',
    example: 5,
  })
  unsolved_tickets_count: number;
}
