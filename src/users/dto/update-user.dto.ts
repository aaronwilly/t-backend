import { PartialType } from '@nestjs/mapped-types';
import { CreateAdminUserDto } from './create-user.dto';
import { IsOptional, IsString, IsEmail } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateAdminUserDto extends PartialType(CreateAdminUserDto) {
  @ApiProperty({
    description: 'Current password for verification',
    required: false,
  })
  @IsOptional()
  @IsString()
  currentPassword?: string;

  password?: string;

  @ApiProperty({
    description:
      'Alternative email for Slack lookup when different from primary email',
    required: false,
    nullable: true,
  })
  @IsOptional()
  @IsEmail()
  slack_email?: string;
}

export class ChangeRoleDto {
  @ApiProperty({
    description: 'New role for the user',
    enum: ['admin', 'super_admin', 'customer', 'task_user'],
  })
  @IsString()
  role: string;
}

export class UpdateSlackEmailDto {
  @ApiProperty({
    description:
      'Alternative email for Slack lookup when different from primary email',
    required: false,
    nullable: true,
  })
  @IsOptional()
  @IsEmail()
  slack_email?: string;
}
