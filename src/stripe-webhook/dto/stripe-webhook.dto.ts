import { IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class BackfillDto {
  @IsOptional()
  @IsString()
  @ApiProperty({
    description:
      'Filter reservations where date_to is greater than or equal to this date (format: YYYY-MM-DD)',
    required: false,
    example: '2024-01-01',
  })
  from?: string;

  /** Filter by date_to end range (inclusive) */
  @IsOptional()
  @IsString()
  @ApiProperty({
    description:
      'Filter reservations where date_to is less than or equal to this date (format: YYYY-MM-DD)',
    required: false,
    example: '2024-12-31',
  })
  to?: string;
}
