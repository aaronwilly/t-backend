// dto/query-calendar.dto.ts
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsDateString, IsMongoId } from 'class-validator';

export class QueryCalendarDto {
  @ApiPropertyOptional({
    description: 'External listing ID to filter by',
    example: 'listing_123456',
  })
  @IsOptional()
  @IsString()
  externalListingId?: string;

  @ApiPropertyOptional({
    description: 'Start date for date range filter',
    example: '2025-06-01',
  })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({
    description: 'End date for date range filter',
    example: '2025-06-30',
  })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({
    description: 'Owner user ID',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsMongoId()
  ownerId?: string;

  @ApiPropertyOptional({
    description: 'API Key ID',
    example: '507f1f77bcf86cd799439012',
  })
  @IsOptional()
  @IsMongoId()
  apiKeyId?: string;
}
