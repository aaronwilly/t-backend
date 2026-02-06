import { IsOptional, IsString, IsNumber, Min, IsArray } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class FindListingsDto {
  // Filtering fields
  @ApiPropertyOptional({ description: 'Title of the listing' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({ description: 'Find project fields' })
  @IsOptional()
  @IsString()
  fields?: string;

  @ApiPropertyOptional({ description: 'Number of bedrooms' })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  bedrooms?: number;

  @ApiPropertyOptional({ description: 'Number of bathrooms' })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  bathrooms?: number;

  @ApiPropertyOptional({ description: 'Price per night minimum' })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  priceMin?: number;

  @ApiPropertyOptional({ description: 'Price per night maximum' })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  priceMax?: number;

  @ApiPropertyOptional({
    description: '1 to remove duplicates 0 to include all',
  })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  removeDuplicates?: number;

  @ApiPropertyOptional({ description: 'Search term for name or description' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Search by property ID' })
  @IsOptional()
  @IsString()
  externalListingId?: string;

  // Pagination fields
  @ApiPropertyOptional({ description: 'Page number', default: 1 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ description: 'Number of items per page', default: 10 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  @Min(1)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'Filters',
    isArray: true,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => {
    if (Array.isArray(value)) {
      return value; // Already an array
    }
    return typeof value === 'string' ? value.split(',') : []; // Split if it's a comma-separated string
  })
  filters?: string;

  @ApiPropertyOptional({
    description:
      'Show only filters (e.g., current_or_future, checkins, checkouts)',
    isArray: true,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (Array.isArray(value)) {
      return value;
    }
    return typeof value === 'string' ? value.split(',') : [];
  })
  showOnly?: string[];

  @ApiPropertyOptional({
    description: 'City filters',
    isArray: true,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (Array.isArray(value)) {
      return value;
    }
    return typeof value === 'string' ? value.split(',') : [];
  })
  city?: string[];

  @ApiPropertyOptional({
    description: 'Channel filters',
    isArray: true,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (Array.isArray(value)) {
      return value;
    }
    return typeof value === 'string' ? value.split(',') : [];
  })
  channel?: string[];

  @ApiPropertyOptional({
    description: 'Building filters',
    isArray: true,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (Array.isArray(value)) {
      return value;
    }
    return typeof value === 'string' ? value.split(',') : [];
  })
  building?: string[];
}

export class UpdateListingDto {
  @ApiPropertyOptional({
    description: 'Parent external listing ID',
    required: false,
  })
  @IsOptional()
  @IsString()
  parentListingId?: string;

  @ApiPropertyOptional({
    description: 'Neighborhood class',
    required: false,
  })
  @IsOptional()
  @IsString()
  neighborhoodClass?: string;

  @ApiPropertyOptional({
    description: 'City Weight',
    required: false,
  })
  @IsOptional()
  @IsNumber()
  cityWeight?: number;
}
