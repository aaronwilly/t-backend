import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsDateString,
  IsNumber,
  IsOptional,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsEnum,
} from 'class-validator';

export enum QuoteType {
  CURRENT_RATE = 'current_rate',
  SITE_RATE = 'site_rate',
  CUSTOM = 'custom',
}

export enum CancellationFeeOption {
  HALF = '50% cancellation fee',
  FULL = 'Full refund',
  CUSTOM = 'Custom',
  PERCENTAGE = 'Percentage',
  DEFAULT_POLICY = 'Default policy',
}

export class GetQuoteDto {
  @ApiProperty({
    description: 'Multiunit ID for the property',
    example: '67890',
  })
  @IsString()
  multiunit_id: string;

  @ApiProperty({
    description: 'Check-in date (YYYY-MM-DD format)',
    example: '2024-01-15',
  })
  @IsDateString()
  date_from: string;

  @ApiProperty({
    description: 'Check-out date (YYYY-MM-DD format)',
    example: '2024-01-20',
  })
  @IsDateString()
  date_to: string;

  @ApiProperty({
    description: 'Reservation ID for modification quotes',
    example: '12345',
  })
  @IsString()
  reservation_id: string;

  @ApiPropertyOptional({
    description: 'Quote type - current_rate, site_rate, or custom',
    enum: ['current_rate', 'site_rate', 'custom'],
    example: 'current_rate',
    default: 'current_rate',
  })
  @IsOptional()
  @IsString()
  @IsIn(['current_rate', 'site_rate', 'custom'])
  quote_type?: string;

  @ApiPropertyOptional({
    description: 'Cancellation fee option',
    enum: CancellationFeeOption,
    example: CancellationFeeOption.HALF,
  })
  @IsOptional()
  @IsEnum(CancellationFeeOption)
  cancellation_fee_option?: CancellationFeeOption;

  @ApiPropertyOptional({
    description:
      'Custom cancellation fee amount (required when option is CUSTOM)',
    example: 150.0,
  })
  @IsOptional()
  @IsNumber()
  custom_fee?: number;

  @ApiPropertyOptional({
    description:
      'Percentage for cancellation fee (required when option is PERCENTAGE)',
    example: 25,
    minimum: 0,
    maximum: 100,
  })
  @IsOptional()
  @IsNumber()
  percentage?: number;

  @ApiPropertyOptional({
    description: 'Number of guests',
    example: 2,
    default: 0,
  })
  @IsOptional()
  @IsNumber()
  number_of_guests?: number;

