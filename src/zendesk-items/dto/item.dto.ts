import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsEnum,
  IsNumber,
  IsNotEmpty,
  IsDate,
  IsArray,
  IsBoolean,
} from 'class-validator';

export enum ItemParent {
  MULTIUNIT = 'multiunit',
  BUILDING = 'building',
  CITY = 'city',
  PROPERTY = 'property',
}

export class ItemDto {
  @ApiProperty({ description: 'Unique identifier for the item' })
  @IsNumber()
  id: number;

  @ApiProperty({
    description: 'Item ID for external reference',
    required: false,
  })
  @IsString()
  @IsOptional()
  item_ID?: string;

  @ApiProperty({
    description: 'Secondary ID for additional external reference',
    required: false,
  })
  @IsString()
  @IsOptional()
  secondary_id?: string;

  @ApiProperty({
    description:
      'Link ID (multiunit_id, building_name, city_name, or internal_name)',
  })
  @IsString()
  @IsNotEmpty()
  link_id: string;

  @ApiProperty({ description: 'Parent item type', enum: ItemParent })
  @IsEnum(ItemParent)
  item_parent: ItemParent;

  @ApiProperty({ description: 'Item name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'Item description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ description: 'Creation timestamp' })
  @IsDate()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @IsDate()
  updated_at: Date;

  @ApiProperty({ description: 'Item category' })
  @IsString()
  @IsNotEmpty()
  category: string;

  @ApiProperty({ description: 'Item tags', type: [String], required: false })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  @ApiProperty({
    description: 'Whether the item is marked as missing',
    default: false,
    required: false,
  })
  @IsBoolean()
  @IsOptional()
  missing?: boolean;

  @ApiProperty({
    description: 'Quantity of the item',
    default: 1,
    required: false,
  })
  @IsNumber()
  @IsOptional()
  qty?: number;
}

export class CreateItemDto {
  @ApiProperty({
    description: 'Item ID for external reference',
    required: false,
  })
  @IsString()
  @IsOptional()
  item_ID?: string;

  @ApiProperty({
    description: 'Secondary ID for additional external reference',
    required: false,
  })
  @IsString()
  @IsOptional()
  secondary_id?: string;

  @ApiProperty({
    description:
      'Link ID (multiunit_id, building_name, city_name, or internal_name)',
  })
  @IsString()
  @IsNotEmpty()
  link_id: string;

  @ApiProperty({ description: 'Parent item type', enum: ItemParent })
  @IsEnum(ItemParent)
  item_parent: ItemParent;

  @ApiProperty({ description: 'Item name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'Item description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ description: 'Item category' })
  @IsString()
  @IsNotEmpty()
  category: string;

  @ApiProperty({ description: 'Item tags', type: [String], required: false })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  @ApiProperty({
    description: 'Whether the item is marked as missing',
    default: false,
    required: false,
  })
  @IsBoolean()
  @IsOptional()
  missing?: boolean;

  @ApiProperty({
    description: 'Quantity of the item',
    default: 1,
    required: false,
  })
  @IsNumber()
  @IsOptional()
  qty?: number;
}

export class UpdateItemDto {
  @ApiProperty({
    description: 'Item ID for external reference',
    required: false,
  })
  @IsString()
  @IsOptional()
  item_ID?: string;

  @ApiProperty({
    description: 'Secondary ID for additional external reference',
    required: false,
  })
  @IsString()
  @IsOptional()
  secondary_id?: string;

  @ApiProperty({
    description:
      'Link ID (multiunit_id, building_name, city_name, or internal_name)',
    required: false,
  })
  @IsString()
  @IsOptional()
  link_id?: string;

  @ApiProperty({
    description: 'Parent item type',
    enum: ItemParent,
    required: false,
  })
  @IsEnum(ItemParent)
  @IsOptional()
  item_parent?: ItemParent;

  @ApiProperty({ description: 'Item name', required: false })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiProperty({ description: 'Item description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ description: 'Item category', required: false })
  @IsString()
  @IsOptional()
  category?: string;

  @ApiProperty({ description: 'Item tags', type: [String], required: false })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  @ApiProperty({
    description: 'Whether the item is marked as missing',
    required: false,
  })
  @IsBoolean()
  @IsOptional()
  missing?: boolean;

  @ApiProperty({ description: 'Quantity of the item', required: false })
  @IsNumber()
  @IsOptional()
  qty?: number;
}
