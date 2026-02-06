import { ApiProperty } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsNumber,
  Min,
  IsNotEmpty,
  IsDateString,
  IsArray,
  ValidateNested,
  IsEnum,
  ValidateIf,
  ArrayNotEmpty,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { CreateMessageTemplateDto } from '../../message-templates/dto/create-message-template.dto';

export class GetScheduledMessagesQueryDto {
  @ApiProperty({ required: false, description: 'Page number', example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiProperty({ required: false, description: 'Items per page', example: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  limit?: number = 10;

  @ApiProperty({
    required: false,
    description:
      'Filter by status (SUCCEEDED, FAILED, RUNNING, etc.). If not provided, shows all scheduled messages',
    example: 'RUNNING',
  })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by execution name (partial match)',
  })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiProperty({
    required: false,
    description: 'Sort order (ASC/DESC)',
    example: 'DESC',
  })
  @IsOptional()
  @IsString()
  sort_order?: string = 'DESC';

  @ApiProperty({
    required: false,
    description: 'Sort by (scheduledSendTime/startDate)',
    example: 'scheduledSendTime',
  })
  @IsOptional()
  @IsString()
  sort_by?: string = 'scheduledSendTime';

  // Reservation attribute filters
  @ApiProperty({
    required: false,
    description: 'Filter by building name',
    example: 'The Eddy',
  })
  @IsOptional()
  @IsString()
  buildingId?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by apartment internal name',
    example: 'BO1302T',
  })
  @IsOptional()
  @IsString()
  internalName?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by multiunit ID',
    example: '3970199',
  })
  @IsOptional()
  @IsString()
  multiunitId?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by city name',
    example: 'boston',
  })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by reservation ID',
    example: '100143349613',
  })
  @IsOptional()
  @IsString()
  reservationId?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by message template ID (mtId)',
    example: 37,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  mtId?: number;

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
    description: 'Filter by guest email',
    example: 'john@example.com',
  })
  @IsOptional()
  @IsString()
  guest_email?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by reservation status',
    example: 'confirmed',
  })
  @IsOptional()
  @IsString()
  reservation_status?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by check-in date (YYYY-MM-DD)',
    example: '2025-01-15',
  })
  @IsOptional()
  @IsString()
  check_in_date?: string;

  @ApiProperty({
    required: false,
    description: 'Filter by check-out date (YYYY-MM-DD)',
    example: '2025-01-20',
  })
  @IsOptional()
  @IsString()
  check_out_date?: string;
}

export class MessageTemplatePreviewDto {
  @ApiProperty({ description: 'Message template ID' })
  id: number;

  @ApiProperty({ description: 'Template name' })
  template_name: string;

  @ApiProperty({ description: 'Message subject' })
  subject: string;

  @ApiProperty({ description: 'Message content (first 200 chars)' })
  message_preview: string;

  @ApiProperty({ description: 'Full message content' })
  message: string;

  @ApiProperty({ description: 'Send as SMS (0 or 1)' })
  send_as_sms: number;

  @ApiProperty({ description: 'Message category' })
  message_category: string;

  @ApiProperty({ description: 'Message type' })
  message_type: string;

  @ApiProperty({ description: 'Email override flag (optional)' })
  email_override?: boolean;
}

export class ReservationInfoDto {
  @ApiProperty({ description: 'Reservation ID' })
  reservation_id: string;

  @ApiProperty({ description: 'Guest name', required: false })
  guest_name?: string;

  @ApiProperty({ description: 'Guest surname', required: false })
  guest_surname?: string;

  @ApiProperty({ description: 'Guest email', required: false })
  guest_email?: string;

  @ApiProperty({ description: 'Guest phone', required: false })
  guest_phone?: string;

  @ApiProperty({ description: 'Building name', required: false })
  building?: string;

  @ApiProperty({ description: 'Apartment internal name', required: false })
  internal_name?: string;

  @ApiProperty({ description: 'Multiunit ID', required: false })
  multiunit_id?: string;

  @ApiProperty({ description: 'City name', required: false })
  city?: string;

  @ApiProperty({ description: 'City ID', required: false })
  city_id?: number;

  @ApiProperty({ description: 'City abbreviation', required: false })
  city_abbreviation?: string;

  @ApiProperty({ description: 'City timezone', required: false })
  city_timezone?: string;

