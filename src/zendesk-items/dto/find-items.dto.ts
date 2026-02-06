import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsEnum,
  IsInt,
  Min,
  IsArray,
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ItemParent } from './item.dto';

export class FindItemsDto {
  @ApiPropertyOptional({
    description: 'Search term for item name or description',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Filter by item ID' })
  @IsOptional()
  @IsString()
  item_ID?: string;

  @ApiPropertyOptional({ description: 'Filter by secondary ID' })
  @IsOptional()
  @IsString()
  secondary_id?: string;

  @ApiPropertyOptional({ description: 'Filter by link ID' })
  @IsOptional()
  @IsString()
  link_id?: string;

  @ApiPropertyOptional({
    description: 'Filter by item parent type',
    enum: ItemParent,
  })
  @IsOptional()
  @IsEnum(ItemParent)
  item_parent?: ItemParent;

  @ApiPropertyOptional({ description: 'Page number', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ description: 'Number of items per page', default: 10 })
  @IsOptional()
  limit?: number = 10;

  @ApiPropertyOptional({ description: 'Sort field', default: 'created_at' })
  @IsOptional()
  @IsString()
  sort_by?: string = 'created_at';

  @ApiPropertyOptional({
    description: 'Sort order',
    enum: ['ASC', 'DESC'],
    default: 'DESC',
  })
  @IsOptional()
  @IsEnum(['ASC', 'DESC'])
  sort_order?: 'ASC' | 'DESC' = 'DESC';

  @ApiPropertyOptional({ description: 'Filter by category' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({
    description: 'Filter by tags (comma-separated or array)',
    type: [String],
  })
  @IsOptional()
  tags?: string | string[];

  @ApiPropertyOptional({ description: 'Filter by missing status' })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  missing?: boolean;

  @ApiPropertyOptional({ description: 'Filter by minimum quantity' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minQty?: number;

  @ApiPropertyOptional({ description: 'Filter by maximum quantity' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxQty?: number;
}

export class ItemsResponseDto {
  @ApiProperty({ description: 'List of items', type: [Object] })
  items: any[];

  @ApiProperty({ description: 'Total number of items' })
  total: number;

  @ApiProperty({ description: 'Current page number' })
  page: number;

  @ApiProperty({ description: 'Number of items per page' })
  limit: number;

  @ApiProperty({ description: 'Total number of pages' })
  totalPages: number;
}
