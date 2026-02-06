import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class UpdateHighRiskDto {
  @ApiProperty({
    description: 'High risk flag value',
    example: true,
  })
  @IsBoolean()
  highRisk: boolean;

  @ApiPropertyOptional({
    description: 'Reason for flagging as high risk',
    example: 'Guest has history of property damage',
  })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class HighRiskCheckResponse {
  @ApiProperty({
    description: 'Whether the reservation is flagged as high risk',
  })
  isHighRisk: boolean;

  @ApiProperty({ description: 'Warning message if high risk' })
  message?: string;

  @ApiProperty({ description: 'Whether override is allowed' })
  canOverride: boolean;
}
