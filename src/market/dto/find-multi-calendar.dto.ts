import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsBoolean,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';

export class FindMultiCalendarDto {
  @ApiPropertyOptional({ description: 'Property ID' })
  @IsOptional()
  @IsString()
  propertyId?: string; // Corrected from 'propertId'

  @ApiPropertyOptional({ description: 'Page number', default: 1 })
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  page?: number = 1;

  @ApiPropertyOptional({ description: 'Items per page', default: 10 })
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'Decides wether to show month wise or unit wise',
    enum: ['monthly', 'unit', 'monthly-multiunit'],
    default: 'monthly',
  })
  @IsOptional()
  @IsString()
  viewMode?: string = 'monthly'; // Changed from unitMode to viewMode

  @ApiPropertyOptional({ description: 'Search term' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Reservation fields to include in projection',
    type: [String],
    example: ['guestFirstName', 'checkInDate', 'channel'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => {
    if (Array.isArray(value)) return value;
    return typeof value === 'string' ? value.split(',') : [];
  })
  reservationProjection?: string[];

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
      'Return only filters without executing the main data aggregation',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') return value.toLowerCase() === 'true';
    return false;
  })
  filtersOnly?: boolean = false;
}

export class MultiCalendarDateDto {
  @ApiPropertyOptional({ description: 'Date in YYYY-MM-DD format' })
  @IsString()
  date: string;

  @ApiPropertyOptional({ description: 'Number of vacant units' })
  @IsInt()
  vacant: number;

  @ApiPropertyOptional({ description: 'Number of reserved units' })
  @IsInt()
  reserved: number;

  @ApiPropertyOptional({ description: 'Total number of units' })
  @IsInt()
  total: number;
}

export class GroupedDataDto {
  @ApiPropertyOptional({ description: 'Month and year, e.g., February 2025' })
  @IsString()
  month: string;

  @ApiPropertyOptional({ description: 'List of date entries for the month' })
  data: MultiCalendarDateDto[];
}
