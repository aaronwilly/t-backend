import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsEmail,
  IsEnum,
  IsOptional,
  IsBoolean,
  IsInt,
  ValidateIf,
} from 'class-validator';

export enum ContactType {
  PHONE = 'phone',
  EMAIL = 'email',
  THREAD = 'thread',
}

export enum ContactTypeCategory {
  PRIMARY_GUEST = 'primary_guest',
  ADDITIONAL_GUEST = 'additional_guest',
  ZENDESK_TICKET = 'zendesk_ticket',
  MANUAL = 'manual',
}

export class AddContactDto {
  @ApiProperty({
    description: 'Type of contact',
    enum: ContactType,
    example: ContactType.EMAIL,
  })
  @IsEnum(ContactType)
  type: ContactType;

  @ApiProperty({
    description: 'Contact value (email address, phone number, or thread ID)',
    example: 'john.doe@example.com',
  })
  @IsString()
  @ValidateIf((o) => o.type === ContactType.EMAIL)
  @IsEmail()
  value: string;

  @ApiPropertyOptional({
    description: 'Hyatus user ID associated with this contact',
    example: 'usr_123456',
  })
  @IsOptional()
  @IsString()
  hyatus_user_id?: string;

  @ApiPropertyOptional({
    description: 'Name of the contact',
    example: 'John Doe',
  })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({
    description: 'Contact type category',
    enum: ContactTypeCategory,
    example: ContactTypeCategory.MANUAL,
    default: ContactTypeCategory.MANUAL,
  })
  @IsOptional()
  @IsEnum(ContactTypeCategory)
  contact_type?: ContactTypeCategory;

  @ApiPropertyOptional({
    description: 'Source identifier (reservation_id, zendesk_identity_id, etc)',
    example: 'RES123456',
  })
  @IsOptional()
  @IsString()
  source_id?: string;

  @ApiPropertyOptional({
    description: 'Additional source data for reference',
  })
  @IsOptional()
  source_data?: any;
}

export class LinkContactToReservationDto {
  @ApiPropertyOptional({
    description: 'Contact ID to link (if linking existing contact)',
    example: 123,
  })
  @IsOptional()
  @IsInt()
  contact_id?: number;

  @ApiPropertyOptional({
    description: 'Role of the contact in the reservation',
    example: 'primary_guest',
  })
  @IsOptional()
  @IsString()
  role?: string;

  @ApiPropertyOptional({
    description: 'Set as primary phone contact for this reservation',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  is_primary_phone?: boolean;

  @ApiPropertyOptional({
    description: 'Set as primary email contact for this reservation',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  is_primary_email?: boolean;
}

export class GetOrCreateUserByContactDto {
  @ApiPropertyOptional({
    description: 'Email address',
    example: 'john.doe@example.com',
  })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiPropertyOptional({
    description: 'Phone number',
    example: '+1234567890',
  })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({
    description: 'Thread ID',
    example: 'thread_abc123xyz',
  })
  @IsOptional()
  @IsString()
  threadId?: string;

  @ApiPropertyOptional({
    description: 'First name of the contact',
    example: 'John',
  })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({
    description: 'Last name (surname) of the contact',
    example: 'Doe',
  })
  @IsOptional()
  @IsString()
  sur_name?: string;

  @ApiProperty({
    description: 'Secret key for authentication',
    example: 'your-secret-key',
  })
  @IsString()
  secret: string;
}
