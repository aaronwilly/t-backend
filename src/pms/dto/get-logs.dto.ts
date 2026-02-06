import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LogStatus } from '../schemas/logs.schema';
import {
  IsString,
  IsOptional,
  IsEnum,
  IsDateString,
  IsNumber,
} from 'class-validator';
class GetLogsDto {
  @IsString()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  externalListingId?: string;

  @IsString()
  @IsOptional()
  reservationId?: string;

  @IsString()
  @IsOptional()
  type?: string;

  @IsString()
  @IsOptional()
  logTypes?: string;
}

class LogEntryDto {
  @ApiProperty({ description: 'Unique identifier of the log entry' })
  @IsString()
  _id: string;

  @ApiProperty({ description: 'External listing ID associated with the log' })
  @IsString()
  externalListingId: string;

  @ApiProperty({
    enum: LogStatus,
    description: 'Status level of the log entry',
  })
  @IsEnum(LogStatus)
  status: LogStatus;

  @ApiProperty({ description: 'Log message content' })
  @IsString()
  log: string;

  @ApiProperty({ description: 'Type/category of the log entry' })
  @IsString()
  type: string;

  @ApiPropertyOptional({ description: 'Associated email address' })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ description: 'Process ID' })
  @IsString()
  @IsOptional()
  pid?: string;

  @ApiProperty({ description: 'Timestamp when the log was created' })
  @IsDateString()
  createdAt: string;

  @ApiProperty({ description: 'Timestamp when the log was last updated' })
  @IsDateString()
  updatedAt: string;

  @ApiProperty({ description: 'Log severity level (1-4)' })
  @IsNumber()
  level: number;
}

class LogsPaginationResponseDto {
  @ApiProperty({ type: [LogEntryDto], description: 'Array of log entries' })
  logs: LogEntryDto[];

  @ApiProperty({ description: 'Total number of available logs', example: 150 })
  total: number;

  @ApiProperty({ description: 'Current page number', example: 1 })
  page: number;

  @ApiProperty({ description: 'Number of items per page', example: 10 })
  pageSize: number;

  @ApiProperty({
    description: 'Total number of pages',
    example: 15,
    minimum: 0,
  })
  totalPages: number;
}

class GetLogsResponseDto {
  @ApiProperty({ description: 'Indicates if the request was successful' })
  success: boolean;

  @ApiProperty({ description: 'Message describing the result' })
  message: string;

  @ApiProperty({
    type: LogsPaginationResponseDto,
    description: 'Paginated log data with metadata',
  })
  data: LogsPaginationResponseDto;
}

class LogFiltersDataDto {
  @ApiProperty({ type: [String], description: 'Array of unique listing IDs' })
  listingIds: string[];

  @ApiProperty({
    type: [String],
    description: 'Array of unique reservation IDs',
  })
  reservationIds: string[];

  @ApiProperty({ type: [String], description: 'Array of unique log types' })
  types: string[];
}

class GetLogFiltersResponseDto {
  @ApiProperty({ type: LogFiltersDataDto, description: 'Filter values data' })
  data: LogFiltersDataDto;
}

export {
  GetLogsResponseDto,
  GetLogsDto,
  LogEntryDto,
  GetLogFiltersResponseDto,
};
