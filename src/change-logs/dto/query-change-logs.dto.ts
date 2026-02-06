import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsInt,
  Min,
  IsDateString,
} from 'class-validator';
import { Type } from 'class-transformer';
import { TableName } from './log-change.dto';

export class QueryChangeLogsDto {
  @ApiPropertyOptional({
    description:
      'Search across record ID, field name, old value, new value, and changed by',
    example: 'BE101C',
  })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({
    description: 'Filter by table name',
    enum: TableName,
    example: 'apartment_attributes',
  })
  @IsString()
  @IsOptional()
  tableName?: TableName;

  @ApiPropertyOptional({
    description: 'Filter by record ID (partial match, case-insensitive)',
    example: 'BE101C',
  })
  @IsString()
  @IsOptional()
  recordId?: string;

  @ApiPropertyOptional({
    description: 'Filter by field name (partial match, case-insensitive)',
    example: 'apt_ready',
  })
  @IsString()
  @IsOptional()
  fieldName?: string;

  @ApiPropertyOptional({
    description:
      'Filter by who made the change (partial match, case-insensitive)',
    example: 'admin@gptguest.com',
  })
  @IsString()
  @IsOptional()
  changedBy?: string;

  @ApiPropertyOptional({
    description: 'Filter by source service (partial match, case-insensitive)',
    example: 'zendesk_listing_service',
  })
  @IsString()
  @IsOptional()
  source?: string;

  @ApiPropertyOptional({
    description: 'Filter by reservation ID (partial match, case-insensitive)',
    example: 'RU123456',
  })
  @IsString()
  @IsOptional()
  reservationId?: string;

  @ApiPropertyOptional({
    description: 'Filter by start date (YYYY-MM-DD)',
    example: '2025-01-01',
  })
  @IsDateString()
  @IsOptional()
  dateFrom?: string;

  @ApiPropertyOptional({
    description: 'Filter by end date (YYYY-MM-DD)',
    example: '2025-12-31',
  })
  @IsDateString()
  @IsOptional()
  dateTo?: string;

  @ApiPropertyOptional({
    description: 'Page number',
    example: 1,
    default: 1,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Number of records per page',
    example: 50,
    default: 50,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  limit?: number = 50;
}

export class ChangeLogResponseDto {
  @ApiPropertyOptional()
  id: number;

  @ApiPropertyOptional()
  tableName: string;

  @ApiPropertyOptional()
  recordId: string;

  @ApiPropertyOptional()
  fieldName: string;

  @ApiPropertyOptional()
  oldValue: string;

  @ApiPropertyOptional()
  newValue: string;

  @ApiPropertyOptional()
  changedBy: string;

  @ApiPropertyOptional()
  changedAt: string;

  @ApiPropertyOptional()
  source: string;

  @ApiPropertyOptional()
  reservationId: string;

  @ApiPropertyOptional()
  ipAddress: string;

  @ApiPropertyOptional()
  userAgent: string;

  @ApiPropertyOptional()
  metadata: Record<string, any>;
}

export class ChangeLogsPaginatedResponseDto {
  @ApiPropertyOptional({ type: [ChangeLogResponseDto] })
  data: ChangeLogResponseDto[];

  @ApiPropertyOptional()
  total: number;

  @ApiPropertyOptional()
  page: number;

  @ApiPropertyOptional()
  limit: number;

  @ApiPropertyOptional()
  totalPages: number;
}
