import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsDateString,
  IsNumber,
  IsOptional,
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsIn,
} from 'class-validator';
import { CancellationFeeOption } from './get-quote.dto';

export class ModifyReservationDto {
  @ApiPropertyOptional({
    description:
      'API Key ID for Rentals United credentials (required for regular reservations)',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsString()
  apiKeyId?: string;

  @ApiProperty({
    description: 'Reservation ID to modify',
    example: '12345',
  })
  @IsString()
  @IsNotEmpty()
  reservation_id: string;

  @ApiPropertyOptional({
    description: 'Multiunit ID for property change',
    example: '67890',
  })
  @IsOptional()
  @IsString()
  multiunit_id?: string;

  @ApiPropertyOptional({
    description: 'New check-in date (YYYY-MM-DD format)',
    example: '2024-01-15',
  })
  @IsOptional()
  @IsDateString()
  date_from?: string;

  @ApiPropertyOptional({
    description: 'New check-out date (YYYY-MM-DD format)',
    example: '2024-01-20',
  })
  @IsOptional()
  @IsDateString()
  date_to?: string;

  @ApiPropertyOptional({
    description: 'comments',
    example: 'testing',
  })
  @IsOptional()
  @IsString()
  comments?: string;

  @ApiPropertyOptional({
    description: 'New number of guests',
    example: 2,
  })
  @IsOptional()
  @IsNumber()
  number_of_guests?: number;

  @ApiProperty({
    description: 'Type of modification',
    enum: ['extension', 'modification', 'cancellation'],
    example: 'extension',
  })
  @IsString()
  @IsNotEmpty()
  @IsIn(['extension', 'modification', 'cancellation'])
  type: 'extension' | 'modification' | 'cancellation';

  @ApiPropertyOptional({
    description:
      'Cost for the modification (additional cost for extension/modification or cancellation fee for cancellation)',
    example: 150.0,
  })
  @IsOptional()
  @IsNumber()
  cost?: number;

  @ApiPropertyOptional({
    description: 'Whether to send confirmation email',
    example: true,
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  confirmation_email?: boolean;

  @ApiPropertyOptional({
    description:
      'Split reservation flag - when true, splits the reservation into two',
    example: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  split_reservation?: boolean;

  @ApiPropertyOptional({
    description:
      'Split date - the date where the first reservation ends (YYYY-MM-DD format). If not provided, will automatically split at the midpoint of the reservation.',
    example: '2024-01-15',
  })
  @IsOptional()
  @IsDateString()
  split_date?: string;

  @ApiPropertyOptional({
    description:
      'Overlap days between the two split reservations (0 or positive number)',
    example: 1,
    default: 1,
  })
  @IsOptional()
  @IsNumber()
  overlap_days?: number;

  @ApiPropertyOptional({
    description:
      'Second reservation check-in date for split reservations (YYYY-MM-DD format)',
    example: '2024-01-15',
  })
  @IsOptional()
  @IsDateString()
  second_date_from?: string;

  @ApiPropertyOptional({
    description:
      'Second reservation check-out date for split reservations (YYYY-MM-DD format)',
    example: '2024-01-20',
  })
  @IsOptional()
  @IsDateString()
  second_date_to?: string;

  @ApiPropertyOptional({
    description: 'Modification affect on total',
    example: 'increase',
  })
  @IsOptional()
  @IsString()
  modification_affect_on_total?: string;

  @ApiPropertyOptional({
    description: 'Whether to waive cancellation fee',
    example: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  waive_cancellation_fee?: boolean;

  @ApiPropertyOptional({
    description:
      'Quote type for modification/extension - current_rate, site_rate, or custom',
    enum: ['current_rate', 'site_rate', 'custom'],
    example: 'current_rate',
    default: 'current_rate',
  })
  @IsOptional()
  @IsString()
  @IsIn(['current_rate', 'site_rate', 'custom'])
  quote_type?: string;

  @ApiPropertyOptional({
    description:
      'Cancellation fee option (only used when type is cancellation)',
    enum: [
      'Full refund',
      'Custom',
      'Percentage',
      '50% cancellation fee',
      'Default policy',
    ],
    example: 'Default policy',
  })
  @IsOptional()
  @IsString()
  @IsIn([
    'Full refund',
    'Custom',
    'Percentage',
    '50% cancellation fee',
    'Default policy',
  ])
  cancellation_fee_option?: CancellationFeeOption;

  @ApiPropertyOptional({
    description:
      'Custom cancellation fee amount (only used when cancellation_fee_option is Custom)',
    example: 250.0,
  })
  @IsOptional()
  @IsNumber()
  custom_fee?: number;

  @ApiPropertyOptional({
    description:
      'Manual cancellation fee amount (alias for custom_fee, only used when cancellation_fee_option is Custom)',
    example: 250.0,
  })
  @IsOptional()
  @IsNumber()
  manual_cancellation_fee?: number;

  @ApiPropertyOptional({
    description:
      'Percentage for cancellation fee (only used when cancellation_fee_option is Percentage)',
    example: 25,
  })
  @IsOptional()
  @IsNumber()
  percentage?: number;

  @ApiPropertyOptional({
    description:
      'Penalty option for modifications: 50_percent, custom_amount, or custom_percent',
    enum: ['50_percent', 'custom_amount', 'custom_percent'],
    example: '50_percent',
  })
  @IsOptional()
  @IsString()
  @IsIn(['50_percent', 'custom_amount', 'custom_percent'])
  penalty_option?: '50_percent' | 'custom_amount' | 'custom_percent';

  @ApiPropertyOptional({
    description:
      'Custom penalty amount (required when penalty_option is custom_amount)',
    example: 20.0,
  })
  @IsOptional()
  @IsNumber()
  penalty_custom_amount?: number;

  @ApiPropertyOptional({
    description:
      'Custom penalty percentage 0-100 (required when penalty_option is custom_percent)',
    example: 75,
    minimum: 0,
    maximum: 100,
  })
  @IsOptional()
  @IsNumber()
  penalty_custom_percentage?: number;
}
