import {
  IsOptional,
  IsString,
  IsNumber,
  Min,
  IsDateString,
  ValidateNested,
  IsArray,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';

export class PaymentFilterDto {
  /** Filter by apartment building name */
  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Filter by apartment building name',
    required: false,
  })
  building?: string;

  /** Filter by multiunit identifier */
  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Filter by multiunit identifier',
    required: false,
  })
  multiunitId?: string;

  /** Filter by vehicle type (partial match allowed) */
  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Filter by vehicle type (partial match allowed)',
    required: false,
  })
  vehicleType?: string;

  /** Filter by exact reservation identifier */
  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Filter by exact reservation identifier',
    required: false,
  })
  reservationId?: string;

  /** Filter by customer first or surname (partial match) */
  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Filter by customer first or surname (partial match)',
    required: false,
  })
  customerName?: string;

  /** Filter by channel */
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? [value] : value))
  @IsArray()
  @IsString({ each: true })
  @ApiProperty({
    description: 'Filter by channel',
    required: false,
    isArray: true,
    type: String,
  })
  channelName?: string[];

  /** Filter by owedOnly */
  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Filter by owedOnly',
    required: false,
  })
  alreadyPaidCheck?: boolean;

  /** Filter by owedOnly */
  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Filter by owedOnly',
    required: false,
  })
  owedOnly?: boolean;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description:
      'Filter reservations where date_to is greater than or equal to this date (format: YYYY-MM-DD)',
    required: false,
    example: '2024-01-01',
  })
  dateFrom?: string;

  /** Filter by date_to end range (inclusive) */
  @IsOptional()
  @IsString()
  @ApiProperty({
    description:
      'Filter reservations where date_to is less than or equal to this date (format: YYYY-MM-DD)',
    required: false,
    example: '2024-12-31',
  })
  dateTo?: string;

  /** Pagination: Page number */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  @Min(1)
  @ApiProperty({
    description: 'Page number for pagination',
    required: false,
    default: 1,
  })
  page?: number = 1;

  /** Pagination: Number of records per page */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  @Min(1)
  @ApiProperty({
    description: 'Number of records per page',
    required: false,
    default: 9,
  })
  limit?: number = 9;
}

export class FindPaymentsDto {
  /** Search term for payment ID, reservation ID, or email */
  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Search term for payment ID, reservation ID, or email',
    required: false,
  })
  search?: string;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Filter for status',
    required: false,
  })
  status?: string;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Filter for status',
    required: false,
  })
  reservationIdAvailable?: string;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description:
      'Filter payments that have a review_id (if true, shows entries with review_id)',
    required: false,
  })
  hasReview?: string;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description:
      'Filter payments where review is open (if true, shows where open = true)',
    required: false,
  })
  reviewOpen?: string;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Filter payments by dispute_status (exact match)',
    required: false,
  })
  disputeStatus?: string;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description:
      'Filter reservations where date_to is greater than or equal to this date (format: YYYY-MM-DD)',
    required: false,
    example: '2024-01-01',
  })
  dateFrom?: string;

  /** Filter by date_to end range (inclusive) */
  @IsOptional()
  @IsString()
  @ApiProperty({
    description:
      'Filter reservations where date_to is less than or equal to this date (format: YYYY-MM-DD)',
    required: false,
    example: '2024-12-31',
  })
  dateTo?: string;

  /** Pagination: Page number */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  @Min(1)
  @ApiProperty({
    description: 'Page number for pagination',
    required: false,
    default: 1,
  })
  page?: number = 1;

  /** Pagination: Number of records per page */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  @Min(1)
  @ApiProperty({
    description: 'Number of records per page',
    required: false,
    default: 10,
  })
  limit?: number = 10;
}

export class SuggestReservationDto {
  @IsString()
  @ApiProperty({
    description: 'Search reservation for payment ID',
  })
  paymentId: string;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Search param',
    required: false,
  })
  search?: string;

  /** Pagination: Page number */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  @Min(1)
  @ApiProperty({
    description: 'Page number for pagination',
    required: false,
    default: 1,
  })
  page?: number = 1;

  /** Pagination: Number of records per page */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  @Min(1)
  @ApiProperty({
    description: 'Number of records per page',
    required: false,
    default: 10,
  })
  limit?: number = 10;
}

export class UpdateReservationIdForPaymentDto {
  @IsString()
  @ApiProperty({
    description: 'payment ID for payment to be updated',
  })
  paymentId: string;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'reservation ID to update for payment',
  })
  reservationId: string;
}

export class UpdateAddonIdForPaymentDto {
  @IsString()
  @ApiProperty({
    description: 'payment ID for payment to be updated',
  })
  paymentId: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  @ApiProperty({
    description: 'addon ID to update for payment',
  })
  addonId: string;
}

export class UpdateAlreadyPaidForReservationDto {
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  @Min(1)
  @ApiProperty({
    description: 'Amount for already paid',
    required: true,
    default: 1,
  })
  amount: number;
}

export class GetChargeRefundSummaryDto {
  @IsString()
  @ApiProperty({
    description: 'charge ID for charge details',
  })
  chargeId: string;
}

export class GetInvoiceLineItemDto {
  @IsString()
  @ApiProperty({
    description: 'charge ID for charge details',
  })
  id: string;
}

export class SaveReservationAddonDto {
  @IsString()
  reservationId: string;

  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  service: string;

  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  cost: number;

  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  charge: number;

  @IsDateString()
  dueDate: string;

  @IsString()
  note: string;
}

export class UpdateReservationAddonDto {
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  id: string;

  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  service: string;

  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  cost: number;

  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  charge: number;

  @IsDateString()
  dueDate: string;

  @IsString()
  note: string;
}

export class DeleteReservationAddonDto {
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  id: string;
}

export class SplitReservationDto {
  @IsString() paymentId: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SplitDto)
  splits: SplitDto[];
}

class SplitDto {
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  amount: number;

  @IsOptional()
  @IsString()
  reservationId: string;
}

export class SendReminderInvoiceDto {
  @IsString()
  @ApiProperty({
    description: 'invoice ID for reminder',
  })
  invoiceId: string;
  @IsString()
  @ApiProperty({
    description: 'reservation ID for reminder',
  })
  reservationId: string;
}

export class UpdateInvoiceReservationIdDto {
  @IsString()
  @ApiProperty({
    description: 'Invoice ID to be updated',
  })
  invoiceId: string;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Reservation ID to associate with the invoice',
    required: false,
  })
  reservationId: string;
}

export class SuggestReservationForInvoiceDto {
  @IsString()
  @ApiProperty({
    description: 'Invoice ID to suggest reservations for',
  })
  invoiceId: string;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Search param',
    required: false,
  })
  search?: string;

  /** Pagination: Page number */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  @Min(1)
  @ApiProperty({
    description: 'Page number for pagination',
    required: false,
    default: 1,
  })
  page?: number = 1;

  /** Pagination: Number of records per page */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  @Min(1)
  @ApiProperty({
    description: 'Number of records per page',
    required: false,
    default: 10,
  })
  limit?: number = 10;
}
