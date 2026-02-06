import {
  IsString,
  IsOptional,
  IsArray,
  IsNumber,
  IsBoolean,
} from 'class-validator';

export class ReservationUserMappingResponseDto {
  @IsString()
  reservation_id: string;

  @IsOptional()
  @IsString()
  user_id?: string;

  @IsString()
  action:
    | 'found_existing'
    | 'created_from_contact_match'
    | 'created_new_contact'
    | 'not_found';

  @IsOptional()
  @IsBoolean()
  reservation_table_updated?: boolean;

  @IsOptional()
  @IsString()
  contact_document_id?: string;

  @IsOptional()
  @IsString()
  matched_by?:
    | 'reservation_id'
    | 'primary_email'
    | 'primary_phone'
    | 'contact_email'
    | 'contact_phone';

  @IsOptional()
  @IsString()
  primary_email?: string;

  @IsOptional()
  @IsString()
  primary_phone?: string;

  @IsOptional()
  @IsNumber()
  contacts_count?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  reservation_ids?: string[];

  @IsOptional()
  @IsBoolean()
  reservation_added?: boolean;

  @IsOptional()
  details?: {
    guest_data?: any;
    additional_guests?: any[];
    zendesk_user_id?: number;
    existing_reservations_count?: number;
    new_contacts_added?: number;
  };

  @IsOptional()
  error?: string;

  @IsOptional()
  warnings?: string[];
}
