import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsString } from 'class-validator';

export class PMSFieldsDto {
  @ApiPropertyOptional() property_id?: string;
  @ApiPropertyOptional() channel_name?: string;
  @ApiPropertyOptional() vehicle_type?: string;
  @ApiPropertyOptional() preferred_unit?: string;
  @ApiPropertyOptional() cancellation_fee_manual?: string;
  @ApiPropertyOptional() guest_email?: string;
  @ApiPropertyOptional() parking_spot_number?: string;
  @ApiPropertyOptional() access_code?: string;
  @ApiPropertyOptional() autohost_reservation_id?: string;
  @ApiPropertyOptional() show_unit_number?: string;
  @ApiPropertyOptional() apt_wifi?: string;
  @ApiPropertyOptional() apt_wifi_passwd?: string;
  @ApiPropertyOptional() apt_codes?: string;
  @ApiPropertyOptional() company_name?: string;
  @ApiPropertyOptional() pet_type?: string;
  @ApiPropertyOptional() company_tax_id?: string;
  @ApiPropertyOptional() notes?: string;
}

export class SwitchesDto {
  @ApiPropertyOptional() early_checkin?: boolean;
  @ApiPropertyOptional() checked_in?: boolean;
  @ApiPropertyOptional() checked_in_required?: boolean;
  @ApiPropertyOptional() jotform_required?: boolean;
  @ApiPropertyOptional() sms_opt_out_user?: boolean;
  @ApiPropertyOptional() booked_on_behalf_of?: boolean;
  @ApiPropertyOptional() late_checkout?: boolean;
  @ApiPropertyOptional() id_verified_user?: boolean;
  @ApiPropertyOptional() id_verified_user_required?: boolean;
  @ApiPropertyOptional() jotform_completed?: boolean;
  @ApiPropertyOptional() portal_farewell?: boolean;
  @ApiPropertyOptional() is_banned?: boolean;
  @ApiPropertyOptional() has_pet?: boolean;
  @ApiPropertyOptional() payment_link?: boolean;
  @ApiPropertyOptional() payment_link_required?: boolean;
  @ApiPropertyOptional() autohost_required?: boolean;
  @ApiPropertyOptional() portal_arrived?: boolean;
  @ApiPropertyOptional() vrbo_fee_waived?: boolean;
  @ApiPropertyOptional() checked_out?: boolean;
  @ApiPropertyOptional() incidental_payment_method?: boolean;
  @ApiPropertyOptional() incidental_payment_method_required?: boolean;
  @ApiPropertyOptional() autohost_completed?: boolean;
  @ApiPropertyOptional() show_billing_portal_options?: boolean;
  @ApiPropertyOptional() locked_unit_assignment?: boolean;
}

export class GuestSatisfactionDto {
  @ApiPropertyOptional() guest_had_issue?: boolean;
  @ApiPropertyOptional() gpt_guest_had_issue?: boolean;
  @ApiPropertyOptional() cleaning_complaint?: boolean;
}

export class ReservationCoreDto {
  @ApiPropertyOptional() after_fees?: number;
  @ApiPropertyOptional() client_price?: number;
  @ApiPropertyOptional() ru_price?: number;
  @ApiPropertyOptional() chargeable_price?: number;
  @ApiPropertyOptional() already_paid?: number;
  @ApiPropertyOptional() cleaning_fee?: number;
  @ApiPropertyOptional() cancel_type_id?: number;
  @ApiPropertyOptional() white_label_text?: string;
  @ApiPropertyOptional() length_of_stay?: number;
  @ApiPropertyOptional() comments?: string;
}

export class PermResDto {
  @ApiPropertyOptional() token?: string;
  @ApiPropertyOptional() preferred_phone?: string;
  @ApiPropertyOptional() parcel_pending_email?: string;
  @ApiPropertyOptional() payment_link_used?: boolean;
  @ApiPropertyOptional() disable_auto_messaging?: boolean;
  @ApiPropertyOptional() banned?: boolean;
  @ApiPropertyOptional() parcel_pending_exception?: boolean;
  @ApiPropertyOptional() autohost_approval_status?: string;
  @ApiPropertyOptional() buzzMode?: boolean;
  @ApiPropertyOptional() jotform_link?: string;
  @ApiPropertyOptional() hyatus_screening_approved?: boolean;
}

export class ApartmentAttributesDto {
  @ApiPropertyOptional() apt_ready?: string;
  @ApiPropertyOptional() trash_room_instructions?: string;
  @ApiPropertyOptional() elevator_instructions?: string;
  @ApiPropertyOptional() parking_instructions?: string;
  @ApiPropertyOptional() parking_garage_level?: string;
  @ApiPropertyOptional() parcel_pending_package_room?: string;
  @ApiPropertyOptional() parcel_pending_apt_exception?: boolean;
  @ApiPropertyOptional() parcel_pending_apt_exception_reason?: string;
  @ApiPropertyOptional() fortress?: string;
  @ApiPropertyOptional() show_admin_portal?: boolean;
}

