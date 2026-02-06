import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

export class CheckAvailabilityDto {
  @ApiProperty({
    description: 'Property ID to check availability for',
    example: '3482048',
  })
  @IsNotEmpty()
  @IsString()
  propertyId: string;

  @ApiProperty({
    description: 'Start date in YYYY-MM-DD format',
    example: '2025-11-01',
  })
  @IsNotEmpty()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dateFrom must be in YYYY-MM-DD format',
  })
  dateFrom: string;

  @ApiProperty({
    description: 'End date in YYYY-MM-DD format',
    example: '2025-11-05',
  })
  @IsNotEmpty()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dateTo must be in YYYY-MM-DD format',
  })
  dateTo: string;
}

export class AvailabilityDayDto {
  @ApiProperty({
    description: 'Date in YYYY-MM-DD format',
    example: '2025-11-01',
  })
  date: string;

  @ApiProperty({
    description: 'Whether the property is available for this date',
    example: true,
  })
  isAvailable: boolean;

  @ApiProperty({
    description: 'Minimum number of nights required for booking',
    example: 2,
  })
  minStay: number;

  @ApiProperty({
    description: 'Number of units available',
    example: 1,
  })
  availableUnits: number;

  @ApiProperty({
    description: 'Price per night for this date',
    example: 150.0,
  })
  price: number;
}

export class CheckAvailabilityResponseDto {
  @ApiProperty({
    description: 'Success status',
    example: true,
  })
  success: boolean;

  @ApiProperty({
    description: 'Property ID',
    example: '3482048',
  })
  propertyId: string;

  @ApiProperty({
    description: 'Date range',
    example: { from: '2025-11-01', to: '2025-11-05' },
  })
  dateRange: {
    from: string;
    to: string;
  };

  @ApiProperty({
    description: 'Array of daily availability data (excludes blocked dates)',
    type: [AvailabilityDayDto],
  })
  availability: AvailabilityDayDto[];

  @ApiProperty({
    description: 'Summary of availability',
    example: {
      totalDays: 4,
      availableDays: 3,
      blockedDays: 1,
    },
  })
  summary: {
    totalDays: number;
    availableDays: number;
    blockedDays: number;
  };
}
