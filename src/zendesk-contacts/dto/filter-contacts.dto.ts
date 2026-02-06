import {
  IsOptional,
  IsString,
  IsEmail,
  IsBoolean,
  IsEnum,
  IsArray,
  IsDateString,
  IsNumber,
  Min,
  Max,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class FilterContactsDto {
  // Basic field filters
  @IsOptional()
  @IsString()
  user_id?: string;

  @IsOptional()
  @IsEmail()
  primary_email?: string;

  @IsOptional()
  @IsString()
  primary_phone?: string;

  @IsOptional()
  @IsString()
  reservation_id?: string;

  @IsOptional()
  @IsString()
  zendesk_user_id?: string;

  // Contact-specific filters
  @IsOptional()
  @IsString()
  contact_name?: string;

  @IsOptional()
  @IsEmail()
  contact_email?: string;

  @IsOptional()
  @IsString()
  contact_phone?: string;

  @IsOptional()
  @IsEnum([
    'primary_guest',
    'additional_guest',
    'zendesk_ticket',
    'external_crm',
    'support_ticket',
  ])
  contact_type?: string;

  @IsOptional()
  @IsString()
  additional_guest_id?: string;

  // Date range filters
  @IsOptional()
  @IsDateString()
  created_after?: string;

  @IsOptional()
  @IsDateString()
  created_before?: string;

  @IsOptional()
  @IsDateString()
  updated_after?: string;

  @IsOptional()
  @IsDateString()
  updated_before?: string;

  @IsOptional()
  @IsDateString()
  contact_added_after?: string;

  @IsOptional()
  @IsDateString()
  contact_added_before?: string;

  // Search filters
  @IsOptional()
  @IsString()
  search?: string; // General search across names, emails

  // Multiple values filters
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => (Array.isArray(value) ? value : [value]))
  reservation_ids?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => (Array.isArray(value) ? value : [value]))
  zendesk_user_ids?: string[];

  @IsOptional()
  @IsArray()
  @IsEnum(
    [
      'primary_guest',
      'additional_guest',
      'zendesk_ticket',
      'external_crm',
      'support_ticket',
    ],
    { each: true },
  )
  @Transform(({ value }) => (Array.isArray(value) ? value : [value]))
  contact_types?: string[];

  // Aggregation filters
  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1)
  min_contacts?: number;

  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1)
  max_contacts?: number;

  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1)
  min_reservations?: number;

  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1)
  max_reservations?: number;

  // Existence filters
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  has_phone?: boolean;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  has_zendesk_user?: boolean;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  has_reservations?: boolean;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  has_metadata?: boolean;

  // Pagination
  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  // Sorting
  @IsOptional()
  @IsEnum([
    'createdAt',
    'updatedAt',
    'primary_email',
    'user_id',
    'contacts_count',
    'reservations_count',
    '-createdAt',
    '-updatedAt',
    '-primary_email',
    '-user_id',
    '-contacts_count',
    '-reservations_count',
  ])
  sort?: string = '-createdAt';

  // Include options
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  include_contact_details?: boolean = true;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  include_metadata?: boolean = false;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  include_source_data?: boolean = false;
}

export class ContactsFilterResponse {
  data: any[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
  filters_applied: object;
  summary: {
    total_contacts: number;
    total_reservations: number;
    contact_types_breakdown: Record<string, number>;
  };
}