  @ApiProperty({ description: 'City state', required: false })
  city_state?: string;

  @ApiProperty({ description: 'Listing name', required: false })
  listing_name?: string;

  @ApiProperty({ description: 'Check-in date', required: false })
  date_from?: string;

  @ApiProperty({ description: 'Check-out date', required: false })
  date_to?: string;

  @ApiProperty({ description: 'Reservation status', required: false })
  reservation_status?: string;

  @ApiProperty({ description: 'Permanent resident phone', required: false })
  perm_res_phone?: string;

  @ApiProperty({ description: 'Permanent resident email', required: false })
  perm_res_email?: string;
}

export class ExecutionDto {
  @ApiProperty({ description: 'Execution ARN' })
  executionArn: string;

  @ApiProperty({ description: 'State Machine ARN' })
  stateMachineArn: string;

  @ApiProperty({ description: 'Execution name' })
  name: string;

  @ApiProperty({ description: 'Execution status' })
  status: string;

  @ApiProperty({ description: 'Start date and time' })
  startDate: string;

  @ApiProperty({ description: 'Scheduled date and time' })
  scheduledSendTime: string;

  @ApiProperty({ description: 'Stop date and time', required: false })
  stopDate?: string;

  @ApiProperty({ description: 'Redrive count' })
  redriveCount: number;

  // Enriched data
  @ApiProperty({
    description: 'Parsed reservation ID from execution name',
    required: false,
  })
  parsed_reservation_id?: string;

  @ApiProperty({
    description: 'Parsed message template ID from execution name',
    required: false,
  })
  parsed_mtId?: number;

  @ApiProperty({
    description: 'Parsed temp ID from execution name',
    required: false,
  })
  parsed_tempId?: number;

  @ApiProperty({ description: 'Reservation details', required: false })
  reservation?: ReservationInfoDto;

  @ApiProperty({ description: 'Message template preview', required: false })
  message_template?: MessageTemplatePreviewDto;
}

export class PaginationDto {
  @ApiProperty({ description: 'Current page number' })
  page: number;

  @ApiProperty({ description: 'Items per page' })
  limit: number;

  @ApiProperty({ description: 'Total number of items' })
  total: number;

  @ApiProperty({ description: 'Total number of pages' })
  totalPages: number;

  @ApiProperty({ description: 'Has next page' })
  hasNext: boolean;

  @ApiProperty({ description: 'Has previous page' })
  hasPrev: boolean;
}

export class GetScheduledMessagesResponseDto {
  @ApiProperty({ description: 'Total count from AWS API' })
  count: number;

  @ApiProperty({ description: 'List of executions', type: [ExecutionDto] })
  data: ExecutionDto[];

  @ApiProperty({ description: 'Pagination information' })
  pagination: PaginationDto;
}

export class StatusCountDto {
  @ApiProperty({ description: 'Status name' })
  status: string;

  @ApiProperty({ description: 'Count of executions with this status' })
  count: number;
}

export class ExecutionStatsResponseDto {
  @ApiProperty({ description: 'Total number of executions' })
  total_executions: number;

  @ApiProperty({ description: 'Number of succeeded executions' })
  succeeded_count: number;

  @ApiProperty({ description: 'Number of failed executions' })
  failed_count: number;

  @ApiProperty({ description: 'Number of running executions' })
  running_count: number;

  @ApiProperty({ description: 'Number of executions in other states' })
  other_count: number;

  @ApiProperty({ description: 'Success rate percentage' })
  success_rate: number;

  @ApiProperty({ description: 'Executions in last 24 hours' })
  last_24_hours: number;

  @ApiProperty({ description: 'Executions in last 7 days' })
  last_7_days: number;

  @ApiProperty({ description: 'Executions in last 30 days' })
  last_30_days: number;

  @ApiProperty({
    description: 'Average execution duration in seconds',
    required: false,
  })
  avg_duration_seconds?: number;

  @ApiProperty({ description: 'Count by status', type: [StatusCountDto] })
  status_breakdown: StatusCountDto[];

  @ApiProperty({ description: 'Most recent execution date' })
  most_recent_execution?: string;

  @ApiProperty({ description: 'Oldest execution date' })
  oldest_execution?: string;
}

export class CreateScheduledMessageDto {
  @ApiProperty({
    description: 'Reservation ID',
    example: '100143349613',
    required: true,
  })
  @IsNotEmpty()
  @IsString()
  reservation_id: string;

