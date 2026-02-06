import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsDateString,
  IsNumber,
  Min,
  IsEnum,
  IsNotEmpty,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum DateFilterType {
  TODAY = 'today',
  LAST_7_DAYS = 'last_7_days',
  LAST_30_DAYS = 'last_30_days',
  CUSTOM = 'custom',
}

export class GetLogsQueryDto {
  @ApiPropertyOptional({
    description: 'Log type filter',
    example: 'reservation_modification',
  })
  @IsOptional()
  @IsString()
  log_type?: string;

  @ApiPropertyOptional({
    description: 'Key type filter',
    example: 'reservation',
  })
  @IsOptional()
  @IsString()
  key_type?: string;

  @ApiPropertyOptional({
    description: 'Date from (YYYY-MM-DD format)',
    example: '2024-01-01',
  })
  @IsOptional()
  @IsDateString()
  date_from?: string;

  @ApiPropertyOptional({
    description: 'Date to (YYYY-MM-DD format)',
    example: '2024-12-31',
  })
  @IsOptional()
  @IsDateString()
  date_to?: string;

  @ApiPropertyOptional({
    description: 'Search in data field (soft search)',
    example: 'user_email@example.com',
  })
  @IsOptional()
  @IsString()
  data_search?: string;

  @ApiPropertyOptional({
    description: 'Search in key field (soft search)',
    example: 'RES-123',
  })
  @IsOptional()
  @IsString()
  key_search?: string;

  @ApiPropertyOptional({
    description: 'Quick date filter',
    enum: DateFilterType,
    example: DateFilterType.TODAY,
  })
  @IsOptional()
  @IsEnum(DateFilterType)
  date_filter?: DateFilterType;

  @ApiPropertyOptional({
    description: 'Page number (starts from 1)',
    example: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Number of items per page',
    example: 20,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  limit?: number = 20;
}

export class CreateLogDto {
  @ApiProperty({
    description: 'Key type',
    example: 'reservation',
  })
  @IsNotEmpty()
  @IsString()
  key_type: string;

  @ApiProperty({
    description: 'Key value',
    example: 'RES-123456',
  })
  @IsNotEmpty()
  @IsString()
  key: string;

  @ApiProperty({
    description: 'Log type',
    example: 'reservation_modification',
  })
  @IsNotEmpty()
  @IsString()
  log_type: string;

  @ApiProperty({
    description: 'Log data (JSON string or object)',
    example: '{"action": "updated", "field": "status"}',
  })
  @IsNotEmpty()
  data: any;
}

export class UpdateLogDto {
  @ApiPropertyOptional({
    description: 'Key type',
    example: 'reservation',
  })
  @IsOptional()
  @IsString()
  key_type?: string;

  @ApiPropertyOptional({
    description: 'Key value',
    example: 'RES-123456',
  })
  @IsOptional()
  @IsString()
  key?: string;

  @ApiPropertyOptional({
    description: 'Log type',
    example: 'reservation_modification',
  })
  @IsOptional()
  @IsString()
  log_type?: string;

  @ApiPropertyOptional({
    description: 'Log data (JSON string or object)',
    example: '{"action": "updated", "field": "status"}',
  })
  @IsOptional()
  data?: any;
}

export class LogResponseDto {
  @ApiProperty({ description: 'Log ID' })
  id: number;

  @ApiProperty({ description: 'Key type' })
  key_type: string;

  @ApiProperty({ description: 'Key value' })
  key: string;

  @ApiProperty({ description: 'Log type' })
  log_type: string;

  @ApiProperty({ description: 'Log data' })
  data: any;

  @ApiProperty({ description: 'Creation date' })
  date: Date;
}

export class PaginatedLogsResponseDto {
  @ApiProperty({ type: [LogResponseDto] })
  data: LogResponseDto[];

  @ApiProperty({ description: 'Total number of logs' })
  total: number;

  @ApiProperty({ description: 'Current page' })
  page: number;

  @ApiProperty({ description: 'Items per page' })
  limit: number;

  @ApiProperty({ description: 'Total pages' })
  totalPages: number;
}

export class DropdownOptionsDto {
  @ApiProperty({ description: 'Available log types', type: [String] })
  log_types: string[];

  @ApiProperty({ description: 'Available key types', type: [String] })
  key_types: string[];
}
