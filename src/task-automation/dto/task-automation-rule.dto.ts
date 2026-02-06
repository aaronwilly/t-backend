import {
  IsString,
  IsBoolean,
  IsOptional,
  IsEnum,
  IsObject,
  IsNumber,
  IsArray,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ScheduleType,
  TaskAutomationCriteria,
  TaskAutomationActions,
} from '../entities/task-automation-rule.entity';

export class CreateTaskAutomationRuleDto {
  @ApiProperty({ description: 'Rule name' })
  @IsString()
  name: string;

  @ApiPropertyOptional({ description: 'Rule description' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ description: 'Whether the rule is active', default: true })
  @IsBoolean()
  @IsOptional()
  is_active?: boolean;

  @ApiProperty({
    description: 'Criteria to match tasks',
    example: {
      subcategory: 'breezeway_issue',
      tags_contains: ['Missing Checkout Cleaning'],
      due_date_days_past: 1,
      status_not_in: ['done', 'completed', 'voided'],
    },
  })
  @IsObject()
  criteria: TaskAutomationCriteria;

  @ApiProperty({
    description: 'Actions to perform on matched tasks',
    example: {
      update_status: 'done',
      add_comment: 'Task automatically marked as done (automated)',
    },
  })
  @IsObject()
  actions: TaskAutomationActions;

  @ApiProperty({
    description: 'Schedule type',
    enum: ScheduleType,
    default: ScheduleType.DAILY,
  })
  @IsEnum(ScheduleType)
  @IsOptional()
  schedule_type?: ScheduleType;

  @ApiPropertyOptional({
    description:
      'Custom cron expression (required if schedule_type is custom_cron)',
  })
  @IsOptional()
  @IsString()
  custom_cron?: string;

  @ApiPropertyOptional({ description: 'User ID who created the rule' })
  @IsOptional()
  @IsString()
  created_by?: string;
}

export class UpdateTaskAutomationRuleDto {
  @ApiPropertyOptional({ description: 'Rule name' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ description: 'Rule description' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: 'Whether the rule is active' })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ description: 'Criteria to match tasks' })
  @IsOptional()
  @IsObject()
  criteria?: TaskAutomationCriteria;

  @ApiPropertyOptional({ description: 'Actions to perform on matched tasks' })
  @IsOptional()
  @IsObject()
  actions?: TaskAutomationActions;

  @ApiPropertyOptional({ description: 'Schedule type', enum: ScheduleType })
  @IsOptional()
  @IsEnum(ScheduleType)
  schedule_type?: ScheduleType;

  @ApiPropertyOptional({ description: 'Custom cron expression' })
  @IsOptional()
  @IsString()
  custom_cron?: string;
}

export class TaskAutomationRuleDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional()
  description?: string;

  @ApiProperty()
  is_active: boolean;

  @ApiProperty()
  criteria: TaskAutomationCriteria;

  @ApiProperty()
  actions: TaskAutomationActions;

  @ApiProperty({ enum: ScheduleType })
  schedule_type: ScheduleType;

  @ApiPropertyOptional()
  custom_cron?: string;

  @ApiPropertyOptional()
  last_run_at?: Date;

  @ApiProperty()
  last_run_matched_count: number;

  @ApiProperty()
  last_run_updated_count: number;

  @ApiProperty()
  total_runs: number;

  @ApiProperty()
  total_tasks_updated: number;

  @ApiPropertyOptional()
  last_error?: string;

  @ApiPropertyOptional()
  created_by?: string;

  @ApiProperty()
  created_at: Date;

  @ApiProperty()
  updated_at: Date;
}

export class TaskAutomationRulesResponseDto {
  @ApiProperty({ type: [TaskAutomationRuleDto] })
  rules: TaskAutomationRuleDto[];

  @ApiProperty()
  total: number;
}

export class ExecuteRuleResponseDto {
  @ApiProperty()
  success: boolean;

  @ApiProperty()
  rule_id: number;

  @ApiProperty()
  rule_name: string;

  @ApiProperty()
  matched_count: number;

  @ApiProperty()
  updated_count: number;

  @ApiPropertyOptional()
  error?: string;

  @ApiProperty()
  execution_duration_ms: number;

  @ApiProperty({ type: [Number] })
  updated_task_ids: number[];
}

export class TaskAutomationLogDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  rule_id: number;

  @ApiProperty()
  rule_name: string;

  @ApiProperty()
  execution_time: Date;

  @ApiProperty()
  matched_count: number;

  @ApiProperty()
  updated_count: number;

  @ApiProperty()
  status: string;

  @ApiPropertyOptional()
  error_message?: string;

  @ApiPropertyOptional()
  execution_duration_ms?: number;

  @ApiPropertyOptional({ type: [Number] })
  updated_task_ids?: number[];
}

export class TaskAutomationLogsResponseDto {
  @ApiProperty({ type: [TaskAutomationLogDto] })
  logs: TaskAutomationLogDto[];

  @ApiProperty()
  total: number;
}
