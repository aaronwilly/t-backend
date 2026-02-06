import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Matches } from 'class-validator';

export class UpdatePreferencesDto {
  @ApiProperty({
    description: 'Enable task assigned notifications',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  taskAssigned?: boolean;

  @ApiProperty({
    description: 'Enable task updated notifications',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  taskUpdated?: boolean;

  @ApiProperty({
    description: 'Enable task completed notifications',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  taskCompleted?: boolean;

  @ApiProperty({
    description: 'Enable comment added notifications',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  commentAdded?: boolean;

  @ApiProperty({
    description: 'Enable general notifications',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  general?: boolean;

  @ApiProperty({
    description: 'Enable push notifications',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  pushEnabled?: boolean;

  @ApiProperty({
    description: 'Enable email notifications',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  emailEnabled?: boolean;

  @ApiProperty({
    description: 'Quiet hours start time (HH:mm format)',
    required: false,
    example: '22:00',
  })
  @IsOptional()
  @IsString()
  @Matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, {
    message: 'quietHoursStart must be in HH:mm format',
  })
  quietHoursStart?: string;

  @ApiProperty({
    description: 'Quiet hours end time (HH:mm format)',
    required: false,
    example: '08:00',
  })
  @IsOptional()
  @IsString()
  @Matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, {
    message: 'quietHoursEnd must be in HH:mm format',
  })
  quietHoursEnd?: string;
}
