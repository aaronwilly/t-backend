import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNumber } from 'class-validator';

export class LinkIdOptionDto {
  @ApiProperty({
    description:
      'The link ID value (multiunit_id, building_name, city_name, or internal_name)',
  })
  @IsString()
  value: string;

  @ApiProperty({ description: 'Display label for the option' })
  @IsString()
  label: string;

  @ApiProperty({
    description: 'Type of the link ID (multiunit, building, city, property)',
  })
  @IsString()
  type: string;

  @ApiProperty({
    description: 'Additional context information',
    required: false,
  })
  @IsString()
  context?: string;

  @ApiProperty({
    description: 'Parent city (for buildings, multiunits, and properties)',
    required: false,
  })
  @IsString()
  cityId?: string;

  @ApiProperty({
    description: 'Parent building (for multiunits and properties)',
    required: false,
  })
  @IsString()
  buildingName?: string;

  @ApiProperty({
    description: 'Parent multiunit (for properties only)',
    required: false,
  })
  @IsString()
  multiunitId?: string;
}

export class ItemParentOptionDto {
  @ApiProperty({ description: 'The item parent value' })
  @IsString()
  value: string;

  @ApiProperty({ description: 'Display label for the option' })
  @IsString()
  label: string;

  @ApiProperty({
    description: 'Description of the parent type',
    required: false,
  })
  @IsString()
  description?: string;
}

export class CategoryOptionDto {
  @ApiProperty({ description: 'Category value' })
  value: string;

  @ApiProperty({ description: 'Category label for display' })
  label: string;

  @ApiProperty({ description: 'Number of items with this category' })
  count: number;
}

export class TagOptionDto {
  @ApiProperty({ description: 'Tag value' })
  value: string;

  @ApiProperty({ description: 'Tag label for display' })
  label: string;

  @ApiProperty({ description: 'Number of items with this tag' })
  count: number;
}

export class ItemIdOptionDto {
  @ApiProperty({ description: 'Item ID value' })
  value: string;

  @ApiProperty({ description: 'Item ID label for display' })
  label: string;

  @ApiProperty({ description: 'Number of items with this item_ID' })
  count: number;
}

export class ItemOptionsResponseDto {
  @ApiProperty({
    description: 'Available link ID options',
    type: [LinkIdOptionDto],
  })
  linkIdOptions: LinkIdOptionDto[];

  @ApiProperty({
    description: 'Available item parent options',
    type: [ItemParentOptionDto],
  })
  itemParentOptions: ItemParentOptionDto[];

  @ApiProperty({
    description: 'Available category options',
    type: [CategoryOptionDto],
  })
  categoryOptions: CategoryOptionDto[];

  @ApiProperty({ description: 'Available tag options', type: [TagOptionDto] })
  tagOptions: TagOptionDto[];

  @ApiProperty({
    description: 'Available item ID options',
    type: [ItemIdOptionDto],
  })
  itemIdOptions: ItemIdOptionDto[];
}
