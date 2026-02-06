import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsArray,
} from 'class-validator';

export class ItemViewFilterDto {
  @ApiProperty({
    description: 'Filter field name',
    example: 'category',
  })
  @IsString()
  field: string;

  @ApiProperty({
    description: 'Filter operator',
    enum: ['equals', 'not_equals', 'contains', 'in', 'not_in'],
    example: 'equals',
  })
  @IsString()
  operator: string;

  @ApiProperty({
    description:
      'Filter value(s) - can be a single value or array for "in"/"not_in" operators',
    examples: {
      single: { value: 'Electronics' },
      multiple: { value: ['Electronics', 'Furniture', 'Appliances'] },
    },
  })
  value: any;
}

export class CreateItemViewDto {
  @ApiProperty({ description: 'View name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'View description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ description: 'View filters', type: [ItemViewFilterDto] })
  @IsArray()
  filters: ItemViewFilterDto[];

  @ApiProperty({ description: 'Default sort field', required: false })
  @IsString()
  @IsOptional()
  default_sort_field?: string;

  @ApiProperty({ description: 'Default sort order', required: false })
  @IsString()
  @IsOptional()
  default_sort_order?: 'ASC' | 'DESC';
}

export class UpdateItemViewDto {
  @ApiProperty({ description: 'View name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'View description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ description: 'View filters', type: [ItemViewFilterDto] })
  @IsArray()
  filters: ItemViewFilterDto[];

  @ApiProperty({ description: 'Default sort field', required: false })
  @IsString()
  @IsOptional()
  default_sort_field?: string;

  @ApiProperty({ description: 'Default sort order', required: false })
  @IsString()
  @IsOptional()
  default_sort_order?: 'ASC' | 'DESC';
}

export class ItemViewDto {
  @ApiProperty({ description: 'View ID' })
  @IsNumber()
  id: number;

  @ApiProperty({ description: 'View name' })
  @IsString()
  name: string;

  @ApiProperty({ description: 'View description' })
  @IsString()
  description?: string;

  @ApiProperty({ description: 'View filters', type: [ItemViewFilterDto] })
  filters: ItemViewFilterDto[];

  @ApiProperty({ description: 'Default sort field' })
  default_sort_field?: string;

  @ApiProperty({ description: 'Default sort order' })
  default_sort_order?: 'ASC' | 'DESC';

  @ApiProperty({ description: 'Number of items matching this view' })
  @IsNumber()
  item_count: number;

  @ApiProperty({ description: 'Creation timestamp' })
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  updated_at: Date;
}

export class ItemViewsResponseDto {
  @ApiProperty({ description: 'List of item views', type: [ItemViewDto] })
  views: ItemViewDto[];

  @ApiProperty({ description: 'Total number of views' })
  total: number;
}

export class SaveAsItemViewDto {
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
    type: [ItemViewFilterDto],
    required: false,
  })
  @IsArray()
  @IsOptional()
  filters?: ItemViewFilterDto[];

  @ApiProperty({ description: 'Default sort field', required: false })
  @IsString()
  @IsOptional()
  default_sort_field?: string;

  @ApiProperty({ description: 'Default sort order', required: false })
  @IsString()
  @IsOptional()
  default_sort_order?: 'ASC' | 'DESC';
}
