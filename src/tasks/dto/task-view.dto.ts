import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsObject,
  IsArray,
} from 'class-validator';

export class TaskViewFilterDto {
  @ApiProperty({
    description: 'Filter field name',
    example: 'subcategory',
  })
  @IsString()
  field: string;

  @ApiProperty({
    description: 'Filter operator',
    enum: ['equals', 'not_equals', 'contains', 'in', 'not_in'],
    example: 'in',
  })
  @IsString()
  operator: string;

  @ApiProperty({
    description:
      'Filter value(s) - can be a single value or array for "in"/"not_in" operators',
    examples: {
      single: { value: 'Parcel Pending' },
      multiple: { value: ['Parcel Pending', 'Maintenance', 'Cleaning'] },
    },
  })
  value: any;
}

export class CreateTaskViewDto {
  @ApiProperty({ description: 'View name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'View description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ description: 'View filters', type: [TaskViewFilterDto] })
  @IsArray()
  filters: TaskViewFilterDto[];

  @ApiProperty({ description: 'Default sort field', required: false })
  @IsString()
  @IsOptional()
  default_sort_field?: string;

  @ApiProperty({ description: 'Default sort order', required: false })
  @IsString()
  @IsOptional()
  default_sort_order?: 'ASC' | 'DESC';

  @ApiProperty({ description: 'Page ID this view belongs to', required: false })
  @IsNumber()
  @IsOptional()
  page_id?: number;
}

export class UpdateTaskViewDto {
  @ApiProperty({ description: 'View name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'View description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ description: 'View filters', type: [TaskViewFilterDto] })
  @IsArray()
  filters: TaskViewFilterDto[];

  @ApiProperty({ description: 'Default sort field', required: false })
  @IsString()
  @IsOptional()
  default_sort_field?: string;

  @ApiProperty({ description: 'Default sort order', required: false })
  @IsString()
  @IsOptional()
  default_sort_order?: 'ASC' | 'DESC';

  @ApiProperty({ description: 'Page ID this view belongs to', required: false })
  @IsNumber()
  @IsOptional()
  page_id?: number;
}

export class TaskViewDto {
  @ApiProperty({ description: 'View ID' })
  @IsNumber()
  id: number;

  @ApiProperty({ description: 'View name' })
  @IsString()
  name: string;

  @ApiProperty({ description: 'View description' })
  @IsString()
  description?: string;

  @ApiProperty({ description: 'View filters', type: [TaskViewFilterDto] })
  filters: TaskViewFilterDto[];

  @ApiProperty({ description: 'Default sort field' })
  default_sort_field?: string;

  @ApiProperty({ description: 'Default sort order' })
  default_sort_order?: 'ASC' | 'DESC';

  @ApiProperty({ description: 'Page ID this view belongs to' })
  page_id?: number;

  @ApiProperty({ description: 'Number of tasks matching this view' })
  @IsNumber()
  task_count: number;

  @ApiProperty({ description: 'Creation timestamp' })
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  updated_at: Date;
}

export class TaskViewsResponseDto {
  @ApiProperty({ description: 'List of task views', type: [TaskViewDto] })
  views: TaskViewDto[];

  @ApiProperty({ description: 'Total number of views' })
  total: number;
}

export class SaveAsTaskViewDto {
  @ApiProperty({ description: 'New view name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'New view description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({
    description: 'View filters (optional - uses existing if not provided)',
    type: [TaskViewFilterDto],
    required: false,
  })
  @IsArray()
  @IsOptional()
  filters?: TaskViewFilterDto[];

  @ApiProperty({ description: 'Default sort field', required: false })
  @IsString()
  @IsOptional()
  default_sort_field?: string;

  @ApiProperty({ description: 'Default sort order', required: false })
  @IsString()
  @IsOptional()
  default_sort_order?: 'ASC' | 'DESC';

  @ApiProperty({ description: 'Page ID this view belongs to', required: false })
  @IsNumber()
  @IsOptional()
  page_id?: number;
}
