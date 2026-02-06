import {
  IsString,
  IsEmail,
  IsOptional,
  IsBoolean,
  IsEnum,
  IsArray,
  ValidateNested,
  IsNumber,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ContactInfoDto {
  @IsString()
  name: string;

  @IsEmail()
  email: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsEnum([
    'primary_guest',
    'additional_guest',
    'zendesk_ticket',
    'external_crm',
    'support_ticket',
  ])
  contact_type: string;

  @IsOptional()
  source_data?: any;

  @IsOptional()
  @IsString()
  source_id?: string;

  @IsOptional()
  @IsString()
  additional_guest_id?: string;
}

export class CreateZendeskContactDto {
  @IsOptional()
  @IsString()
  user_id?: string;

  @IsOptional()
  @IsEmail()
  primary_email?: string;

  @IsOptional()
  @IsString()
  primary_phone?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ContactInfoDto)
  contacts: ContactInfoDto[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  reservation_ids?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  zendesk_user_ids?: string[];

  @IsOptional()
  metadata?: any;
}
