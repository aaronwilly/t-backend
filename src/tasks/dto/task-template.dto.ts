import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsEnum,
  IsArray,
} from 'class-validator';
import {
  TaskParent,
  TaskPriority,
  TaskCategory,
  EngagementStatus,
} from '../entities/task.entity';

export class CreateTaskTemplateDto {
  @ApiProperty({ description: 'Template name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'Template description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({
    description: 'Task parent type',
    enum: TaskParent,
    required: false,
  })
  @IsEnum(TaskParent)
  @IsOptional()
  task_parent?: TaskParent;

  @ApiProperty({
    description: 'Task priority',
    enum: TaskPriority,
    required: false,
  })
  @IsEnum(TaskPriority)
  @IsOptional()
  priority?: TaskPriority;

  @ApiProperty({
    description: 'Task category',
    enum: TaskCategory,
    required: false,
  })
  @IsEnum(TaskCategory)
  @IsOptional()
  category?: TaskCategory;

  @ApiProperty({ description: 'Task subcategory', required: false })
  @IsString()
  @IsOptional()
  subcategory?: string;

  @ApiProperty({
    description: 'Default task description template',
    required: false,
  })
  @IsString()
  @IsOptional()
  task_description_template?: string;

  @ApiProperty({ description: 'Default task name template', required: false })
  @IsString()
  @IsOptional()
  task_name_template?: string;

  @ApiProperty({
    description: 'Default tags for this template',
    type: [String],
    required: false,
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  default_tags?: string[];

  @ApiProperty({
    description: 'Default due date offset in hours from creation',
    required: false,
  })
  @IsNumber()
  @IsOptional()
  default_due_offset_hours?: number;

  @ApiProperty({
    description: 'Default start date offset in hours from creation',
    required: false,
  })
  @IsNumber()
  @IsOptional()
  default_start_offset_hours?: number;

  @ApiProperty({
    description:
      'Default engagement/verification status for tasks created from this template',
    enum: EngagementStatus,
    required: false,
  })
  @IsEnum(EngagementStatus)
  @IsOptional()
  default_engagement_status?: EngagementStatus;
}

export class UpdateTaskTemplateDto {
  @ApiProperty({ description: 'Template name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'Template description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({
    description: 'Task parent type',
    enum: TaskParent,
    required: false,
  })
  @IsEnum(TaskParent)
  @IsOptional()
  task_parent?: TaskParent;

  @ApiProperty({
    description: 'Task priority',
    enum: TaskPriority,
    required: false,
  })
  @IsEnum(TaskPriority)
  @IsOptional()
  priority?: TaskPriority;

  @ApiProperty({
    description: 'Task category',
    enum: TaskCategory,
    required: false,
  })
  @IsEnum(TaskCategory)
  @IsOptional()
  category?: TaskCategory;

  @ApiProperty({ description: 'Task subcategory', required: false })
  @IsString()
  @IsOptional()
  subcategory?: string;

  @ApiProperty({
    description: 'Default task description template',
    required: false,
  })
  @IsString()
  @IsOptional()
  task_description_template?: string;

  @ApiProperty({ description: 'Default task name template', required: false })
  @IsString()
  @IsOptional()
  task_name_template?: string;

  @ApiProperty({
    description: 'Default tags for this template',
    type: [String],
    required: false,
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  default_tags?: string[];

  @ApiProperty({
    description: 'Default due date offset in hours from creation',
    required: false,
  })
  @IsNumber()
  @IsOptional()
  default_due_offset_hours?: number;

  @ApiProperty({
    description: 'Default start date offset in hours from creation',
    required: false,
  })
  @IsNumber()
  @IsOptional()
  default_start_offset_hours?: number;

  @ApiProperty({
    description:
      'Default engagement/verification status for tasks created from this template',
    enum: EngagementStatus,
    required: false,
  })
  @IsEnum(EngagementStatus)
  @IsOptional()
  default_engagement_status?: EngagementStatus;
}

export class TaskTemplateDto {
  @ApiProperty({ description: 'Template ID' })
  @IsNumber()
  id: number;

  @ApiProperty({ description: 'Template name' })
  @IsString()
  name: string;

  @ApiProperty({ description: 'Template description' })
  @IsString()
  description?: string;

  @ApiProperty({ description: 'Task parent type', enum: TaskParent })
  task_parent?: TaskParent;

  @ApiProperty({ description: 'Task priority', enum: TaskPriority })
  priority?: TaskPriority;

  @ApiProperty({ description: 'Task category', enum: TaskCategory })
  category?: TaskCategory;

  @ApiProperty({ description: 'Task subcategory' })
  subcategory?: string;

  @ApiProperty({ description: 'Default task description template' })
  task_description_template?: string;

  @ApiProperty({ description: 'Default task name template' })
  task_name_template?: string;

  @ApiProperty({
    description: 'Default tags for this template',
    type: [String],
  })
  default_tags?: string[];

  @ApiProperty({
    description: 'Default due date offset in hours from creation',
  })
  default_due_offset_hours?: number;

  @ApiProperty({
    description: 'Default start date offset in hours from creation',
  })
  default_start_offset_hours?: number;

  @ApiProperty({
    description:
      'Default engagement/verification status for tasks created from this template',
    enum: EngagementStatus,
  })
  default_engagement_status: EngagementStatus;

  @ApiProperty({ description: 'Number of tasks created from this template' })
  @IsNumber()
  usage_count: number;

  @ApiProperty({ description: 'Creation timestamp' })
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  updated_at: Date;
}

export class TaskTemplatesResponseDto {
  @ApiProperty({
    description: 'List of task templates',
    type: [TaskTemplateDto],
  })
  templates: TaskTemplateDto[];

  @ApiProperty({ description: 'Total number of templates' })
  total: number;
}
