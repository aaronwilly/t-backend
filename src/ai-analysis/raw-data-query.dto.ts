import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString } from 'class-validator';

export class RawDataQueryDto {
  @ApiPropertyOptional({
    description: 'Start date (inclusive) in ISO format',
    example: '2025-11-16',
  })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({
    description: 'End date (inclusive) in ISO format',
    example: '2025-12-16',
  })
  @IsDateString()
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional({
    description: 'Optional filter by building name (apartment_attributes.building)',
  })
  @IsString()
  @IsOptional()
  building?: string;

  @ApiPropertyOptional({
    description: 'Optional filter by city name (multiunit_attributes.city)',
  })
  @IsString()
  @IsOptional()
  city?: string;
}

