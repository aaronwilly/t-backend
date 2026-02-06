import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsArray,
} from 'class-validator';
import { TaskViewDto } from './task-view.dto';

export class CreateTaskPageDto {
  @ApiProperty({ description: 'Page name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'Page description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ description: 'Page icon for UI', required: false })
  @IsString()
  @IsOptional()
  icon?: string;

  @ApiProperty({ description: 'Page color for UI', required: false })
  @IsString()
  @IsOptional()
  color?: string;

  @ApiProperty({
    description: 'Default view ID for this page',
    required: false,
  })
  @IsNumber()
  @IsOptional()
  default_view_id?: number;

  @ApiProperty({ description: 'Display order for page navigation' })
  @IsNumber()
  @IsOptional()
  display_order?: number;
}

export class UpdateTaskPageDto {
  @ApiProperty({ description: 'Page name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'Page description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ description: 'Page icon for UI', required: false })
  @IsString()
  @IsOptional()
  icon?: string;

  @ApiProperty({ description: 'Page color for UI', required: false })
  @IsString()
  @IsOptional()
  color?: string;

  @ApiProperty({
    description: 'Default view ID for this page',
    required: false,
  })
  @IsNumber()
  @IsOptional()
  default_view_id?: number;

  @ApiProperty({ description: 'Display order for page navigation' })
  @IsNumber()
  @IsOptional()
  display_order?: number;
}

export class TaskPageDto {
  @ApiProperty({ description: 'Page ID' })
  @IsNumber()
  id: number;

  @ApiProperty({ description: 'Page name' })
  @IsString()
  name: string;

  @ApiProperty({ description: 'Page description' })
  @IsString()
  description?: string;

  @ApiProperty({ description: 'Page icon for UI' })
  @IsString()
  icon?: string;

  @ApiProperty({ description: 'Page color for UI' })
  @IsString()
  color?: string;

  @ApiProperty({ description: 'Default view ID for this page' })
  default_view_id?: number;

  @ApiProperty({ description: 'Display order for page navigation' })
  display_order?: number;

  @ApiProperty({
    description: 'Views associated with this page',
    type: [TaskViewDto],
  })
  views?: TaskViewDto[];

  @ApiProperty({
    description: 'Total number of tasks across all views in this page',
  })
  @IsNumber()
  total_task_count: number;

  @ApiProperty({ description: 'Creation timestamp' })
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  updated_at: Date;
}

export class TaskPagesResponseDto {
  @ApiProperty({ description: 'List of task pages', type: [TaskPageDto] })
  pages: TaskPageDto[];

  @ApiProperty({ description: 'Total number of pages' })
  total: number;
}
