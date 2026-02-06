import {
  IsEmail,
  IsNotEmpty,
  IsString,
  IsOptional,
  IsEnum,
  IsNumber,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateAdminUserDto {
  @ApiProperty({ description: 'Username for the user' })
  @IsNotEmpty()
  @IsString()
  username: string;

  @ApiProperty({ description: 'Email address of the user' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({
    description:
      'Alternative email for Slack lookup when different from primary email',
    required: false,
    nullable: true,
  })
  @IsOptional()
  @IsEmail()
  slack_email?: string;

  @ApiProperty({ description: 'Password for the user' })
  @IsNotEmpty()
  @IsString()
  password: string;

  @ApiProperty({
    description: 'Role of the user',
    enum: ['admin', 'super_admin', 'customer', 'task_user'],
    default: 'customer',
  })
  @IsOptional()
  @IsEnum(['admin', 'super_admin', 'customer', 'task_user'])
  role?: string;

  @ApiProperty({ description: 'Logo URL for the user', required: false })
  @IsOptional()
  @IsString()
  logo?: string;

  @ApiProperty({
    description: 'Breezeway user ID for task assignment mapping',
    required: false,
  })
  @IsOptional()
  @IsNumber()
  breezeway_user_id?: number;

  @ApiProperty({
    description: 'Preferred language code for the user (e.g. "en", "es")',
    required: false,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  preferred_language?: string;
}
