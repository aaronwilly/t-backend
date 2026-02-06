import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, IsNumber, IsIn, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class ListReservationAddonsQueryDto {
  @ApiProperty({
    required: false,
    description:
      'Search by reservation ID, addon name, service details, or guest name',
    example: 'cleaning',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by payment status',
    enum: [
      'all',
      'fully_paid',
      'not_fully_paid',
      'positive_balance',
      'negative_balance',
    ],
    example: 'not_fully_paid',
  })
  @IsOptional()
  @IsString()
  @IsIn([
    'all',
    'fully_paid',
    'not_fully_paid',
    'positive_balance',
    'negative_balance',
  ])
  payment_status?:
    | 'all'
    | 'fully_paid'
    | 'not_fully_paid'
    | 'positive_balance'
    | 'negative_balance';

  @ApiProperty({
    required: false,
    description: 'Filter by property internal name',
    example: 'BSTNEW0001',
  })
  @IsOptional()
  @IsString()
  property?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by guest name (first or last name)',
    example: 'John',
  })
  @IsOptional()
  @IsString()
  guest_name?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by check-in date start (YYYY-MM-DD)',
    example: '2025-01-01',
  })
  @IsOptional()
  @IsString()
  date_from_start?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by check-in date end (YYYY-MM-DD)',
    example: '2025-12-31',
  })
  @IsOptional()
  @IsString()
  date_from_end?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by check-out date start (YYYY-MM-DD)',
    example: '2025-01-01',
  })
  @IsOptional()
  @IsString()
  date_to_start?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by check-out date end (YYYY-MM-DD)',
    example: '2025-12-31',
  })
  @IsOptional()
  @IsString()
  date_to_end?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by due date start (YYYY-MM-DD)',
    example: '2025-01-01',
  })
  @IsOptional()
  @IsString()
  due_date_start?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by due date end (YYYY-MM-DD)',
    example: '2025-12-31',
  })
  @IsOptional()
  @IsString()
  due_date_end?: string;

  @ApiProperty({
    required: false,
    description: 'Sort by field',
    enum: ['due_date', 'created_date', 'cost', 'owed', 'guest_name'],
    example: 'created_date',
  })
  @IsOptional()
  @IsString()
  @IsIn(['due_date', 'created_date', 'cost', 'owed', 'guest_name'])
  sort_by?: 'due_date' | 'created_date' | 'cost' | 'owed' | 'guest_name';

  @ApiProperty({
    required: false,
    description: 'Sort order',
    enum: ['ASC', 'DESC'],
    example: 'DESC',
  })
  @IsOptional()
  @IsString()
  @IsIn(['ASC', 'DESC'])
  sort_order?: 'ASC' | 'DESC';

  @ApiProperty({
    required: false,
    description: 'Page number',
    example: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number;

  @ApiProperty({
    required: false,
    description: 'Items per page',
    example: 20,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  limit?: number;
}

export class ReservationAddonDto {
  @ApiProperty({ description: 'Addon assignment ID' })
  id: number;

  @ApiProperty({ description: 'Reservation ID' })
  reservation_id: string;

  @ApiProperty({ description: 'Addon ID from catalog' })
  addon_id: number;

  @ApiProperty({ description: 'Addon name' })
  addon_name: string;

  @ApiProperty({ description: 'Total cost', required: false })
  cost?: number;

  @ApiProperty({ description: 'Amount charged/paid', required: false })
  charged?: number;

  @ApiProperty({ description: 'Amount owed (cost - charged)', required: false })
  owed?: number;

  @ApiProperty({ description: 'Due date', required: false })
  due_date?: string;

  @ApiProperty({ description: 'Service details/notes', required: false })
  service_details?: string;

  @ApiProperty({ description: 'Guest first name', required: false })
  name?: string;

  @ApiProperty({ description: 'Guest last name', required: false })
  sur_name?: string;

  @ApiProperty({ description: 'Check-in date', required: false })
  date_from?: string;

  @ApiProperty({ description: 'Check-out date', required: false })
  date_to?: string;

  @ApiProperty({ description: 'Property internal name', required: false })
  property_id?: string;

  @ApiProperty({
    description: 'Payment state (paid, pending, partial)',
    required: false,
  })
  payment_state?: 'paid' | 'pending' | 'partial';

  @ApiProperty({ description: 'Created date', required: false })
  created_at?: string;
}

export class ListReservationAddonsResponseDto {
  @ApiProperty({
    type: [ReservationAddonDto],
    description: 'List of reservation add-ons',
  })
  data: ReservationAddonDto[];

  @ApiProperty({ description: 'Total count of items matching filters' })
  total: number;

  @ApiProperty({ description: 'Current page number' })
  page: number;

  @ApiProperty({ description: 'Items per page' })
  limit: number;

  @ApiProperty({ description: 'Total pages' })
  totalPages: number;

  @ApiProperty({ description: 'Summary statistics', required: false })
  summary?: {
    total_cost: number;
    total_charged: number;
    total_owed: number;
  };
}