  @ApiProperty({
    description: 'Send time (optional)',
    example: '2025-01-15T14:30:00Z',
    required: false,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === '' || value === null || value === undefined) return undefined;
    return typeof value === 'string' ? value : String(value);
  })
  @IsString()
  send_time?: string;

  @ApiProperty({
    description: 'Message Template ID',
    example: 37,
    required: true,
  })
  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  mtId: number;

  @ApiProperty({
    description: 'Template ID',
    example: 35,
    required: true,
  })
  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  tempId: number;
}

export class CreateScheduledMessageBulkDto {
  @ApiProperty({
    description: 'Array of Reservation IDs',
    example: ['100143349613', '144517874'],
    required: true,
    type: [String],
  })
  @IsNotEmpty()
  @IsArray()
  @IsString({ each: true })
  reservation_ids: string[];

  @ApiProperty({
    description: 'Send time (optional)',
    example: '2025-01-15T14:30:00Z',
    required: false,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === '' || value === null || value === undefined) return undefined;
    return typeof value === 'string' ? value : String(value);
  })
  @IsString()
  send_time?: string;

  @ApiProperty({
    description: 'Message Template ID',
    example: 37,
    required: true,
  })
  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  mtId: number;

  @ApiProperty({
    description: 'Template ID (optional)',
    example: 35,
    required: false,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === '' || value === null || value === undefined) return undefined;
    return Number(value);
  })
  @Type(() => Number)
  @IsNumber({}, { message: 'tempId must be a number' })
  tempId?: number;
}

export class CreateScheduledMessageResponseDto {
  @ApiProperty({ description: 'Success status' })
  success: boolean;

  @ApiProperty({ description: 'Response message' })
  message: string;

  @ApiProperty({ description: 'Created execution ARN', required: false })
  executionArn?: string;

  @ApiProperty({ description: 'Reservation ID' })
  reservation_id: string;

  @ApiProperty({ description: 'Scheduled send time' })
  send_time: string;

  @ApiProperty({ description: 'Message Template ID' })
  mtId: number;

  @ApiProperty({ description: 'Template ID' })
  tempId: number;
}

export class CreateScheduledMessageBulkResponseDto {
  @ApiProperty({ description: 'Overall success status' })
  success: boolean;

  @ApiProperty({ description: 'Response message' })
  message: string;

  @ApiProperty({ description: 'Total number of reservations processed' })
  total_processed: number;

  @ApiProperty({ description: 'Number of successful executions' })
  successful_count: number;

  @ApiProperty({ description: 'Number of failed executions' })
  failed_count: number;

  @ApiProperty({
    description: 'Array of individual execution results',
    type: [CreateScheduledMessageResponseDto],
  })
  results: CreateScheduledMessageResponseDto[];

  @ApiProperty({
    description: 'Array of failed reservation IDs',
    type: [String],
    required: false,
  })
  failed_reservation_ids?: string[];
}

export enum FlowDeliveryMode {
  IMMEDIATE = 'immediate',
  SCHEDULED = 'scheduled',
  PIVOT = 'pivot',
}

export class FlowAutoMessageDto {
  @ApiProperty({
    description:
      'Pivot point that determines when the automated message should send',
    example: 'Check-In',
  })
  @IsString()
  @IsNotEmpty()
  pivot_point: string;

  @ApiProperty({
    description: 'Offset relative to the pivot point (human friendly string)',
    example: '{1: -1}',
  })
  @IsString()
  @IsNotEmpty()
  time_from_pivot: string;

  @ApiProperty({
    description: 'Time unit used with the pivot offset',
    example: 'days',
  })
  @IsString()
  @IsNotEmpty()
  time_unit: string;

  @ApiProperty({
    description: 'Distribution channels for the automated message',
    example: 'Expedia Hyatus.co',
    required: false,
    default: 'all',
  })
  @IsOptional()
  @IsString()
  channels?: string;

  @ApiProperty({
    description:
      'Subject for the automated message (falls back to message template subject if omitted)',
    example: 'Welcome to your stay',
    required: false,
  })
  @IsOptional()
  @IsString()
  subject?: string;

