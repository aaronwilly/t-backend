import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsOptional, IsEnum } from 'class-validator';

export class RegisterTokenDto {
  @ApiProperty({
    description: 'FCM/Expo Push Token',
    example: 'ExponentPushToken[xxxxxxxxxxxxxx]',
  })
  @IsString()
  token: string;

  @ApiProperty({
    description: 'Platform',
    enum: ['ios', 'android', 'web'],
    example: 'ios',
  })
  @IsEnum(['ios', 'android', 'web'])
  platform: string;

  @ApiProperty({
    description: 'Device identifier',
    required: false,
    example: 'device-uuid-123',
  })
  @IsOptional()
  @IsString()
  deviceId?: string;

  @ApiProperty({
    description: 'Device name',
    required: false,
    example: 'iPhone 14 Pro',
  })
  @IsOptional()
  @IsString()
  deviceName?: string;

  @ApiProperty({
    description: 'OS version',
    required: false,
    example: '17.0',
  })
  @IsOptional()
  @IsString()
  osVersion?: string;

  @ApiProperty({
    description: 'App version',
    required: false,
    example: '1.0.0',
  })
  @IsOptional()
  @IsString()
  appVersion?: string;
}
