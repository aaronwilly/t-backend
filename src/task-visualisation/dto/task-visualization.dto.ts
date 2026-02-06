import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBooleanString,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class TaskFilterDto {
  @IsOptional()
  @IsArray()
  @Transform(({ value }) => (!Array.isArray(value) ? [value] : value))
  @ApiProperty({
    description: 'status for tasks',
    required: false,
  })
  status?: string[];

  @IsOptional()
  @IsArray()
  @Transform(({ value }) => (!Array.isArray(value) ? [value] : value))
  @ApiProperty({
    description: 'engagement_status for tasks',
    required: false,
  })
  engagement_status?: string[];

  @IsOptional()
  @IsArray()
  @Transform(({ value }) => (!Array.isArray(value) ? [value] : value))
  @ApiProperty({
    description: 'task_parent for tasks',
    required: false,
  })
  task_parent?: string[];

  @IsOptional()
  @IsArray()
  @Transform(({ value }) => (!Array.isArray(value) ? [value] : value))
  @ApiProperty({
    description: 'category for tasks',
    required: false,
  })
  category?: string[];

  @IsOptional()
  @IsArray()
  @Transform(({ value }) => (!Array.isArray(value) ? [value] : value))
  @ApiProperty({
    description: 'subcategory for tasks',
    required: false,
  })
  subcategory?: string[];

  @IsOptional()
  @IsArray()
  @Transform(({ value }) => (!Array.isArray(value) ? [value] : value))
  @ApiProperty({
    description: 'tag for tasks',
    required: false,
  })
  tag?: string[];

  @IsOptional()
  @IsArray()
  @Transform(({ value }) => (!Array.isArray(value) ? [value] : value))
  @ApiProperty({
    description: 'city for tasks',
    required: false,
  })
  city?: string[];

  @IsOptional()
  @IsBooleanString()
  @ApiProperty({
    description: 'auto_generated for tasks',
    required: false,
  })
  auto_generated?: boolean | null;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description:
      'Filter tasks where created_at is greater than or equal to this date (format: YYYY-MM-DD)',
    required: false,
    example: '2024-01-01',
  })
  dateFrom?: string;

  /** Filter by date_to end range (inclusive) */
  @IsOptional()
  @IsString()
  @ApiProperty({
    description:
      'Filter tasks where created_at is less than or equal to this date (format: YYYY-MM-DD)',
    required: false,
    example: '2024-12-31',
  })
  dateTo?: string;
}

export class ExpendedTaskFilterDto {
  @IsOptional()
  @IsArray()
  @Transform(({ value }) => (!Array.isArray(value) ? [value] : value))
  @ApiProperty({
    description: 'status for tasks',
    required: false,
  })
  status?: string[];

  @IsOptional()
  @IsArray()
  @Transform(({ value }) => (!Array.isArray(value) ? [value] : value))
  @ApiProperty({
    description: 'engagement_status for tasks',
    required: false,
  })
  engagement_status?: string[];

  @IsOptional()
  @IsArray()
  @Transform(({ value }) => (!Array.isArray(value) ? [value] : value))
  @ApiProperty({
    description: 'task_parent for tasks',
    required: false,
  })
  task_parent?: string[];

  @IsOptional()
  @IsArray()
  @Transform(({ value }) => (!Array.isArray(value) ? [value] : value))
  @ApiProperty({
    description: 'category for tasks',
    required: false,
  })
  category?: string[];

  @IsOptional()
  @IsArray()
  @Transform(({ value }) => (!Array.isArray(value) ? [value] : value))
  @ApiProperty({
    description: 'subcategory for tasks',
    required: false,
  })
  subcategory?: string[];

  @IsOptional()
  @IsArray()
  @Transform(({ value }) => (!Array.isArray(value) ? [value] : value))
  @ApiProperty({
    description: 'tag for tasks',
    required: false,
  })
  tag?: string[];

  @IsOptional()
  @IsArray()
  @Transform(({ value }) => (!Array.isArray(value) ? [value] : value))
  @ApiProperty({
    description: 'city for tasks',
    required: false,
  })
  city?: string[];

  @IsOptional()
  @IsBooleanString()
  @ApiProperty({
    description: 'auto_generated for tasks',
    required: false,
  })
  auto_generated?: boolean | null;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description:
      'Filter tasks where created_at is greater than or equal to this date (format: YYYY-MM-DD)',
    required: false,
    example: '2024-01-01',
  })
  dateFrom?: string;

  /** Filter by date_to end range (inclusive) */
  @IsOptional()
  @IsString()
  @ApiProperty({
    description:
      'Filter tasks where created_at is less than or equal to this date (format: YYYY-MM-DD)',
    required: false,
    example: '2024-12-31',
  })
  dateTo?: string;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'AssignedUser for tasks',
    required: false,
  })
  assignedUserId?: string;

  /** Pagination: Page number */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  @Min(1)
  @ApiProperty({
    description: 'Page number for pagination',
    required: false,
    default: 1,
  })
  page?: number = 1;

  /** Pagination: Number of records per page */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  @Min(1)
  @ApiProperty({
    description: 'Number of records per page',
    required: false,
    default: 10,
  })
  limit?: number = 10;
}