  @ApiProperty({
    description:
      "Status for the automated message ('On' or 'Off', defaults to 'On')",
    example: 'On',
    required: false,
    default: 'On',
  })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiProperty({
    description: 'Additional conditions for triggering the automated message',
    required: false,
    type: Object,
    example: {},
  })
  @ApiProperty({
    description: 'Expiration date for the automated message',
    example: '2025-12-31',
    required: false,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === '' || value === null || value === undefined) return null;
    return value;
  })
  @IsDateString({}, { message: 'expiration must be a valid ISO date string' })
  expiration?: string | null;

  @ApiProperty({
    description: 'Building associated with this automated message',
    example: 'Downtown Building A',
  })
  @IsString()
  @IsNotEmpty()
  building: string;

  @ApiProperty({
    description:
      'Reservation status required for the automated message to trigger',
    example: 'active',
  })
  @IsString()
  @IsNotEmpty()
  required_status: string;
}

export class FlowBulkRequestDto {
  @ApiProperty({
    description: 'Message template configuration used for this flow',
    type: CreateMessageTemplateDto,
  })
  @ValidateNested()
  @Type(() => CreateMessageTemplateDto)
  message_template: CreateMessageTemplateDto;

  @ApiProperty({
    description: 'Reservation IDs that will receive this message',
    example: ['100143349613', '144517874'],
    type: [String],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  reservation_ids: string[];

  @ApiProperty({
    description: 'Delivery mode for this flow',
    enum: FlowDeliveryMode,
    example: FlowDeliveryMode.SCHEDULED,
  })
  @IsEnum(FlowDeliveryMode)
  delivery_mode: FlowDeliveryMode;

  @ApiProperty({
    description:
      'ISO timestamp for when the message should send (required only for scheduled mode)',
    example: '2025-01-15T14:30:00Z',
    required: false,
  })
  @ValidateIf(
    (o: FlowBulkRequestDto) => o.delivery_mode === FlowDeliveryMode.SCHEDULED,
  )
  @IsNotEmpty()
  @IsString()
  send_time?: string;

  @ApiProperty({
    description: 'Automated (pivot-based) message configuration',
    type: FlowAutoMessageDto,
    required: false,
    example: {
      pivot_point: 'Check-In',
      // ... existing code ...
      time_from_pivot: '{1: -1}',
      time_unit: 'days',
      channels: 'all',
      subject: 'Welcome to your stay',
      status: 'On',
      expiration: '2025-12-31',
      building: 'Downtown Building A',
      required_status: 'active',
    },
  })
  @ValidateIf(
    (o: FlowBulkRequestDto) => o.delivery_mode === FlowDeliveryMode.PIVOT,
  )
  @ValidateNested()
  @Type(() => FlowAutoMessageDto)
  auto_message?: FlowAutoMessageDto;
}

export class FlowBulkResponseDto {
  @ApiProperty({ description: 'Overall success status of the pipeline' })
  success: boolean;

  @ApiProperty({
    description: 'Selected delivery mode',
    enum: FlowDeliveryMode,
  })
  delivery_mode: FlowDeliveryMode;

  @ApiProperty({
    description: 'Created message template identifier',
    example: 123,
  })
  message_template_id: number;

  @ApiProperty({
    description:
      'Created automated message identifier (present for pivot flows)',
    example: 42,
    required: false,
  })
  auto_message_id?: number;

  @ApiProperty({
    description:
      'Scheduled send time applied to the flow (null for pivot flows)',
    example: '2025-01-15T14:30:00Z',
    required: false,
  })
  send_time?: string | null;

  @ApiProperty({
    description: 'Detailed result of the scheduled messages bulk operation',
    type: CreateScheduledMessageBulkResponseDto,
    required: false,
    nullable: true,
  })
  scheduled_messages?: CreateScheduledMessageBulkResponseDto;
}

export class StopScheduledMessageDto {
  @ApiProperty({
    description: 'Execution ARN to stop (Option 1)',
    example:
      'arn:aws:states:us-east-1:123456789012:execution:YourStateMachine-ABC:res100143349613tempId35mtId37uniqueId1705320600000',
    required: false,
  })
  @IsOptional()
  @IsString()
  execution_arn?: string;

  @ApiProperty({
    description: 'Name pattern to match executions (Option 2)',
    example: 'res100143349613',
    required: false,
  })
  @IsOptional()
  @IsString()
  name_pattern?: string;

  @ApiProperty({
    description: 'Message Template ID to stop executions (Option 3)',
    example: 37,
    required: false,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  mtId?: number;

  @ApiProperty({
    description: 'Auto Message ID to stop executions (Option 4)',
    example: 35,
    required: false,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  tempId?: number;

  @ApiProperty({
    description: 'Reason for stopping (optional)',
    example: 'manual stop',
    required: false,
    default: 'Stopped by API',
  })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class StopScheduledMessageResponseDto {
  @ApiProperty({ description: 'Success status' })
  success: boolean;

  @ApiProperty({ description: 'Response message' })
  message: string;

  @ApiProperty({ description: 'Number of executions stopped' })
  stopped_count: number;

  @ApiProperty({
    description: 'List of stopped execution ARNs',
    type: [String],
  })
  stopped_executions: string[];

  @ApiProperty({ description: 'Reason for stopping' })
  reason: string;
}

export class GetGuestsQueryDto {
  @ApiProperty({
    description:
      'Building name(s) to filter reservations (comma-separated for multiple). Note: Only active reservations with checkout dates >= today are shown.',
    example: 'The Noble,The Eddy',
    required: false,
  })
  @IsOptional()
  @IsString()
  building?: string;

  @ApiProperty({
    description:
      'Date to filter reservations (YYYY-MM-DD). Shows reservations where this date falls between check-in and check-out dates. Use include_checkin/include_checkout to control endpoint inclusion.',
    example: '2025-10-13',
    required: false,
  })
  @IsOptional()
  @IsString()
  date?: string;

  @ApiProperty({
    description:
      'Multiunit ID(s) to filter reservations (comma-separated for multiple)',
    example: '4020814,4020815',
    required: false,
  })
  @IsOptional()
  @IsString()
  multiunit?: string;

  @ApiProperty({
    description:
      'Include reservations where the specified date equals the check-out date',
    example: false,
    required: false,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true || value === '1' || value === 1)
      return true;
    if (value === 'false' || value === false || value === '0' || value === 0)
      return false;
    return value;
  })
  @Type(() => Boolean)
  include_checkout?: boolean = false;

  @ApiProperty({
    description:
      'Include reservations where the specified date equals the check-in date',
    example: false,
    required: false,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true || value === '1' || value === 1)
      return true;
    if (value === 'false' || value === false || value === '0' || value === 0)
      return false;
    return value;
  })
  @Type(() => Boolean)
  include_checkin?: boolean = false;

  @ApiProperty({
    description: 'Page number',
    example: 1,
    required: false,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiProperty({
    description: 'Items per page',
    example: 50,
    required: false,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  limit?: number = 50;
}

export class GuestDto {
  @ApiProperty({ description: 'Reservation guest name' })
  name: string;

  @ApiProperty({ description: 'Guest surname' })
  surname: string;

  @ApiProperty({ description: 'Guest email' })
  email: string;

  @ApiProperty({ description: 'Guest phone' })
  phone: string;

  @ApiProperty({ description: 'Reservation ID' })
  reservation_id: string;

  @ApiProperty({ description: 'Check-in date' })
  date_from: string;

  @ApiProperty({ description: 'Check-out date' })
  date_to: string;

  @ApiProperty({ description: 'Building name' })
  building: string;

  @ApiProperty({ description: 'Unit/apartment name' })
  internal_name: string;

  @ApiProperty({ description: 'Reservation status' })
  reservation_status: string;

  @ApiProperty({ description: 'Is primary guest' })
  is_primary_guest: boolean;

  @ApiProperty({ description: 'Is remote leased by' })
  is_remote_leased_by: boolean;

  @ApiProperty({ description: 'Is city fitness guest' })
  is_city_fitness_guest: boolean;

  @ApiProperty({ description: 'Listing name (multiunit)' })
  listing_name: string;

  @ApiProperty({ description: 'Multiunit ID' })
  multiunit_id: string;
}

export class GetGuestsResponseDto {
  @ApiProperty({ description: 'List of reservations', type: [GuestDto] })
  data: GuestDto[];

  @ApiProperty({ description: 'Pagination information' })
  pagination: PaginationDto;

  @ApiProperty({ description: 'Total count of reservations' })
  total: number;

  @ApiProperty({ description: 'Filter summary' })
  filter_summary: {
    building?: string;
    date?: string;
    multiunit?: string;
    include_checkout: boolean;
    include_checkin: boolean;
    reservation_status: string;
  };
}
