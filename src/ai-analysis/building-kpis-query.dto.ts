import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional } from 'class-validator';

export class BuildingKpisQueryDto {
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
}

