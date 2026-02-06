import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsNumber,
  IsArray,
  ValidateNested,
  IsInt,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { WorkflowCategory } from '../entities/intelligence-workflow.entity';
import { TriggerEvent } from '../entities/intelligence-event-trigger.entity';
import { ConditionOperator } from '../entities/intelligence-trigger-condition.entity';
import {
  TriggerActionType,
  TimingOffsetUnit,
  TimingRelativeTo,
} from '../entities/intelligence-trigger-action.entity';
import { TaskCategory, TaskPriority } from '../entities/task.entity';

// ==================== WORKFLOW DTOs ====================

export class WorkflowStepDto {
  @ApiProperty({
    description: 'Task name for this step',
    example: 'Acknowledge Review',
  })
  @IsString()
  task_name: string;

  @ApiProperty({ description: 'Task description', required: false })
  @IsString()
  @IsOptional()
  task_description?: string;

  @ApiProperty({ description: 'Task category', enum: TaskCategory })
  @IsEnum(TaskCategory)
  category: TaskCategory;

  @ApiProperty({ description: 'Subcategory', required: false })
  @IsString()
  @IsOptional()
  subcategory?: string;

  @ApiProperty({ description: 'Priority', enum: TaskPriority })
  @IsEnum(TaskPriority)
  priority: TaskPriority;

  @ApiProperty({
    description: 'Estimated duration in minutes',
    required: false,
  })
  @IsNumber()
  @IsOptional()
  estimated_duration?: number;

  @ApiProperty({ description: 'Tags array', type: [String], required: false })
  @IsArray()
  @IsOptional()
  tags?: string[];

  @ApiProperty({ description: 'Step order', example: 1 })
  @IsInt()
  @Min(0)
  step_order: number;
}

export class CreateWorkflowDto {
  @ApiProperty({
    description: 'Workflow name',
    example: 'Negative Review Response',
  })
  @IsString()
  name: string;

