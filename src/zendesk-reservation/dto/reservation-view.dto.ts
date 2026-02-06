import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsArray,
} from 'class-validator';

export class ReservationViewFilterDto {
  @ApiProperty({
    description:
      'Filter field name (e.g. status, cities, channels, listings, buildings, showOnly)',
    example: 'status',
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
      single: { value: 'active' },
      multiple: { value: ['active', 'cancelled'] },
    },
  })
  value: any;
}

export class CreateReservationViewDto {
  @ApiProperty({ description: 'View name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'View description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({
    description: 'View filters',
    type: [ReservationViewFilterDto],
  })
  @IsArray()
  filters: ReservationViewFilterDto[];

  @ApiProperty({ description: 'Default sort field', required: false })
  @IsString()
  @IsOptional()
  default_sort_field?: string;

  @ApiProperty({ description: 'Default sort order', required: false })
  @IsString()
  @IsOptional()
  default_sort_order?: 'ASC' | 'DESC';
}

export class UpdateReservationViewDto {
  @ApiProperty({ description: 'View name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'View description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({
    description: 'View filters',
    type: [ReservationViewFilterDto],
  })
  @IsArray()
  filters: ReservationViewFilterDto[];

  @ApiProperty({ description: 'Default sort field', required: false })
  @IsString()
  @IsOptional()
  default_sort_field?: string;

  @ApiProperty({ description: 'Default sort order', required: false })
  @IsString()
  @IsOptional()
  default_sort_order?: 'ASC' | 'DESC';
}

export class ReservationViewDto {
  @ApiProperty({ description: 'View ID' })
  @IsNumber()
  id: number;

  @ApiProperty({ description: 'View name' })
  @IsString()
  name: string;

  @ApiProperty({ description: 'View description' })
  @IsString()
  description?: string;

  @ApiProperty({
    description: 'View filters',
    type: [ReservationViewFilterDto],
  })
  filters: ReservationViewFilterDto[];

  @ApiProperty({ description: 'Default sort field' })
  default_sort_field?: string;

  @ApiProperty({ description: 'Default sort order' })
  default_sort_order?: 'ASC' | 'DESC';

  @ApiProperty({ description: 'Number of reservations matching this view' })
  @IsNumber()
  reservation_count: number;

  @ApiProperty({ description: 'Creation timestamp' })
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  updated_at: Date;
}

export class ReservationViewsResponseDto {
  @ApiProperty({
    description: 'List of reservation views',
    type: [ReservationViewDto],
  })
  views: ReservationViewDto[];

  @ApiProperty({ description: 'Total number of views' })
  total: number;
}

export class SaveAsReservationViewDto {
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
    type: [ReservationViewFilterDto],
    required: false,
  })
  @IsArray()
  @IsOptional()
  filters?: ReservationViewFilterDto[];

  @ApiProperty({ description: 'Default sort field', required: false })
  @IsString()
  @IsOptional()
  default_sort_field?: string;

  @ApiProperty({ description: 'Default sort order', required: false })
  @IsString()
  @IsOptional()
  default_sort_order?: 'ASC' | 'DESC';
}