  @ApiPropertyOptional({
    description: 'Whether to waive cancellation fee',
    example: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  waive_cancellation_fee?: boolean;

  @ApiPropertyOptional({
    description: 'Type of operation',
    enum: ['cancellation', 'modification', 'extension'],
    example: 'modification',
  })
  @IsOptional()
  @IsString()
  @IsIn(['cancellation', 'modification', 'extension'])
  type?: string;

  @ApiPropertyOptional({
    description: 'Custom cost for quote type custom',
    example: 150.0,
  })
  @IsOptional()
  @IsNumber()
  cost?: number;
}

export class GetQuoteResponseDto {
  @ApiProperty({
    description: 'Extension or modification cost',
    example: 150.0,
  })
  extension_cost: number;

  @ApiProperty({
    description: 'Message describing the quote calculation',
    example: 'Length of stay is reduced, cost is negative.',
  })
  message: string;

  @ApiProperty({
    description: 'Detailed breakdown of the quote calculation',
  })
  breakdown: {
    message: string;
    change_cost: number;
    additional_guest_cost: number;
    change_in_guests: number;
    extension_nightly_rate: number;
    ext_los: number;
    penalty: number;
    switching_property: string;
    original_client_price: number;
    refundable_amount: number;
    future_owed: number;
  };
}

export class CancellationQuoteResponseDto {
  @ApiProperty({
    description: 'Cancellation fee amount',
    example: 75.0,
  })
  cancellation_fee: number;

  @ApiProperty({
    description: 'Refund amount to be returned to customer (display only)',
    example: 425.0,
  })
  refund_amount: number;

  @ApiProperty({
    description: 'Message describing the cancellation fee calculation',
    example: 'Cancellation fee calculated with 50% cancellation fee',
  })
  message: string;

  @ApiProperty({
    description: 'Breakdown of the cancellation calculation',
  })
  breakdown: {
    original_reservation_total: number;
    already_paid: number;
    days_before_checkin: number;
    cancellation_policy_applied: string;
    calculated_fee_before_cap: number;
    nightly_rate: number;
    max_fee_cap: number;
    final_cancellation_fee: number;
    refund_amount: number;
  };
}

export class GetCreationQuoteDto {
  @ApiProperty({
    description: 'Multiunit ID for the property',
    example: '2789103',
  })
  @IsString()
  @IsNotEmpty()
  multiunit_id: string;

  @ApiProperty({
    description: 'Check-in date (YYYY-MM-DD)',
    example: '2025-07-10',
  })
  @IsDateString()
  date_from: string;

  @ApiProperty({
    description: 'Check-out date (YYYY-MM-DD)',
    example: '2025-07-15',
  })
  @IsDateString()
  date_to: string;

  @ApiPropertyOptional({
    description: 'Number of guests',
    example: 2,
    default: 1,
  })
  @IsOptional()
  @IsNumber()
  number_of_guests?: number;

  @ApiPropertyOptional({
    description: 'Optional API Key ID (if needed downstream)',
    example: '67f500bda4f9f50224f6e2cb',
  })
  @IsOptional()
  @IsString()
  api_key_id?: string;
}

export class CreationQuoteResponseDto {
  @ApiProperty({
    description: 'Computed client price for the stay',
    example: 1250.0,
  })
  client_price: number;

  @ApiProperty({
    description: 'Human readable message about the quote',
    example: 'Calculated creation quote for 5 nights.',
  })
  message: string;

  @ApiProperty({ description: 'Breakdown of pricing components' })
  breakdown: {
    nights: number;
    base_price: number;
    additional_guest_cost: number;
    nightly_rate: number;
    number_of_guests: number;
  };

  @ApiProperty({
    description: 'Array of warnings about availability or other issues',
    example: [
      'No units available for selected dates',
      'Minimum stay requirement not met',
    ],
    required: false,
  })
  warnings?: string[];
}

export class CancellationRequestDto {
  @ApiProperty({
    description: 'Reservation ID to cancel',
    example: '12345',
  })
  @IsString()
  @IsNotEmpty()
  reservation_id: string;

  @ApiProperty({
    description: 'Cancellation fee option',
    enum: CancellationFeeOption,
    example: CancellationFeeOption.DEFAULT_POLICY,
  })
  @IsEnum(CancellationFeeOption)
  cancellation_fee_option: CancellationFeeOption;

  @ApiPropertyOptional({
    description:
      'Custom cancellation fee amount (required when option is CUSTOM)',
    example: 150.0,
  })
  @IsOptional()
  @IsNumber()
  custom_fee?: number;

  @ApiPropertyOptional({
    description:
      'Percentage for cancellation fee (required when option is PERCENTAGE)',
    example: 25,
    minimum: 0,
    maximum: 100,
  })
  @IsOptional()
  @IsNumber()
  percentage?: number;

  @ApiPropertyOptional({
    description: 'Whether to send confirmation email',
    example: true,
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  confirmation_email?: boolean;

  @ApiPropertyOptional({
    description: 'Additional comments for the cancellation',
    example: 'Customer requested cancellation due to emergency',
  })
  @IsOptional()
  @IsString()
  comments?: string;

  @ApiPropertyOptional({
    description: 'API Key ID for Rentals United credentials',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsString()
  apiKeyId?: string;
}

export class GetQuote2Dto {
  @ApiProperty({ example: '140124505', description: 'Reservation ID' })
  @IsString()
  @IsNotEmpty()
  reservation_id: string;

  @ApiProperty({
    example: '2025-07-10',
    description: 'New check-in date (YYYY-MM-DD)',
  })
  @IsString()
  @IsNotEmpty()
  date_from: string;

  @ApiProperty({
    example: '2025-07-15',
    description: 'New check-out date (YYYY-MM-DD)',
  })
  @IsString()
  @IsNotEmpty()
  date_to: string;

  @ApiProperty({
    example: 'modification',
    description: 'Type: modification|extension|cancellation',
  })
  @IsEnum(['modification', 'extension', 'cancellation'] as const)
  @IsNotEmpty()
  type: 'modification' | 'extension' | 'cancellation';

  @ApiProperty({
    example: 'current_rate',
    description: 'Quote type for extension: current_rate|site_rate|custom',
    required: false,
  })
  @IsOptional()
  @IsEnum(QuoteType)
  quote_type?: QuoteType;

  @ApiProperty({ example: 2, description: 'Number of guests', required: false })
  @IsOptional()
  @IsNumber()
  number_of_guests?: number;

  @ApiProperty({
    example: CancellationFeeOption.HALF,
    description: 'Cancellation fee option',
    required: false,
  })
  @IsOptional()
  @IsEnum(CancellationFeeOption)
  cancellation_fee_option?: CancellationFeeOption;

  @ApiProperty({
    example: 150.0,
    description:
      'Custom cancellation fee amount (required when option is CUSTOM)',
    required: false,
  })
  @IsOptional()
  @IsNumber()
  custom_fee?: number;

  @ApiProperty({
    example: 25,
    description:
      'Percentage for cancellation fee (required when option is PERCENTAGE)',
    required: false,
  })
  @IsOptional()
  @IsNumber()
  percentage?: number;

  @ApiProperty({
    example: false,
    description: 'Whether to waive cancellation fee',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  waive_cancellation_fee?: boolean;

  @ApiProperty({ example: '2789103', description: 'Property (multiunit) ID' })
  @IsString()
  @IsNotEmpty()
  multiunit_id: string;

  @ApiPropertyOptional({
    example: false,
    description: 'Whether this is a split reservation',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  split_reservation?: boolean;

  @ApiPropertyOptional({
    example: '2025-05-12',
    description: 'Second reservation check-in date (for split reservations)',
    required: false,
  })
  @IsOptional()
  @IsString()
  second_date_from?: string;

  @ApiPropertyOptional({
    example: '2025-09-11',
    description: 'Second reservation check-out date (for split reservations)',
    required: false,
  })
  @IsOptional()
  @IsString()
  second_date_to?: string;

  @ApiPropertyOptional({
    example: '67f500bda4f9f50224f6e2cb',
    description: 'API Key ID for Rentals United credentials',
    required: false,
  })
  @IsOptional()
  @IsString()
  apiKeyId?: string;

  @ApiPropertyOptional({
    example: '50_percent',
    description:
      'Penalty option for modifications: 50_percent, custom_amount, or custom_percent',
    enum: ['50_percent', 'custom_amount', 'custom_percent'],
    required: false,
  })
  @IsOptional()
  @IsString()
  @IsIn(['50_percent', 'custom_amount', 'custom_percent'])
  penalty_option?: '50_percent' | 'custom_amount' | 'custom_percent';

  @ApiPropertyOptional({
    example: 20,
    description:
      'Custom penalty amount (required when penalty_option is custom_amount)',
    required: false,
  })
  @IsOptional()
  @IsNumber()
  penalty_custom_amount?: number;

  @ApiPropertyOptional({
    example: 75,
    description:
      'Custom penalty percentage 0-100 (required when penalty_option is custom_percent)',
    minimum: 0,
    maximum: 100,
    required: false,
  })
  @IsOptional()
  @IsNumber()
  penalty_custom_percentage?: number;
}