export class EditReservationDto {
  @ApiPropertyOptional({ type: PMSFieldsDto }) pmsFields: PMSFieldsDto;
  @ApiPropertyOptional({ type: SwitchesDto }) switches: SwitchesDto;
  @ApiPropertyOptional({ type: GuestSatisfactionDto })
  guestSatisfaction: GuestSatisfactionDto;
  @ApiPropertyOptional({ type: ReservationCoreDto })
  reservation: ReservationCoreDto;
  @ApiPropertyOptional({ type: PermResDto }) permRes: PermResDto;
  @ApiPropertyOptional({ type: ApartmentAttributesDto })
  apartmentAttributes: ApartmentAttributesDto;

  @ApiPropertyOptional() user_notes?: string;

  @ApiPropertyOptional() user_id?: string;
  @ApiPropertyOptional() reservation_id?: string;
  @ApiPropertyOptional() multiunit_id?: string;

  @ApiPropertyOptional() guest_email?: string;
  @ApiPropertyOptional() channel_name?: string;
  @ApiPropertyOptional() vehicle_type?: string;
  @ApiPropertyOptional() preferred_unit?: string;
  @ApiPropertyOptional() cancellation_fee_manual?: string;
  @ApiPropertyOptional() parking_spot_number?: string;
  @ApiPropertyOptional() access_code?: string;
  @ApiPropertyOptional() access_buzzer_mode?: boolean;
  @ApiPropertyOptional() autohost_reservation_id?: string;
  @ApiPropertyOptional() show_unit_number?: string;
  @ApiPropertyOptional() apt_wifi?: string;
  @ApiPropertyOptional() apt_wifi_passwd?: string;
  @ApiPropertyOptional() apt_codes?: string;
  @ApiPropertyOptional() company_name?: string;
  @ApiPropertyOptional() pet_type?: string;
  @ApiPropertyOptional() company_tax_id?: string;
  @ApiPropertyOptional() notes?: string;
  @ApiPropertyOptional() cancellation_fee_approval_date?: string;
  @ApiPropertyOptional() guest_had_issue?: boolean;
  @ApiPropertyOptional() id_verified_user?: boolean;
  @ApiPropertyOptional() is_banned?: boolean;
  @ApiPropertyOptional() checked_in_required?: boolean;
  @ApiPropertyOptional() id_verified_user_required?: boolean;
  @ApiPropertyOptional() jotform_required?: boolean;
  @ApiPropertyOptional() sms_opt_out_user?: boolean;
  @ApiPropertyOptional() booked_on_behalf_of?: boolean;
  @ApiPropertyOptional() late_checkout?: boolean;
  @ApiPropertyOptional() payment_link?: boolean;
  @ApiPropertyOptional() payment_link_required?: boolean;
  @ApiPropertyOptional() incidental_payment_method?: boolean;
  @ApiPropertyOptional() incidental_payment_method_required?: boolean;
  @ApiPropertyOptional() autohost_required?: boolean;
  @ApiPropertyOptional() autohost_completed?: boolean;
  @ApiPropertyOptional() portal_arrived?: boolean;
  @ApiPropertyOptional() portal_farewell?: boolean;
  @ApiPropertyOptional() checked_out?: boolean;
  @ApiPropertyOptional() locked_unit_assignment?: boolean;
  @ApiPropertyOptional() show_billing_portal_options?: boolean;
  @ApiPropertyOptional() early_checkin?: boolean;
  @ApiPropertyOptional() jotform_completed?: boolean;
  @ApiPropertyOptional() selfie_id_required?: boolean;
  @ApiPropertyOptional() selfie_id_completed?: boolean;
  @ApiPropertyOptional() id_verified_submitted?: boolean;
  @ApiPropertyOptional() hyatus_screening_approved?: boolean;
  // Duplicated for direct access in flat SQL queries
  @ApiPropertyOptional() apt_ready?: string;
  @ApiPropertyOptional() trash_room_instructions?: string;
  @ApiPropertyOptional() elevator_instructions?: string;
  @ApiPropertyOptional() parking_instructions?: string;
  @ApiPropertyOptional() parking_garage_level?: string;
  @ApiPropertyOptional() parcel_pending_package_room?: string;
  @ApiPropertyOptional() parcel_pending_apt_exception?: boolean;
  @ApiPropertyOptional() parcel_pending_apt_exception_reason?: string;
  @ApiPropertyOptional() fortress?: string;
  @ApiPropertyOptional() show_admin_portal?: boolean;
}

export class FindLinkableBlocksDto {
  @IsEnum(['start', 'end'])
  linkType: 'start' | 'end';

  @IsString()
  multiUnitId: string;

  @IsDateString()
  resDateFrom: string;

  @IsDateString()
  resDateTo: string;
}
