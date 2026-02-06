import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsDateString,
  IsArray,
  IsBoolean,
} from 'class-validator';

// Updated DTO with support for multiple listings
export class CreateLosRecordsDto {
  @ApiProperty({
    description:
      'The Hostaway listing ID (same as property ID in fspPricingMelted table)',
    example: '2789103',
    required: false,
  })
  @IsOptional()
  @IsString()
  listingId?: string;

  @ApiProperty({
    description: 'Array of Hostaway listing IDs for batch processing',
    example: ['2789103', '2789104', '2789105'],
    required: false,
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  listingIds?: string[];

  @ApiProperty({
    description: 'The start date for filtering records (YYYY-MM-DD)',
    example: '2023-01-01',
    required: false,
  })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiProperty({
    description: 'The end date for filtering records (YYYY-MM-DD)',
    example: '2023-12-31',
    required: false,
  })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiProperty({
    description: 'Whether to use CSV format for creating LOS records',
    example: false,
    required: false,
    default: false,
  })
  @IsOptional()
  useCsvFormat?: boolean;

  @ApiProperty({
    description:
      'Return immediately without waiting for processing to complete',
    example: true,
    required: false,
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  async?: boolean = true;

  @ApiProperty({
    description: 'Push Weekly and Monthly discount',
    example: false,
    required: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  weekMonthDiscount?: boolean = false;
}
// Response DTO for batch processing
export class BatchLosResponseDto {
  @ApiProperty({
    description: 'Array of results for each listing',
    type: 'array',
    items: {
      type: 'object',
      properties: {
        listingId: { type: 'string' },
        success: { type: 'boolean' },
        data: { type: 'object' },
        error: { type: 'string' },
      },
    },
  })
  results: Array<{
    listingId: string;
    success: boolean;
    data?: any;
    error?: string;
  }>;

  @ApiProperty({
    description: 'Total number of listings processed',
    example: 5,
  })
  totalProcessed: number;

  @ApiProperty({
    description: 'Number of successful listings',
    example: 4,
  })
  successCount: number;

  @ApiProperty({
    description: 'Number of failed listings',
    example: 1,
  })
  failureCount: number;
}

export class LosResponseDto {
  @ApiProperty({
    description: 'Status of the operation',
    example: 'success',
  })
  status: string;

  @ApiProperty({
    description: 'Message describing the result',
    example: 'Created 10 LOS records',
  })
  message: string;

  @ApiProperty({
    description: 'The created LOS records or CSV lines',
    example: [
      {
        checkin: '2023-01-01',
        occupancy: 1,
        prices: '1,100.00,2,200.00,3,300.00',
      },
    ],
  })
  records?: any[];

  @ApiProperty({
    description: 'The API response from Hostaway',
    example: {
      status: 'success',
      result: [
        {
          id: 1,
          accountId: 1,
          listingMapId: '123456',
          checkin: '2023-01-01',
          occupancy: 1,
          prices: '1,100.00,2,200.00,3,300.00',
        },
      ],
    },
  })
  response?: any;
}
