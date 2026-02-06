import {
  IsString,
  IsOptional,
  IsArray,
  IsEnum,
  IsBoolean,
  IsNumber,
  Min,
  Max,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type, Transform } from 'class-transformer';
import { FactLevel } from '../entities/fact.entity';

export class QueryFactsDto {
  @ApiPropertyOptional({
    description: 'Reservation ID to get contextual facts',
    example: 'RES-123456',
  })
  @IsString()
  @IsOptional()
  reservationId?: string;

  @ApiPropertyOptional({
    description: 'City ID for city-level facts',
    example: 'austin',
  })
  @IsString()
  @IsOptional()
  cityId?: string;

  @ApiPropertyOptional({
    description: 'Multi-unit ID for multi-unit-level facts',
    example: 'building-123',
  })
  @IsString()
  @IsOptional()
  multiUnitId?: string;

  @ApiPropertyOptional({
    description: 'Listing ID for listing-level facts',
    example: 'listing-456',
  })
  @IsString()
  @IsOptional()
  listingId?: string;

  @ApiPropertyOptional({
    description: 'Category IDs to filter by',
    example: ['1', '2'],
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  categories?: string[];

  @ApiPropertyOptional({
    description: 'Filter by fact levels',
    enum: FactLevel,
    isArray: true,
    example: [FactLevel.CITY, FactLevel.LISTING],
  })
  @IsArray()
  @IsEnum(FactLevel, { each: true })
  @IsOptional()
  levels?: FactLevel[];

  @ApiPropertyOptional({
    description: 'Search text in title, content, and tags',
    example: 'cancellation policy',
  })
  @IsString()
  @IsOptional()
  searchText?: string;

  @ApiPropertyOptional({
    description: 'Filter by tags',
    example: ['pets', 'parking'],
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  @ApiPropertyOptional({
    description: 'Include only active facts',
    default: true,
  })
  @IsBoolean()
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  includeActive?: boolean;

  @ApiPropertyOptional({
    description: 'Include only facts effective at current time',
    default: true,
  })
  @IsBoolean()
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  includeCurrentlyEffective?: boolean;

  @ApiPropertyOptional({
    description: 'Language preference',
    example: 'en',
    default: 'en',
  })
  @IsString()
  @IsOptional()
  language?: string;

  @ApiPropertyOptional({
    description: 'Include hierarchical inheritance (get parent-level facts)',
    default: true,
  })
  @IsBoolean()
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  includeInheritance?: boolean;

  @ApiPropertyOptional({
    description: 'Limit number of results',
    example: 50,
    default: 100,
  })
  @IsNumber()
  @Min(1)
  @Max(500)
  @IsOptional()
  @Type(() => Number)
  limit?: number;

  @ApiPropertyOptional({
    description: 'Skip number of results for pagination',
    example: 0,
    default: 0,
  })
  @IsNumber()
  @Min(0)
  @IsOptional()
  @Type(() => Number)
  skip?: number;

  @ApiPropertyOptional({
    description: 'Sort by field',
    example: 'priority',
    enum: ['priority', 'createdAt', 'lastUsed', 'usageCount', 'title'],
  })
  @IsString()
  @IsOptional()
  sortBy?: string;

  @ApiPropertyOptional({
    description: 'Sort order',
    example: 'desc',
    enum: ['asc', 'desc'],
  })
  @IsString()
  @IsOptional()
  sortOrder?: 'asc' | 'desc';
}
