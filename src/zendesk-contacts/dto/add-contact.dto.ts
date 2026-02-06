import { IsString, IsEmail, IsOptional, IsEnum } from 'class-validator';

export class AddContactDto {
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
