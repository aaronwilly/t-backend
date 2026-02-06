import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsEmail } from 'class-validator';

export class DeleteAccountDto {
  @ApiProperty({
    description: 'User email address',
    example: 'user@example.com',
  })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({
    description: 'Current password for verification',
    example: 'MyP@ssw0rd',
  })
  @IsString()
  @IsNotEmpty()
  password: string;

  @ApiProperty({
    description: 'Optional reason for account deletion',
    example: 'No longer need the service',
    required: false,
  })
  @IsString()
  @IsOptional()
  reason?: string;
}

export class DeleteAccountResponseDto {
  @ApiProperty({
    description: 'Success message',
    example: 'Account successfully deleted',
  })
  message: string;

  @ApiProperty({
    description: 'Email of the deleted account',
    example: 'user@example.com',
  })
  email: string;

  @ApiProperty({
    description: 'Deletion timestamp',
    example: '2025-11-14T12:00:00.000Z',
  })
  deletedAt: string;
}
