import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString } from 'class-validator';

export class ConversationSummariesKpisQueryDto {
  @ApiPropertyOptional({
    description: 'Building name from apartment_attributes.building',
  })
  @IsString()
  @IsOptional()
  building?: string;

  @ApiPropertyOptional({
    description: 'Start date (inclusive) in ISO format',
    example: '2025-11-13',
  })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({
    description: 'End date (inclusive) in ISO format',
    example: '2025-12-13',
  })
  @IsDateString()
  @IsOptional()
  endDate?: string;
}

