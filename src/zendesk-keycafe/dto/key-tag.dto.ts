import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreateKeyTagDto {
  @ApiProperty({ description: 'KeyCafe key ID', example: 123 })
  @IsNumber()
  @IsNotEmpty()
  key_id: number;

  @ApiProperty({
    description: 'Internal name of the key',
    example: 'Montaje_Cleaner_Key',
  })
  @IsString()
  @IsNotEmpty()
  internal_name: string;

  @ApiProperty({
    description: 'Array of tags for this key',
    example: ['cleaner', 'storage'],
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  tags: string[];

  @ApiPropertyOptional({ description: 'Building name', example: 'Montaje' })
  @IsOptional()
  @IsString()
  building?: string;

  @ApiPropertyOptional({ description: 'City name', example: 'Chicago' })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional({ description: 'Additional notes' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateKeyTagDto {
  @ApiProperty({
    description: 'Array of tags for this key',
    example: ['cleaner', 'storage'],
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  tags: string[];

  @ApiPropertyOptional({ description: 'Building name', example: 'Montaje' })
  @IsOptional()
  @IsString()
  building?: string;

  @ApiPropertyOptional({ description: 'City name', example: 'Chicago' })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional({ description: 'Additional notes' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ description: 'User updating the tags' })
  @IsOptional()
  @IsString()
  updated_by?: string;
}

export class KeyTagResponseDto {
  @ApiProperty({ description: 'KeyCafe key ID' })
  key_id: number;

  @ApiProperty({ description: 'Internal name of the key' })
  internal_name: string;

  @ApiProperty({ description: 'Array of tags', type: [String] })
  tags: string[];

  @ApiProperty({ description: 'Building name', required: false })
  building?: string;

  @ApiProperty({ description: 'City name', required: false })
  city?: string;

  @ApiProperty({ description: 'Additional notes', required: false })
  notes?: string;

  @ApiProperty({
    description: 'User who last updated the tags',
    required: false,
  })
  updated_by?: string;

  @ApiProperty({ description: 'Creation timestamp' })
  createdAt: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  updatedAt: Date;
}

export class AvailableTagsResponseDto {
  @ApiProperty({ description: 'List of all available tags', type: [String] })
  tags: string[];
}

export class KeysWithTagsResponseDto {
  @ApiProperty({
    description: 'List of keys with their tags',
    type: [KeyTagResponseDto],
  })
  keys: KeyTagResponseDto[];

  @ApiProperty({ description: 'Total number of keys' })
  total: number;
}

export class BulkUpdateTagsDto {
  @ApiProperty({
    description: 'Array of key IDs to update',
    example: [123, 456, 789],
    type: [Number],
  })
  @IsArray()
  @IsNumber({}, { each: true })
  key_ids: number[];

  @ApiProperty({
    description: 'Tags to add to all specified keys',
    example: ['cleaner'],
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  tags_to_add: string[];

  @ApiPropertyOptional({
    description: 'Tags to remove from all specified keys',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags_to_remove?: string[];
}