  @ApiProperty({ description: 'Description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ description: 'Category', enum: WorkflowCategory })
  @IsEnum(WorkflowCategory)
  category: WorkflowCategory;

  @ApiProperty({ description: 'Icon emoji', example: '⭐', required: false })
  @IsString()
  @IsOptional()
  icon?: string;

  @ApiProperty({ description: 'Workflow steps', type: [WorkflowStepDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkflowStepDto)
  steps: WorkflowStepDto[];
}

export class UpdateWorkflowDto {
  @ApiProperty({ description: 'Workflow name', required: false })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiProperty({ description: 'Description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({
    description: 'Category',
    enum: WorkflowCategory,
    required: false,
  })
  @IsEnum(WorkflowCategory)
  @IsOptional()
  category?: WorkflowCategory;

  @ApiProperty({ description: 'Icon emoji', required: false })
  @IsString()
  @IsOptional()
  icon?: string;

  @ApiProperty({ description: 'Is active', required: false })
  @IsBoolean()
  @IsOptional()
  is_active?: boolean;

  @ApiProperty({
    description: 'Workflow steps',
    type: [WorkflowStepDto],
    required: false,
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkflowStepDto)
  @IsOptional()
  steps?: WorkflowStepDto[];
}

export class WorkflowResponseDto {
  @ApiProperty() id: number;
  @ApiProperty() name: string;
  @ApiProperty() description: string;
  @ApiProperty({ enum: WorkflowCategory }) category: WorkflowCategory;
  @ApiProperty() icon: string;
  @ApiProperty() is_active: boolean;
  @ApiProperty() usage_count: number;
  @ApiProperty() created_by: string;
  @ApiProperty() created_at: Date;
  @ApiProperty() updated_at: Date;
  @ApiProperty({ type: [WorkflowStepDto] }) steps: WorkflowStepDto[];
}

// ==================== TRIGGER DTOs ====================

export class TriggerConditionDto {
  @ApiProperty({
    description: 'Field name to check',
    example: 'reviews.overall_rating',
  })
  @IsString()
  field_name: string;

  @ApiProperty({ description: 'Operator', enum: ConditionOperator })
  @IsEnum(ConditionOperator)
  operator: ConditionOperator;

  @ApiProperty({ description: 'Text value', required: false })
  @IsString()
  @IsOptional()
  value_text?: string;

  @ApiProperty({ description: 'Numeric value', required: false })
  @IsNumber()
  @IsOptional()
  value_number?: number;

  @ApiProperty({ description: 'JSON value for complex data', required: false })
  @IsOptional()
  value_json?: any;

  @ApiProperty({ description: 'Condition order', example: 1 })
  @IsInt()
  @Min(0)
  condition_order: number;
}

export class TriggerActionDto {
  @ApiProperty({ description: 'Action type', enum: TriggerActionType })
  @IsEnum(TriggerActionType)
  action_type: TriggerActionType;

  @ApiProperty({
    description: 'Workflow ID (for create_workflow action)',
    required: false,
  })
  @IsInt()
  @IsOptional()
  workflow_id?: number;

  @ApiProperty({
    description: 'Task config for single task creation',
    required: false,
  })
  @IsOptional()
  task_config?: any;

  @ApiProperty({ description: 'Timing offset value', required: false })
  @IsInt()
  @IsOptional()
  timing_offset_value?: number;

  @ApiProperty({
    description: 'Timing offset unit',
    enum: TimingOffsetUnit,
    required: false,
  })
  @IsEnum(TimingOffsetUnit)
  @IsOptional()
  timing_offset_unit?: TimingOffsetUnit;

  @ApiProperty({ description: 'Timing relative to', enum: TimingRelativeTo })
  @IsEnum(TimingRelativeTo)
  timing_relative_to: TimingRelativeTo;

  @ApiProperty({ description: 'Action order', example: 1 })
  @IsInt()
  @Min(0)
  action_order: number;
}

export class CreateTriggerDto {
  @ApiProperty({
    description: 'Trigger name',
    example: 'Negative Review Auto-Task',
  })
  @IsString()
  name: string;

  @ApiProperty({ description: 'Description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ description: 'Trigger event', enum: TriggerEvent })
  @IsEnum(TriggerEvent)
  trigger_event: TriggerEvent;

  @ApiProperty({ description: 'Conditions', type: [TriggerConditionDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TriggerConditionDto)
  conditions: TriggerConditionDto[];

  @ApiProperty({ description: 'Actions', type: [TriggerActionDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TriggerActionDto)
  actions: TriggerActionDto[];
}

export class UpdateTriggerDto {
  @ApiProperty({ description: 'Trigger name', required: false })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiProperty({ description: 'Description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({
    description: 'Trigger event',
    enum: TriggerEvent,
    required: false,
  })
  @IsEnum(TriggerEvent)
  @IsOptional()
  trigger_event?: TriggerEvent;

  @ApiProperty({ description: 'Is active', required: false })
  @IsBoolean()
  @IsOptional()
  is_active?: boolean;

  @ApiProperty({
    description: 'Conditions',
    type: [TriggerConditionDto],
    required: false,
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TriggerConditionDto)
  @IsOptional()
  conditions?: TriggerConditionDto[];

  @ApiProperty({
    description: 'Actions',
    type: [TriggerActionDto],
    required: false,
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TriggerActionDto)
  @IsOptional()
  actions?: TriggerActionDto[];
}

export class TriggerResponseDto {
  @ApiProperty() id: number;
  @ApiProperty() name: string;
  @ApiProperty() description: string;
  @ApiProperty({ enum: TriggerEvent }) trigger_event: TriggerEvent;
  @ApiProperty() is_active: boolean;
  @ApiProperty() execution_count: number;
  @ApiProperty() last_triggered_at: Date;
  @ApiProperty() created_by: string;
  @ApiProperty() created_at: Date;
  @ApiProperty() updated_at: Date;
  @ApiProperty({ type: [TriggerConditionDto] })
  conditions: TriggerConditionDto[];
  @ApiProperty({ type: [TriggerActionDto] }) actions: TriggerActionDto[];
}

// ==================== AI & ANALYTICS DTOs ====================

export class DetectDuplicatesDto {
  @ApiProperty({ description: 'Number of days to look back', example: 30 })
  @IsInt()
  @Min(1)
  days_back: number;

  @ApiProperty({
    description: 'Minimum similarity threshold (0-100)',
    example: 80,
  })
  @IsNumber()
  @Min(0)
  @IsOptional()
  threshold?: number;
}

export class DuplicateGroupDto {
  @ApiProperty() task_ids: number[];
  @ApiProperty() similarity_score: number;
  @ApiProperty() common_attributes: any;
}

export class IntelligenceStatsDto {
  @ApiProperty() total_workflows: number;
  @ApiProperty() active_workflows: number;
  @ApiProperty() total_triggers: number;
  @ApiProperty() active_triggers: number;
  @ApiProperty() total_executions: number;
  @ApiProperty() successful_executions: number;
  @ApiProperty() tasks_created_by_intelligence: number;
  @ApiProperty() most_used_workflows: any[];
  @ApiProperty() recent_executions: any[];
}

export class TriggerEventDto {
  @ApiProperty({ description: 'Event type', enum: TriggerEvent })
  @IsEnum(TriggerEvent)
  event: TriggerEvent;

  @ApiProperty({ description: 'Event data (reservation, review, task, etc.)' })
  data: any;
}
