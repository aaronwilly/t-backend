import { IsString, IsOptional, IsNumber, IsArray } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SyncZendeskCommentsDto {
  @ApiPropertyOptional({
    description: 'Single Zendesk ticket ID to sync comments from',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  ticket_id?: number;

  @ApiPropertyOptional({
    description: 'Multiple Zendesk ticket IDs to sync comments from',
  })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsNumber({}, { each: true })
  ticket_ids?: number[];

  @ApiPropertyOptional({
    description:
      'Sync all available tickets (ignores ticket_id and ticket_ids)',
  })
  @IsOptional()
  sync_all?: boolean = false;

  @ApiPropertyOptional({
    description:
      'Optional reservation ID to link synced comments to (only for single ticket)',
  })
  @IsOptional()
  @IsString()
  reservation_id?: string;

  @ApiPropertyOptional({
    description: 'Force re-sync even if comments already exist',
  })
  @IsOptional()
  force_resync?: boolean = false;

  @ApiPropertyOptional({
    description:
      'Include public comments in sync (default: false, only internal notes)',
  })
  @IsOptional()
  include_public?: boolean = false;
}

export class ZendeskSyncResponseDto {
  @ApiProperty({ description: 'Number of tickets processed' })
  @IsNumber()
  tickets_processed: number;

  @ApiProperty({ description: 'Number of comments synced' })
  @IsNumber()
  synced_count: number;

  @ApiProperty({ description: 'Number of comments skipped (already exist)' })
  @IsNumber()
  skipped_count: number;

  @ApiProperty({ description: 'Number of comments that failed to sync' })
  @IsNumber()
  failed_count: number;

  @ApiProperty({ description: 'Array of synced comment IDs' })
  @IsArray()
  synced_comment_ids: number[];

  @ApiProperty({ description: 'Details per ticket processed' })
  @IsArray()
  ticket_results: Array<{
    ticket_id: number;
    synced: number;
    skipped: number;
    failed: number;
    errors?: string[];
  }>;

  @ApiProperty({ description: 'Any error messages during sync' })
  @IsOptional()
  @IsArray()
  errors?: string[];
}

export class ZendeskWebhookDto {
  @ApiProperty({ description: 'Zendesk ticket ID' })
  @Type(() => Number)
  @IsNumber()
  ticket_id: number;

  @ApiProperty({ description: 'Zendesk comment ID' })
  @Type(() => Number)
  @IsNumber()
  comment_id: number;

  @ApiProperty({ description: 'Comment content' })
  @IsString()
  body: string;

  @ApiProperty({ description: 'Author email' })
  @IsString()
  author_email: string;

  @ApiPropertyOptional({ description: 'Author name' })
  @IsOptional()
  @IsString()
  author_name?: string;

  @ApiProperty({ description: 'Comment creation timestamp' })
  @IsString()
  created_at: string;

  @ApiPropertyOptional({ description: 'Whether this is an internal note' })
  @IsOptional()
  is_public?: boolean = false;

  @ApiPropertyOptional({ description: 'Additional Zendesk metadata' })
  @IsOptional()
  metadata?: Record<string, any>;

  @ApiPropertyOptional({ description: 'Update timestamp' })
  @IsOptional()
  @IsString()
  updated_at?: string;
}

export class GetZendeskCommentsDto {
  @ApiProperty({ description: 'Zendesk ticket ID' })
  @Type(() => Number)
  @IsNumber()
  ticket_id: number;

  @ApiPropertyOptional({
    description: 'Number of comments to return',
    default: 50,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  limit?: number = 50;

  @ApiPropertyOptional({
    description: 'Number of comments to skip',
    default: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  offset?: number = 0;
}

export class GetZendeskTicketsDto {
  @ApiPropertyOptional({
    description: 'Filter by reservation status',
    default: 'confirmed',
  })
  @IsOptional()
  @IsString()
  status?: string = 'confirmed';

  @ApiPropertyOptional({
    description:
      'Search query for ticket subject, guest name, or reservation ID',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Number of tickets to return',
    default: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  limit?: number = 100;

  @ApiPropertyOptional({ description: 'Number of tickets to skip', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  offset?: number = 0;
}

export class ZendeskTicketDto {
  @ApiProperty({ description: 'Zendesk ticket ID' })
  ticket_id: string;

  @ApiPropertyOptional({ description: 'Associated reservation ID' })
  reservation_id?: string;

  @ApiProperty({ description: 'Ticket subject' })
  subject: string;

  @ApiProperty({ description: 'Ticket status' })
  status: string;

  @ApiProperty({ description: 'Ticket creation date' })
  created_at: string;

  @ApiProperty({ description: 'Number of comments in this ticket' })
  comment_count: number;

  @ApiPropertyOptional({ description: 'Guest name' })
  guest_name?: string;

  @ApiPropertyOptional({ description: 'Check-in date' })
  check_in_date?: string;

  @ApiPropertyOptional({ description: 'Check-out date' })
  check_out_date?: string;
}

export class ZendeskTicketsResponseDto {
  @ApiProperty({
    description: 'Array of Zendesk tickets',
    type: [ZendeskTicketDto],
  })
  tickets: ZendeskTicketDto[];

  @ApiProperty({ description: 'Total number of tickets' })
  total: number;
}
