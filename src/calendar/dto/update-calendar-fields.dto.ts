// dto/update-calendar-fields.dto.ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNumber,
  IsBoolean,
  IsOptional,
  IsString,
  IsDateString,
  IsArray,
  IsMongoId,
  Min,
  Max,
} from 'class-validator';

export class UpdateCalendarFieldsDto {
  @ApiProperty({
    description: 'External listing ID (multi unit or single unit)',
    example: 'listing_123456',
  })
  @IsString()
  externalListingId: string;

  @ApiProperty({
    description: 'Date for the calendar entry',
    example: '2025-06-23',
  })
  @IsDateString()
  date: string;

  @ApiPropertyOptional({
    description: 'Minimum stay requirement in days',
    example: 2,
    minimum: 1,
    maximum: 365,
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(365)
  minStay?: number;

  @ApiPropertyOptional({
    description: 'Total capacity for the listing',
    example: 4,
    minimum: 1,
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  totalCapacity?: number;

  @ApiPropertyOptional({
    description: 'Total available units/spots',
    example: 2,
    minimum: 0,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  totalAvailable?: number;

  @ApiPropertyOptional({
    description: 'Whether the date is blocked',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  isBlocked?: boolean;

  @ApiPropertyOptional({
    description: 'Reservation IDs to add to this calendar entry',
    example: ['507f1f77bcf86cd799439011'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({ each: true })
  reservations?: string[];

  @ApiPropertyOptional({
    description: 'Manual block reservation IDs',
    example: ['507f1f77bcf86cd799439012'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({ each: true })
  manualBlockReservations?: string[];
}

export class BatchUpdateCalendarFieldsDto {
  @ApiProperty({
    description: 'Array of calendar updates',
    type: [UpdateCalendarFieldsDto],
  })
  @IsArray()
  updates: UpdateCalendarFieldsDto[];
}

export class CalendarUpdateResponseDto {
  @ApiProperty({
    description: 'Success status',
    example: true,
  })
  success: boolean;

  @ApiProperty({
    description: 'Number of calendar entries updated',
    example: 5,
  })
  updatedCount: number;

  @ApiPropertyOptional({
    description: 'Error message if any',
    example: 'Some updates failed',
  })
  error?: string;

  @ApiPropertyOptional({
    description: 'Details of failed updates',
    type: [Object],
  })
  failedUpdates?: Array<{
    externalListingId: string;
    date: string;
    error: string;
  }>;
}
